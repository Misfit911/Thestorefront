import { decryptSecret } from "@/lib/ai-studio/crypto";
import { fallbackAllowed, ProviderRequestError, providerFailureMessage, type ProviderFailure } from "@/lib/ai-studio/fallback";
import {
  DEFAULT_SYSTEM_PROMPT,
  GenerationParseError,
  keepKnownDepartments,
  type GeneratedProductCopy,
} from "@/lib/ai-studio/generation";
import { createAiProvider, type ProviderConfig } from "@/lib/ai-studio/providers";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import type { StaffContext, StudioContext } from "@/lib/ai-studio/guard";
import { activePrompt, listProviders, providerSecret, studioLimits } from "@/lib/db/ai-studio";
import {
  activeGeneration,
  claimGenerationJob,
  completeGenerationJob,
  createGenerationJob,
  failGenerationJob,
  generationByKey,
  generationQuota,
  readGeneration,
  saveGenerationEdits,
  storeCatalogue,
  storeDepartmentNames,
} from "@/lib/db/ai-generations";
import { readUploadSession } from "@/lib/db/ai-uploads";
import { getObject } from "@/lib/storage";
import sharp from "sharp";

type Gate = { studio: StudioContext; staff: StaffContext };

export class GenerationActionError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function generationFailure(error: unknown) {
  if (error instanceof GenerationActionError) return Response.json({ error: error.message }, { status: error.status });
  console.error(error);
  return Response.json({ error: "Generation failed" }, { status: 500 });
}

type ListedProvider = Awaited<ReturnType<typeof listProviders>>[number];

function publicJob(job: { id: string; status: string; model: string; fallbackUsed: boolean; errorCategory: string; errorMessage: string }) {
  return {
    id: job.id,
    status: job.status,
    model: job.model,
    fallbackUsed: job.fallbackUsed,
    errorCategory: job.errorCategory,
    errorMessage: job.errorMessage,
  };
}

export async function startGeneration(gate: Gate, sessionId: string, idempotencyKey: string) {
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new GenerationActionError("Draft was not found", 404);
  if (session.expired || session.status === "saved") throw new GenerationActionError("This draft has expired", 410);
  const baselines = session.images.filter((image) => image.isBaseline);
  if (baselines.length !== 1) throw new GenerationActionError("Select exactly one baseline photograph.", 400);
  if (session.sellingPriceCents <= 0) throw new GenerationActionError("Enter the selling price first.", 400);
  const existingKey = await generationByKey(idempotencyKey);
  if (existingKey) {
    if (existingKey.sessionId !== session.id || !canReadSession(gate, existingKey.storeId)) throw new GenerationActionError("Draft was not found", 404);
    return { job: publicJob(existingKey), run: existingKey.status === "pending" };
  }
  const running = await activeGeneration(session.id);
  if (running) {
    const age = Date.now() - (running.startedAt ?? running.createdAt).getTime();
    if (age < 120_000) return { job: publicJob(running), run: running.status === "pending" };
    await failGenerationJob(running.id, "timeout", providerFailureMessage("timeout"), running.startedAt);
  }
  const providers = await listProviders();
  const primary = providers.find((provider) => provider.enabled && provider.isDefault && provider.hasKey);
  if (!primary) throw new GenerationActionError("Add a default provider before generating.", 400);
  const limits = await studioLimits();
  const quota = await generationQuota(session.storeId, session.id);
  const generationLimit = limits?.maxGenerationsPerHour ?? 20;
  const regenerationLimit = limits?.maxRegenerationsPerHour ?? 3;
  if (quota.regeneration && quota.regenerations >= regenerationLimit) {
    throw new GenerationActionError("The regeneration limit for this hour has been reached.", 429);
  }
  if (!quota.regeneration && quota.generations >= generationLimit) {
    throw new GenerationActionError("The generation limit for this hour has been reached.", 429);
  }
  const prompt = await activePrompt();
  const created = await createGenerationJob({
    sessionId: session.id,
    storeId: session.storeId,
    staffUserId: gate.staff.userId,
    baselineImageId: baselines[0].id,
    promptId: prompt?.id ?? null,
    requestedProviderId: primary.id,
    model: primary.model,
    additionalPrompt: session.additionalPrompt,
    idempotencyKey,
  });
  return { job: publicJob(created.job), run: created.created || created.job.status === "pending" };
}

