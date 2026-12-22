import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import sharp from "sharp";
import { z } from "zod";
import { decryptSecret } from "@/lib/ai-studio/crypto";
import { providerSequence } from "@/lib/ai-studio/fallback";
import { readStaffContext } from "@/lib/ai-studio/guard";
import { canGenerate } from "@/lib/ai-studio/roles";
import { ADMIN_COOKIE, readStoreSession, STORE_ADMIN_COOKIE, verifyPlatformSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { listProviders, providerSecret } from "@/lib/db/ai-studio";
import { getStoreBySlug } from "@/lib/db/queries";
import { aiStorageLedger, productImages, products, stores } from "@/lib/db/schema";
import { isSafeObjectKey } from "@/lib/images";
import { buildServiceGenerationRequest, parseServiceAiOutput, SERVICE_AI_RESPONSE_SCHEMA } from "@/lib/services";
import { getObject } from "@/lib/storage";
import { CUSTOMS_SLUG } from "@/lib/stores";

export const runtime = "nodejs";

const bodySchema = z.object({
  department: z.string().trim().min(1, "Select a department first").max(120),
  category: z.string().trim().min(1, "Select a category first").max(120),
  notes: z.string().trim().max(4000).optional().default(""),
  imageKey: z.string().trim().max(300).optional().nullable(),
  existing: z
    .object({
      name: z.string().max(160).optional(),
      description: z.string().max(4000).optional(),
      techniques: z.string().max(2000).optional(),
      preparation: z.string().max(2000).optional(),
      aftercare: z.string().max(2000).optional(),
      seoTitle: z.string().max(160).optional(),
      seoDescription: z.string().max(320).optional(),
      tags: z.array(z.string().max(40)).max(12).optional(),
      duration: z.string().max(160).optional(),
      inclusions: z.string().max(2000).optional(),
    })
    .optional(),
});

async function authorizeStoreEditor(slug: string) {
  if (!slug || slug === CUSTOMS_SLUG) {
    return { ok: false as const, status: 404, error: "This shop cannot generate service details" };
  }
  const store = await getStoreBySlug(slug);
  if (!store) return { ok: false as const, status: 404, error: "Shop was not found" };

  const jar = await cookies();
  if (await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value)) {
    return { ok: true as const, store };
  }
  const staff = await readStaffContext("either");
  if (staff?.storeId === store.id && canGenerate(staff.role)) {
    return { ok: true as const, store };
  }
  const session = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  if (session && session.storeId === store.id && store.adminAccessEnabled && store.slug === session.slug) {
    return { ok: true as const, store };
  }
  return { ok: false as const, status: 401, error: "Sign in to this store to generate service details" };
}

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

async function loadOptionalServiceImage(storeId: string, imageKey: string | null | undefined): Promise<{ buffer: Buffer; mimeType: string } | null> {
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

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await authorizeStoreEditor(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the service details" }, { status: 400 });
  }

  const providers = await listProviders();
  const chain = providerSequence(providers, null);
  if (chain.length === 0) {
    return Response.json(
      { error: "No active AI provider is configured with an API key. Add one in AI Studio settings or enter details manually." },
      { status: 400 },
    );
  }

  const [promptRow] = await db
    .select({ storePrompt: stores.storePrompt })
    .from(stores)
    .where(eq(stores.id, access.store.id))
    .limit(1);
  const image = await loadOptionalServiceImage(access.store.id, parsed.data.imageKey);
  const prompt = buildServiceGenerationRequest({
    industry: access.store.industry || "general-merchandise",
    department: parsed.data.department,
    category: parsed.data.category,
    notes: parsed.data.notes,
    storeName: access.store.companyName,
    storeDescription: access.store.description,
    storePrompt: promptRow?.storePrompt,
    existing: parsed.data.existing,
  });

  let lastError = "Failed to generate service details.";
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
        contents.push({ text: prompt.user });
        const response = await ai.models.generateContent({
          model: provider.model,
          contents,
          config: {
            systemInstruction: prompt.system,
            responseMimeType: "application/json",
            responseJsonSchema: SERVICE_AI_RESPONSE_SCHEMA,
            temperature: 0.3,
            abortSignal: AbortSignal.timeout(60_000),
            ...geminiThinking(provider.model, ThinkingLevel.MINIMAL),
          },
        });
        text = response.text ?? "";
      } else {
        const OpenAI = (await import("openai")).default;
        const client = new OpenAI({
          apiKey,
          baseURL: provider.kind === "openai_compatible" ? provider.endpoint || undefined : undefined,
          timeout: 60_000,
        });
        if (provider.kind === "openai") {
          const content: Array<
            | { type: "input_text"; text: string }
            | { type: "input_image"; image_url: string; detail: "low" }
          > = [{ type: "input_text", text: `${prompt.system}\n\n${prompt.user}` }];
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
          > = [{ type: "text", text: prompt.user }];
          if (image) {
            userContent.push({
              type: "image_url",
              image_url: { url: `data:${image.mimeType};base64,${image.buffer.toString("base64")}`, detail: "low" },
            });
          }
          const response = await client.chat.completions.create({
            model: provider.model,
            messages: [
              { role: "system", content: prompt.system },
              { role: "user", content: userContent },
            ],
            response_format: { type: "json_object" },
          });
          text = response.choices[0]?.message?.content ?? "";
        }
      }

      const generated = parseServiceAiOutput(text);
      return Response.json({ generated, provider: provider.label });
    } catch (error) {
      lastError = sanitizeErrorMessage(error, apiKey);
      console.error("Service AI generation failed", provider.label, lastError);
    }
  }

  return Response.json({ error: lastError }, { status: 502 });
}
