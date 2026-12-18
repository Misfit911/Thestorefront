import { decryptSecret } from "@/lib/ai-studio/crypto";
import {
  fallbackAllowed,
  ProviderRequestError,
  providerFailureMessage,
  providerSequence,
  withProviderRetry,
  type ProviderFailure,
} from "@/lib/ai-studio/fallback";
import {
  brandMentionAllowed,
  buildStaticStorePrefix,
  DEFAULT_SYSTEM_PROMPT,
  GenerationParseError,
  keepKnownDepartments,
  type GeneratedProductCopy,
  type StaticCatalogueEntry,
} from "@/lib/ai-studio/generation";
import { GENERATION_JOB_LEASE_MS, withGenerationSlot } from "@/lib/ai-studio/concurrency";
import { createAiProvider, type ProviderConfig } from "@/lib/ai-studio/providers";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import type { StaffContext, StudioContext } from "@/lib/ai-studio/guard";
import { providerReady } from "@/lib/ai-studio/validators";
import { activePrompt, listProviders, providerSecret, studioLimits } from "@/lib/db/ai-studio";
import {
  activeGeneration,
  activeGenerationStale,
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
  touchGenerationJob,
} from "@/lib/db/ai-generations";
import { applyColourHex, applyNamedColourGroups, readUploadSession } from "@/lib/db/ai-uploads";
import { generationGroups, imageColourId } from "@/lib/commerce/colour-groups";
import { readSellerInput, type CommerceDraft } from "@/lib/commerce/draft";
import { getStoreById } from "@/lib/db/queries";
import { getObject } from "@/lib/storage";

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

/** Thrown when this worker's lease was taken over; the worker must stop writing. */
class LeaseLostError extends Error {
  constructor() {
    super("generation lease lost");
    this.name = "LeaseLostError";
  }
}

/** Thrown when a stored model image is absent. Never regenerated on the hot path. */
class ModelImageMissingError extends Error {
  constructor() {
    super("model image missing");
    this.name = "ModelImageMissingError";
  }
}

const MODEL_IMAGE_MISSING_MESSAGE = "Model image is missing — reprocess the upload";

/**
 * Wall-clock limit of the function that runs processGeneration (your route's
 * maxDuration). Retries only start if they can finish inside it. Set
 * GENERATION_EXECUTION_LIMIT_MS to match the platform limit.
 */
const EXECUTION_LIMIT_MS = Math.max(60_000, Number(process.env.GENERATION_EXECUTION_LIMIT_MS) || 300_000);
const EXECUTION_MARGIN_MS = 5_000;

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

async function handoff(job: { id: string; status: string; model: string; fallbackUsed: boolean; errorCategory: string; errorMessage: string }) {
  return {
    job: publicJob(job),
    run: job.status === "pending",
  };
}

/**
 * Returns a handoff when the active job is still alive, or null when it was
 * stale and has been failed (so a new job may be created).
 */
async function settleActiveGeneration(running: Awaited<ReturnType<typeof activeGeneration>>) {
  if (!running) return null;
  if (!activeGenerationStale(running)) return handoff(running);
  await failGenerationJob(running.id, "timeout", providerFailureMessage("timeout"), running.startedAt, {
    leaseToken: running.leaseToken,
    expectedStatuses: [running.status],
    expiredBefore: new Date(Date.now() - GENERATION_JOB_LEASE_MS),
  });
  return null;
}

