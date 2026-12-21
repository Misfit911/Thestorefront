import { buildCommerceGenerationRequest, buildGenerationRequest, colourHexFromGeneration, parseProductGeneration, type GeneratedProductCopy } from "@/lib/ai-studio/generation";
import { draftFromModel, emptySeller, effectiveAttributes, extractModelJson, type CommerceDraft, type SellerInput } from "@/lib/commerce/draft";
import {
  classifyProviderException,
  classifyProviderStatus,
  ProviderRequestError,
  type ProviderFailure,
} from "@/lib/ai-studio/fallback";
import type { ProviderKind } from "@/lib/ai-studio/validators";
import { detailFields } from "@/lib/industries";

export type GenerationInput = {
  image: Buffer;
  mimeType: string;
  systemPrompt: string;
  industry?: string;
  additionalPrompt?: string;
  sizes: string[];
  colours?: string[];
  departments?: string[];
  serviceDepartments?: string[];
  categories?: { department: string; names: string[] }[];
  mode?: "catalogue" | "commerce";
  priceKes?: number | null;
  stockQuantity?: number | null;
  currency?: string;
  brandAllowed?: boolean;
  seller?: SellerInput;
  colourGroups?: { id: string; name: string; imageIds: string[] }[];
  photos?: { id: string; groupId: string; primary: boolean }[];
  supportingImages?: Buffer[];
  storeContext?: { name?: string; description?: string; country?: string };
  existingCopy?: Partial<{
    name: string;
    subtitle: string;
    description: string;
    seoTitle: string;
    seoDescription: string;
    tags: string[];
    details: Record<string, string>;
  }>;
};

export type ProviderConfig = {
  kind: ProviderKind;
  apiKey: string;
  model: string;
  endpoint?: string;
};

type Completion = {
  text: string;
  inputTokens?: number;
  outputTokens?: number;
};

export async function createAiProvider(config: ProviderConfig) {
  return {
    async testConnection() {
      try {
        if (config.kind === "gemini") await geminiTest(config);
        else await openAiTest(config);
        return { ok: true as const };
      } catch (error) {
        const category = classifyProviderException(error);
        return { ok: false as const, category, error: category };
      }
    },
    async generateProductDetails(input: GenerationInput): Promise<GeneratedProductCopy & { colourHex: { name: string; hex: string }[]; usage: Completion; commerce?: CommerceDraft }> {
      const request = input.mode === "commerce" ? buildCommerceGenerationRequest({ ...input, attributes: input.seller ? effectiveAttributes(input.seller) : undefined }) : buildGenerationRequest(input);
      const completion =
        config.kind === "gemini" ? await geminiComplete(config, input, request) : await openAiComplete(config, input, request);
      if (input.mode === "commerce") {
        const commerce = draftFromModel(extractModelJson(completion.text), input.seller ?? emptySeller(), input.industry ?? "apparel");
        const copy = parseProductGeneration(JSON.stringify({
          name: commerce.name || "Product",
          subtitle: commerce.subtitle || commerce.name || "Product",
          description: commerce.description || commerce.subtitle || "Product details are being confirmed.",
          category: commerce.departments[0]?.category || "General",
          gender: commerce.gender,
          kids: commerce.kids,
          departments: commerce.departments.map((entry) => entry.department).filter(Boolean),
          tags: commerce.tags,
          colours: commerce.colours,
        }));
        return { ...copy, colourHex: commerce.colours, commerce, usage: completion };
      }
      return { ...parseProductGeneration(completion.text), colourHex: colourHexFromGeneration(completion.text), usage: completion };
    },
  };
}

async function geminiTest(config: ProviderConfig) {
  const { GoogleGenAI } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  await ai.models.get({ model: config.model });
}

async function geminiComplete(config: ProviderConfig, input: GenerationInput, request: { system: string; user: string }): Promise<Completion> {
  const { GoogleGenAI, ThinkingLevel } = await import("@google/genai");
  const ai = new GoogleGenAI({ apiKey: config.apiKey });
  try {
    const response = await ai.models.generateContent({
      model: config.model,
      contents: [
        { inlineData: { data: input.image.toString("base64"), mimeType: input.mimeType } },
        ...(input.supportingImages ?? []).map((image) => ({ inlineData: { data: image.toString("base64"), mimeType: input.mimeType } })),
        { text: request.user },
      ],
      config: {
        systemInstruction: request.system,
        responseMimeType: "application/json",
        temperature: input.mode === "commerce" ? 0.3 : undefined,
        ...(input.mode === "commerce" ? { responseJsonSchema: buildCommerceResponseSchema(input.industry ?? "apparel") } : {}),
        abortSignal: AbortSignal.timeout(60_000),
        ...geminiThinking(config.model, ThinkingLevel.MINIMAL),
      },
    });
    return { text: response.text ?? "" };
  } catch (error) {
    throw toProviderError(error);
  }
}

