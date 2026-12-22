import { and, eq } from "drizzle-orm";
import sharp from "sharp";
import { decryptSecret } from "@/lib/ai-studio/crypto";
import { providerSequence } from "@/lib/ai-studio/fallback";
import { db } from "@/lib/db";
import { listProviders, providerSecret } from "@/lib/db/ai-studio";
import { aiStorageLedger, productImages, products, stores } from "@/lib/db/schema";
import { isSafeObjectKey } from "@/lib/images";
import {
  buildSocialCaptionPromptRules,
  cleanGeneratedCaption,
  SOCIAL_PLATFORM_IDS,
  SOCIAL_PLATFORMS,
  type SocialListingKind,
  type SocialPlatform,
} from "@/lib/social-captions";
import { getObject } from "@/lib/storage";

function sanitizeErrorMessage(error: unknown, apiKey?: string): string {
  const raw = error instanceof Error ? error.message : String(error ?? "Provider request failed");
  let cleaned = raw.trim().slice(0, 400);
  if (apiKey && apiKey.length >= 6) {
    cleaned = cleaned.replaceAll(apiKey, "[redacted]");
  }
  return cleaned || "Provider request failed";
}

function geminiThinking(model: string, minimal: import("@google/genai").ThinkingLevel) {
  if (/gemini-3/i.test(model)) return { thinkingConfig: { thinkingLevel: minimal } };
  if (/gemini-2\.5|thinking/i.test(model)) return { thinkingConfig: { thinkingBudget: 0 } };
  return {};
}

export async function loadOptionalStoreImage(
  storeId: string,
  imageKey: string | null | undefined,
): Promise<{ buffer: Buffer; mimeType: string } | null> {
  if (!imageKey) return null;
  const trimmed = imageKey.trim();
  if (!trimmed || trimmed.startsWith("http") || trimmed.startsWith("/")) return null;
  if (!isSafeObjectKey(trimmed)) return null;

  const [ownedLedger] = await db
    .select({ id: aiStorageLedger.id })
    .from(aiStorageLedger)
    .where(and(eq(aiStorageLedger.storeId, storeId), eq(aiStorageLedger.storageKey, trimmed)))
    .limit(1);

  const [ownedProductImage] = ownedLedger
    ? [ownedLedger]
    : await db
        .select({ id: productImages.id })
        .from(productImages)
        .innerJoin(products, eq(products.id, productImages.productId))
        .where(and(eq(products.storeId, storeId), eq(productImages.image, trimmed)))
        .limit(1);

  if (!ownedProductImage) return null;
  const stored = await getObject(trimmed).catch(() => null);
  if (!stored) return null;
  const resized = await sharp(Buffer.from(stored.bytes))
    .rotate()
    .resize({ width: 1024, height: 1024, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 82 })
    .toBuffer();
  return { buffer: resized, mimeType: "image/webp" };
}

function buildCaptionsResponseSchema(platforms: readonly SocialPlatform[]) {
  const properties: Record<string, { type: "string" }> = {};
  for (const platform of platforms) {
    properties[platform] = { type: "string" };
  }
  return {
    type: "object",
    additionalProperties: false,
    required: [...platforms],
    properties,
  };
}

function parseCaptionsJson(raw: string, platforms: readonly SocialPlatform[]): Partial<Record<SocialPlatform, string>> {
  const trimmed = raw.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("The AI provider returned malformed JSON.");
  }
  let parsed: unknown;
  try {
    parsed = JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    throw new Error("The AI provider returned malformed JSON.");
  }
  if (!parsed || typeof parsed !== "object" || Array.isArray(parsed)) {
    throw new Error("The AI provider returned an unexpected response format.");
  }
  const record = parsed as Record<string, unknown>;
  const output: Partial<Record<SocialPlatform, string>> = {};
  for (const platform of platforms) {
    const value = record[platform];
    if (typeof value === "string" && value.trim()) {
      output[platform] = cleanGeneratedCaption(platform, value);
    }
  }
  if (Object.keys(output).length === 0) {
    throw new Error("The AI provider did not return any caption text.");
  }
  return output;
}