export async function startGeneration(gate: Gate, sessionId: string, idempotencyKey: string) {
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new GenerationActionError("Draft was not found", 404);
  if (session.expired || session.status === "saved") throw new GenerationActionError("This draft has expired", 410);
  const baselines = session.images.filter((image) => image.isBaseline);
  if (baselines.length !== 1) throw new GenerationActionError("Select exactly one baseline photograph.", 400);
  if (session.sellingPriceCents <= 0) throw new GenerationActionError("Enter the selling price first.", 400);
  const providers = await listProviders();
  const existingKey = await generationByKey(idempotencyKey);
  if (existingKey) {
    if (existingKey.sessionId !== session.id || !canReadSession(gate, existingKey.storeId)) throw new GenerationActionError("Draft was not found", 404);
    return handoff(existingKey);
  }
  const alive = await settleActiveGeneration(await activeGeneration(session.id));
  if (alive) return alive;
  const primary = providers.find((provider) => provider.enabled && provider.isDefault && providerReady(provider));
  if (!primary) throw new GenerationActionError("Add a default provider before generating.", 400);
  const limits = await studioLimits(session.storeId);
  const quota = await generationQuota(session.storeId, session.id);
  const generationLimit = limits?.maxGenerationsPerHour ?? 20;
  const regenerationLimit = limits?.maxRegenerationsPerHour ?? 3;
  if (quota.regeneration && quota.regenerations >= regenerationLimit) {
    throw new GenerationActionError("The regeneration limit for this hour has been reached.", 429);
  }
  if (!quota.regeneration && quota.generations >= generationLimit) {
    throw new GenerationActionError("The generation limit for this hour has been reached.", 429);
  }
  const prompt = await activePrompt(session.storeId);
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
  return handoff(created.job);
}

export async function startCommerceGeneration(gate: Gate, sessionId: string, idempotencyKey: string) {
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new GenerationActionError("Draft was not found", 404);
  if (session.expired || session.status === "saved") throw new GenerationActionError("This draft has expired", 410);
  const baselines = session.images.filter((image) => image.isBaseline);
  if (baselines.length !== 1) throw new GenerationActionError("Select a primary photograph.", 400);
  const providers = await listProviders();
  const existingKey = await generationByKey(idempotencyKey);
  if (existingKey) {
    if (existingKey.sessionId !== session.id || !canReadSession(gate, existingKey.storeId)) throw new GenerationActionError("Draft was not found", 404);
    return handoff(existingKey);
  }
  const alive = await settleActiveGeneration(await activeGeneration(session.id));
  if (alive) return alive;
  const primary = providers.find((provider) => provider.enabled && provider.isDefault && providerReady(provider));
  if (!primary) throw new GenerationActionError("Add a default provider before generating.", 400);
  const limits = await studioLimits(session.storeId);
  const quota = await generationQuota(session.storeId, session.id);
  const generationLimit = limits?.maxGenerationsPerHour ?? 20;
  if (quota.generations >= generationLimit && !quota.regeneration) {
    throw new GenerationActionError("The generation limit for this hour has been reached.", 429);
  }
  const prompt = await activePrompt(session.storeId);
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
  return handoff(created.job);
}