async function openAiTest(config: ProviderConfig) {
  const OpenAI = (await import("openai")).default;
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.kind === "openai_compatible" ? config.endpoint : undefined,
    timeout: 20_000,
  });
  await client.models.retrieve(config.model);
}

async function openAiComplete(config: ProviderConfig, input: GenerationInput, request: { system: string; user: string }): Promise<Completion> {
  const OpenAI = (await import("openai")).default;
  const client = new OpenAI({
    apiKey: config.apiKey,
    baseURL: config.kind === "openai_compatible" ? config.endpoint : undefined,
    timeout: 60_000,
  });
  try {
    if (config.kind === "openai") {
      const response = await client.responses.create({
        model: config.model,
        input: [
          {
            role: "user",
            content: [
              { type: "input_text", text: `${request.system}\n\n${request.user}` },
              { type: "input_image", image_url: `data:${input.mimeType};base64,${input.image.toString("base64")}`, detail: "low" },
              ...(input.supportingImages ?? []).map((image) => ({ type: "input_image" as const, image_url: `data:${input.mimeType};base64,${image.toString("base64")}`, detail: "low" as const })),
            ],
          },
        ],
      });
      return {
        text: response.output_text ?? "",
        inputTokens: response.usage?.input_tokens,
        outputTokens: response.usage?.output_tokens,
      };
    }
    const response = await client.chat.completions.create({
      model: config.model,
      messages: [
        { role: "system", content: request.system },
        {
          role: "user",
          content: [
            { type: "text", text: request.user },
            { type: "image_url", image_url: { url: `data:${input.mimeType};base64,${input.image.toString("base64")}`, detail: "low" as const } },
            ...(input.supportingImages ?? []).map((image) => ({ type: "image_url" as const, image_url: { url: `data:${input.mimeType};base64,${image.toString("base64")}`, detail: "low" as const } })),
          ],
        },
      ],
      response_format: { type: "json_object" },
    });
    return {
      text: response.choices[0]?.message?.content ?? "",
      inputTokens: response.usage?.prompt_tokens,
      outputTokens: response.usage?.completion_tokens,
    };
  } catch (error) {
    throw toProviderError(error);
  }
}

function buildCommerceResponseSchema(industry: string) {
  const apparel = !industry || industry === "apparel";
  const detailKeys = detailFields(industry).map((field) => field.key);
  const detailProperties: Record<string, { type: "string" }> = {};
  for (const key of detailKeys) detailProperties[key] = { type: "string" };
  return {
    type: "object",
    additionalProperties: false,
    required: [
      "name",
      "subtitle",
      "description",
      "category",
      ...(apparel ? ["gender", "kids"] : []),
      "membersOnly",
      "departments",
      "tags",
      "colours",
      "priceKes",
      "compareAtKes",
      "badge",
      "seoTitle",
      "seoDescription",
      "details",
    ],
    properties: {
      name: { type: "string" },
      subtitle: { type: "string" },
      description: { type: "string" },
      category: { type: "string" },
      ...(apparel
        ? {
            gender: { type: "string", enum: ["men", "women", "unisex"] },
            kids: { type: "boolean" },
          }
        : {}),
      membersOnly: { type: "boolean" },
      departments: {
        type: "array",
        maxItems: 5,
        items: {
          type: "object",
          additionalProperties: false,
          required: ["department", "category"],
          properties: {
            department: { type: "string" },
            category: { type: "string" },
          },
        },
      },
      tags: { type: "array", maxItems: 8, items: { type: "string" } },
      colours: {
        type: "array",
        items: {
          type: "object",
          required: ["name", "hex"],
          properties: { id: { type: "string" }, name: { type: "string" }, hex: { type: "string" } },
        },
      },
      priceKes: { anyOf: [{ type: "number" }, { type: "null" }] },
      compareAtKes: { anyOf: [{ type: "number" }, { type: "null" }] },
      badge: { type: "string", enum: ["", "new", "sale", "rare"] },
      seoTitle: { type: "string" },
      seoDescription: { type: "string" },
      details: {
        type: "object",
        additionalProperties: false,
        required: detailKeys,
        properties: detailProperties,
      },
    },
  };
}

function geminiThinking(model: string, minimal: import("@google/genai").ThinkingLevel) {
  if (/gemini-3/i.test(model)) return { thinkingConfig: { thinkingLevel: minimal } };
  if (/gemini-2\.5|thinking/i.test(model)) return { thinkingConfig: { thinkingBudget: 0 } };
  return {};
}

function toProviderError(error: unknown) {
  if (error instanceof ProviderRequestError) return error;
  const status = typeof error === "object" && error && "status" in error ? Number(error.status) : 0;
  if (status > 0) return new ProviderRequestError(classifyProviderStatus(status, error instanceof Error ? error.message : ""), "provider");
  const category: ProviderFailure = classifyProviderException(error);
  return new ProviderRequestError(category, category);
}