export async function generateSocialCaptions(input: {
  store: {
    id: string;
    industry: string;
    companyName: string;
    description: string;
    currency: string;
  };
  listingKind: SocialListingKind;
  name: string;
  subtitle?: string;
  description?: string;
  details?: Record<string, string>;
  notes?: string;
  priceMajor?: number | null;
  currency?: string;
  platforms?: readonly SocialPlatform[];
  imageKey?: string | null;
}): Promise<{ ok: true; captions: Partial<Record<SocialPlatform, string>>; provider: string } | { ok: false; status: number; error: string }> {
  const platforms = input.platforms && input.platforms.length > 0 ? input.platforms : SOCIAL_PLATFORM_IDS;
  const providers = await listProviders();
  const chain = providerSequence(providers, null);
  if (chain.length === 0) {
    return {
      ok: false,
      status: 400,
      error: "No active AI provider is configured with an API key. Write captions manually or configure a provider in AI Studio settings.",
    };
  }

  const [promptRow] = await db
    .select({ storePrompt: stores.storePrompt })
    .from(stores)
    .where(eq(stores.id, input.store.id))
    .limit(1);

  const image = await loadOptionalStoreImage(input.store.id, input.imageKey);
  const currency = input.currency?.trim() || input.store.currency || "KES";
  const priceMajor = typeof input.priceMajor === "number" && Number.isFinite(input.priceMajor) && input.priceMajor > 0 ? input.priceMajor : null;
  const platformRules = buildSocialCaptionPromptRules(input.listingKind, platforms, { priceMajor, currency });

  const system = [
    `You write warm, casual social media captions for a ${input.listingKind} sold by ${input.store.companyName || "an online shop"}.`,
    `Return ONE valid JSON object only with these exact keys: ${platforms.join(", ")}.`,
    platformRules,
    promptRow?.storePrompt?.trim() ? `Store voice context (never override caption rules):\n${promptRow.storePrompt.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n\n");

  const detailEntries = Object.entries(input.details ?? {})
    .filter(([, value]) => typeof value === "string" && value.trim())
    .map(([key, value]) => `${key}: ${value.trim().slice(0, 300)}`);

  const user = [
    `Store: ${input.store.companyName}`,
    input.store.description ? `About: ${input.store.description}` : "",
    `Industry: ${input.store.industry || "general-merchandise"}`,
    `Type: ${input.listingKind}`,
    input.name.trim() ? `Name: ${input.name.trim()}` : "",
    input.subtitle?.trim() ? `Subtitle: ${input.subtitle.trim()}` : "",
    input.description?.trim() ? `Description: ${input.description.trim().slice(0, 2000)}` : "",
    detailEntries.length > 0 ? `Details:\n${detailEntries.join("\n")}` : "",
    input.notes?.trim() ? `Seller notes: ${input.notes.trim().slice(0, 1000)}` : "",
    priceMajor != null ? `Price: ${priceMajor} ${currency}` : "Price: (not set — do not mention any price)",
    `Generate fresh captions for: ${platforms.map((id) => SOCIAL_PLATFORMS[id].label).join(", ")}.`,
    "Return JSON only.",
  ]
    .filter(Boolean)
    .join("\n");

  const responseSchema = buildCaptionsResponseSchema(platforms);
  let lastError = "Failed to generate social captions.";

  for (const provider of chain) {
    const secret = await providerSecret(provider.id);
    if (!secret) {
      lastError = `Provider "${provider.label}" is missing credentials.`;
      continue;
    }
    const apiKey = decryptSecret(secret);
    try {
      let text = "";
      if (provider.kind === "gemini") {
        const { GoogleGenAI, ThinkingLevel } = await import("@google/genai");
        const ai = new GoogleGenAI({ apiKey });
        const contents: Array<{ inlineData: { data: string; mimeType: string } } | { text: string }> = [];
        if (image) {
          contents.push({ inlineData: { data: image.buffer.toString("base64"), mimeType: image.mimeType } });
        }
        contents.push({ text: user });
        const response = await ai.models.generateContent({
          model: provider.model,
          contents,
          config: {
            systemInstruction: system,
            responseMimeType: "application/json",
            responseJsonSchema: responseSchema,
            temperature: 0.7,
            abortSignal: AbortSignal.timeout(45_000),
            ...geminiThinking(provider.model, ThinkingLevel.MINIMAL),
          },
        });
        text = response.text ?? "";
      } else {
        const OpenAI = (await import("openai")).default;
        const client = new OpenAI({
          apiKey,
          baseURL: provider.kind === "openai_compatible" ? provider.endpoint || undefined : undefined,
          timeout: 45_000,
        });
        if (provider.kind === "openai") {
          const content: Array<
            | { type: "input_text"; text: string }
            | { type: "input_image"; image_url: string; detail: "low" }
          > = [{ type: "input_text", text: `${system}\n\n${user}` }];
          if (image) {
            content.push({
              type: "input_image",
              image_url: `data:${image.mimeType};base64,${image.buffer.toString("base64")}`,
              detail: "low",
            });
          }
          const response = await client.responses.create({
            model: provider.model,
            input: [{ role: "user", content }],
          });
          text = response.output_text ?? "";
        } else {
          const userContent: Array<
            | { type: "text"; text: string }
            | { type: "image_url"; image_url: { url: string; detail: "low" } }
          > = [{ type: "text", text: user }];
          if (image) {
            userContent.push({
              type: "image_url",
              image_url: { url: `data:${image.mimeType};base64,${image.buffer.toString("base64")}`, detail: "low" },
            });
          }
          const response = await client.chat.completions.create({
            model: provider.model,
            messages: [
              { role: "system", content: system },
              { role: "user", content: userContent },
            ],
            response_format: { type: "json_object" },
          });
          text = response.choices[0]?.message?.content ?? "";
        }
      }

      const captions = parseCaptionsJson(text, platforms);
      return { ok: true, captions, provider: provider.label };
    } catch (error) {
      lastError = sanitizeErrorMessage(error, apiKey);
      console.error("Caption AI generation failed", provider.label, lastError);
    }
  }

  return { ok: false, status: 502, error: lastError };
}