export async function processGeneration(jobId: string, mode: "catalogue" | "commerce" = "catalogue") {
  const claimed = await claimGenerationJob(jobId);
  if (!claimed) return;
  const lease = claimed.leaseToken ?? null;
  const fail = (category: string, message: string) =>
    failGenerationJob(claimed.id, category, message, claimed.startedAt, { leaseToken: lease, expectedStatuses: ["processing"] });
  const beat = async () => {
    if (!(await touchGenerationJob(claimed.id, lease))) throw new LeaseLostError();
  };
  const deadlineAt = Date.now() + EXECUTION_LIMIT_MS - EXECUTION_MARGIN_MS;

  await withGenerationSlot(async () => {
    try {
      // Waiting for a slot can consume lease time; refresh before real work.
      await beat();

      const providers = await listProviders();
      const sequence = providerSequence(providers, claimed.requestedProviderId);
      if (sequence.length === 0) {
        await fail("invalid_credentials", "Add a default provider before generating.");
        return;
      }
      const session = await readUploadSession(claimed.sessionId);
      const baseline = session?.images.find((image) => image.id === claimed.baselineImageId);
      if (!session || !baseline) {
        await fail("invalid_input", "The baseline photograph is no longer on this draft.");
        return;
      }

      let image: Buffer;
      try {
        image = await modelImage(baseline);
      } catch (error) {
        if (error instanceof ModelImageMissingError) {
          await fail("invalid_input", MODEL_IMAGE_MISSING_MESSAGE);
          return;
        }
        throw error;
      }

      const prompt = await activePrompt(session.storeId);
      const shop = await getStoreById(session.storeId);
      const catalogue = await storeCatalogue(session.storeId);
      const isService = (kind: string) => kind === "service" || kind === "service-category";
      const checkoutCatalogue = catalogue.filter((department) => !isService(department.sourceKind));
      const knownDepartments = checkoutCatalogue.map((department) => department.name);
      const serviceDepartments = catalogue.filter((department) => isService(department.sourceKind)).map((department) => department.name);
      const seller = readSellerInput(session.sellerInput);
      const groups = mode === "commerce" ? generationGroups(session.colours, session.images, seller.variations) : [];
      const supporting: { id: string; groupId: string; bytes: Buffer }[] = [];
      if (mode === "commerce") {
        for (const extra of session.images) {
          if (extra.id === baseline.id) continue;
          try {
            supporting.push({ id: extra.id, groupId: imageColourId(extra, session.colours), bytes: await modelImage(extra) });
          } catch (error) {
            if (error instanceof ModelImageMissingError) {
              await fail("invalid_input", MODEL_IMAGE_MISSING_MESSAGE);
              return;
            }
            throw error;
          }
        }
      }
      const photos = [
        { id: baseline.id, groupId: imageColourId(baseline, session.colours), primary: true },
        ...supporting.map((extra) => ({ id: extra.id, groupId: extra.groupId, primary: false })),
      ];
      const brandAllowed = brandMentionAllowed(seller.notes, session.additionalPrompt, shop?.storePrompt);
      const systemPrompt = mode === "commerce" ? shop?.storePrompt || "" : prompt?.body || DEFAULT_SYSTEM_PROMPT;
      const currency = shop?.currency ?? "KES";

      // Built once per job; identical across products of the same store/mode.
      const staticCatalogue: StaticCatalogueEntry[] = catalogue.map((department) => ({
        department: department.name,
        categories: department.categories,
        service: isService(department.sourceKind),
      }));
      const staticPrefix = buildStaticStorePrefix({ systemPrompt, industry: shop?.industry, currency, mode, catalogue: staticCatalogue });
      console.info("generation-prefix", { jobId: claimed.id, chars: staticPrefix.length });

      let usedFallback = false;
      for (const [index, provider] of sequence.entries()) {
        try {
          await beat();
          const run = () =>
            generateWith(provider, {
              image,
              industry: shop?.industry,
              systemPrompt,
              staticPrefix,
              additionalPrompt: seller.notes || session.additionalPrompt,
              sizes: mode === "commerce" && seller.sizes.length > 0 ? seller.sizes : session.sizes.map((size) => size.label),
              colours: groups.length > 0 ? groups.map((group) => group.name).filter(Boolean) : mode === "commerce" && seller.colours.length > 0 ? seller.colours : session.colours.map((colour) => colour.name).filter((name) => name.toLowerCase() !== "default"),
              colourGroups: groups,
              photos,
              supportingImages: supporting.map((extra) => extra.bytes),
              departments: knownDepartments,
              serviceDepartments,
              categories: checkoutCatalogue.map((department) => ({ department: department.name, names: department.categories })),
              mode,
              priceKes: seller.priceKes,
              stockQuantity: seller.stockQuantity,
              currency,
              brandAllowed,
              seller,
            });
          const generated =
            provider.kind === "gemini"
              ? await withProviderRetry({
                  provider: `${provider.id}/${provider.model}`,
                  task: run,
                  categoryOf,
                  budgetMs: Math.max(0, deadlineAt - Date.now()),
                  deadlineAt,
                  heartbeat: beat,
                  onEvent: (event) => console.info("generation-retry", { jobId: claimed.id, model: provider.model, ...event }),
                })
              : await run();

          const { usage, colourHex, commerce, ...fields } = generated;
          const draft = commerce
            ? {
                ...commerce,
                departments: commerce.departments.map((entry) => {
                  const match = catalogue.find((department) => department.slug === entry.department || department.name.toLowerCase() === entry.department.toLowerCase());
                  return { department: match?.slug ?? entry.department, category: entry.category };
                }),
              }
            : undefined;
          await finishCopy({
            id: claimed.id,
            leaseToken: lease,
            sessionId: session.id,
            providerId: provider.id,
            model: provider.model,
            fallbackUsed: usedFallback,
            attempt: index + 1,
            fields,
            colourHex,
            commerce: draft,
            known: knownDepartments,
            inputTokens: usage.inputTokens,
            outputTokens: usage.outputTokens,
            cachedContentTokenCount: usage.cachedContentTokenCount,
            startedAt: claimed.startedAt,
          });
          return;
        } catch (error) {
          if (error instanceof LeaseLostError) return;
          const category = categoryOf(error);
          const hasNext = index < sequence.length - 1;
          if (hasNext && fallbackAllowed(category)) {
            usedFallback = true;
            continue;
          }
          await fail(category, providerFailureMessage(category));
          return;
        }
      }
    } catch (error) {
      if (error instanceof LeaseLostError) return;
      console.error("generation", error instanceof Error ? error.name : "error");
      await fail("unknown", providerFailureMessage("unknown")).catch(() => undefined);
    }
  });
}