export async function processGeneration(jobId: string) {
  const claimed = await claimGenerationJob(jobId);
  if (!claimed) return;
  try {
    const session = await readUploadSession(claimed.sessionId);
    const baseline = session?.images.find((image) => image.id === claimed.baselineImageId);
    if (!session || !baseline) {
      await failGenerationJob(claimed.id, "invalid_input", "The baseline photograph is no longer on this draft.", claimed.startedAt);
      return;
    }
    const image = await modelImage(baseline);
    if (!image) {
      await failGenerationJob(claimed.id, "invalid_input", "The baseline photograph could not be read.", claimed.startedAt);
      return;
    }
    const providers = await listProviders();
    const primary = providers.find((provider) => provider.id === claimed.requestedProviderId) ?? providers.find((provider) => provider.enabled && provider.isDefault && provider.hasKey);
    const fallback = providers.find((provider) => provider.enabled && provider.isFallback && provider.hasKey && provider.id !== primary?.id);
    if (!primary) {
      await failGenerationJob(claimed.id, "invalid_credentials", "Add a default provider before generating.", claimed.startedAt);
      return;
    }
    const prompt = await activePrompt();
    const catalogue = await storeCatalogue(session.storeId);
    const knownDepartments = catalogue.map((department) => department.name);
    let usedFallback = false;
    const sequence = [primary, fallback].filter((provider): provider is ListedProvider => Boolean(provider));
    for (const [index, provider] of sequence.entries()) {
      try {
        const { usage, ...fields } = await generateWith(provider, {
          image,
          systemPrompt: prompt?.body || DEFAULT_SYSTEM_PROMPT,
          additionalPrompt: session.additionalPrompt,
          sizes: session.sizes.map((size) => size.label),
          colours: session.colours.map((colour) => colour.name),
          departments: knownDepartments,
          categories: catalogue.map((department) => ({ department: department.name, names: department.categories })),
        });
        await completeGenerationJob({
          id: claimed.id,
          providerId: provider.id,
          model: provider.model,
          fallbackUsed: usedFallback,
          attempt: index + 1,
          output: keepKnownDepartments(fields, knownDepartments),
          inputTokens: usage.inputTokens,
          outputTokens: usage.outputTokens,
          startedAt: claimed.startedAt,
        });
        return;
      } catch (error) {
        const category = categoryOf(error);
        const canFallback = index === 0 && Boolean(fallback) && fallbackAllowed(category);
        if (canFallback) {
          usedFallback = true;
          continue;
        }
        await failGenerationJob(claimed.id, category, providerFailureMessage(category), claimed.startedAt);
        return;
      }
    }
  } catch (error) {
    console.error("generation", error instanceof Error ? error.name : "error");
    await failGenerationJob(jobId, "unknown", providerFailureMessage("unknown"), claimed.startedAt).catch(() => undefined);
  }
}

async function modelImage(image: { storageKey: string; modelKey: string | null }) {
  if (image.modelKey) {
    const stored = await getObject(image.modelKey).catch(() => null);
    if (stored) return Buffer.from(stored.bytes);
  }
  const catalogue = await getObject(image.storageKey).catch(() => null);
  if (!catalogue) return null;
  return sharp(Buffer.from(catalogue.bytes))
    .resize({ width: 768, height: 768, fit: "inside", withoutEnlargement: true })
    .webp({ quality: 76 })
    .toBuffer();
}

async function generateWith(
  provider: ListedProvider,
  input: {
    image: Buffer;
    systemPrompt: string;
    additionalPrompt: string;
    sizes: string[];
    colours: string[];
    departments: string[];
    categories: { department: string; names: string[] }[];
  },
) {
  const secret = await providerSecret(provider.id);
  if (!secret) throw new ProviderRequestError("invalid_credentials", "missing key");
  const config: ProviderConfig = {
    kind: provider.kind as ProviderConfig["kind"],
    apiKey: decryptSecret(secret),
    model: provider.model,
    endpoint: provider.endpoint || undefined,
  };
  const client = await createAiProvider(config);
  return client.generateProductDetails({
    image: input.image,
    mimeType: "image/webp",
    systemPrompt: input.systemPrompt,
    additionalPrompt: input.additionalPrompt,
    sizes: input.sizes,
    colours: input.colours,
    departments: input.departments,
    categories: input.categories,
  });
}

function categoryOf(error: unknown): ProviderFailure {
  if (error instanceof GenerationParseError) return error.category === "malformed" ? "malformed" : "invalid_input";
  if (error instanceof ProviderRequestError) return error.category;
  return "unknown";
}

export async function generationForStaff(gate: Gate, id: string) {
  const job = await readGeneration(id);
  if (!job || !canReadSession(gate, job.storeId)) throw new GenerationActionError("Generation was not found", 404);
  return job;
}

export async function editGeneration(gate: Gate, id: string, output: GeneratedProductCopy) {
  const job = await generationForStaff(gate, id);
  if (job.status !== "completed") throw new GenerationActionError("This generation is not ready to edit.", 409);
  const known = await storeDepartmentNames(job.storeId);
  const saved = await saveGenerationEdits(id, keepKnownDepartments(output, known));
  if (!saved) throw new GenerationActionError("Generation was not found", 404);
  return generationForStaff(gate, id);
}
