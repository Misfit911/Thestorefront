import { buildGenerationRequest, colourHexFromGeneration, parseProductGeneration, type GeneratedProductCopy } from "@/lib/ai-studio/generation";
import {
  classifyProviderException,
  classifyProviderStatus,
  ProviderRequestError,
  type ProviderFailure,
} from "@/lib/ai-studio/fallback";
import type { ProviderKind } from "@/lib/ai-studio/validators";

export type GenerationInput = {
  image: Buffer;
  mimeType: string;
  systemPrompt: string;
  additionalPrompt?: string;
  sizes: string[];
  colours?: string[];
  departments?: string[];
  categories?: { department: string; names: string[] }[];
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
      if (config.kind === "local") return { ok: true as const };
      try {
        if (config.kind === "gemini") await geminiTest(config);
        else await openAiTest(config);
        return { ok: true as const };
      } catch (error) {
        const category = classifyProviderException(error);
        return { ok: false as const, category, error: category };
      }
    },
    async generateProductDetails(input: GenerationInput): Promise<GeneratedProductCopy & { colourHex: { name: string; hex: string }[]; usage: Completion }> {
      if (config.kind === "local") throw new ProviderRequestError("unavailable", "local");
      const request = buildGenerationRequest(input);
      const completion =
        config.kind === "gemini" ? await geminiComplete(config, input, request) : await openAiComplete(config, input, request);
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
        { text: request.user },
      ],
      config: {
        systemInstruction: request.system,
        responseMimeType: "application/json",
        abortSignal: AbortSignal.timeout(120_000),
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
            { type: "image_url", image_url: { url: `data:${input.mimeType};base64,${input.image.toString("base64")}`, detail: "low" } },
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