async function finishCopy(input: {
  id: string;
  leaseToken: string | null;
  sessionId: string;
  providerId: string;
  model: string;
  fallbackUsed: boolean;
  attempt: number;
  fields: GeneratedProductCopy;
  colourHex: { name: string; hex: string }[];
  known: string[];
  commerce?: CommerceDraft;
  inputTokens?: number;
  outputTokens?: number;
  cachedContentTokenCount?: number;
  startedAt: Date | null;
}) {
  const won = await completeGenerationJob({
    id: input.id,
    leaseToken: input.leaseToken,
    providerId: input.providerId,
    model: input.model,
    fallbackUsed: input.fallbackUsed,
    attempt: input.attempt,
    output: {
      ...keepKnownDepartments(input.fields, input.known),
      ...(input.colourHex.length > 0 ? { colours: input.colourHex } : {}),
      ...(input.commerce ? { commerce: input.commerce } : {}),
    },
    inputTokens: input.inputTokens,
    outputTokens: input.outputTokens,
    cachedContentTokenCount: input.cachedContentTokenCount,
    startedAt: input.startedAt,
  });
  // A stale worker must not touch session colours after losing the job.
  if (won === false) return;
  if (input.commerce?.colours.some((colour) => colour.id)) await applyNamedColourGroups(input.sessionId, input.commerce.colours);
  await applyColourHex(input.sessionId, input.colourHex);
}

/** Reads the pre-resized model image only. Missing keys are an upload defect, not something to repair here. */
async function modelImage(image: { modelKey: string | null }) {
  if (!image.modelKey) throw new ModelImageMissingError();
  const stored = await getObject(image.modelKey).catch(() => null);
  if (!stored) throw new ModelImageMissingError();
  return Buffer.from(stored.bytes);
}

async function generateWith(
  provider: ListedProvider,
  input: {
    image: Buffer;
    systemPrompt: string;
    staticPrefix?: string;
    industry?: string;
    additionalPrompt: string;
    sizes: string[];
    colours: string[];
    departments: string[];
    serviceDepartments?: string[];
    categories: { department: string; names: string[] }[];
    mode?: "catalogue" | "commerce";
    priceKes?: number | null;
    stockQuantity?: number | null;
    currency?: string;
    brandAllowed?: boolean;
    seller?: ReturnType<typeof readSellerInput>;
    colourGroups?: { id: string; name: string; imageIds: string[] }[];
    photos?: { id: string; groupId: string; primary: boolean }[];
    supportingImages?: Buffer[];
  },
) {
  const secret = await providerSecret(provider.id);
  if (!secret) throw new ProviderRequestError("invalid_credentials", "missing key");
  const config: ProviderConfig = {
    kind: provider.kind as ProviderConfig["kind"],
    apiKey: decryptSecret(secret),
    model: provider.model,
    endpoint: provider.endpoint || undefined,
    serviceTier: provider.serviceTier,
  };
  const client = await createAiProvider(config);
  return client.generateProductDetails({
    image: input.image,
    mimeType: "image/webp",
    systemPrompt: input.systemPrompt,
    staticPrefix: input.staticPrefix,
    industry: input.industry,
    additionalPrompt: input.additionalPrompt,
    sizes: input.sizes,
    colours: input.colours,
    departments: input.departments,
    serviceDepartments: input.serviceDepartments,
    categories: input.categories,
    mode: input.mode,
    priceKes: input.priceKes,
    stockQuantity: input.stockQuantity,
    currency: input.currency,
    brandAllowed: input.brandAllowed,
    seller: input.seller,
    colourGroups: input.colourGroups,
    photos: input.photos,
    supportingImages: input.supportingImages,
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