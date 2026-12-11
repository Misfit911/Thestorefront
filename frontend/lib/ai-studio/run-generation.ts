import { decryptSecret } from "@/lib/ai-studio/crypto";
import { fallbackAllowed, localFailureFallsBack, ProviderRequestError, providerFailureMessage, type ProviderFailure } from "@/lib/ai-studio/fallback";
import {
  buildGenerationRequest,
  buildLocalModelPrompt,
  DEFAULT_SYSTEM_PROMPT,
  GenerationParseError,
  colourHexFromGeneration,
  keepKnownDepartments,
  productCopyFromLocalText,
  type GeneratedProductCopy,
} from "@/lib/ai-studio/generation";
import { createAiProvider, type ProviderConfig } from "@/lib/ai-studio/providers";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import type { StaffContext, StudioContext } from "@/lib/ai-studio/guard";
import { providerReady } from "@/lib/ai-studio/validators";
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
  readGenerationJob,
  saveGenerationEdits,
  storeCatalogue,
  storeDepartmentNames,
} from "@/lib/db/ai-generations";
import { applyColourHex, readUploadSession } from "@/lib/db/ai-uploads";
import { readSellerInput, type CommerceDraft } from "@/lib/commerce/draft";
import { getStoreById } from "@/lib/db/queries";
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

function publicJob(job: { id: string; status: string; model: string; fallbackUsed: boolean; errorCategory: string; errorMessage: string }, localPrompt: string | null = null) {
  return {
    id: job.id,
    status: job.status,
    model: job.model,
    fallbackUsed: job.fallbackUsed,
    errorCategory: job.errorCategory,
    errorMessage: job.errorMessage,
    localPrompt,
  };
}

const LOCAL_STALE_MS = 100 * 60 * 1000;

type UploadSession = NonNullable<Awaited<ReturnType<typeof readUploadSession>>>;

async function localPromptFor(session: UploadSession) {
  const prompt = await activePrompt(session.storeId);
  const catalogue = await storeCatalogue(session.storeId);
  const request = buildLocalModelPrompt({
    additionalPrompt: session.additionalPrompt,
    sizes: session.sizes.map((size) => size.label),
    colours: session.colours.map((colour) => colour.name),
    departments: catalogue.map((department) => department.name),
    categories: catalogue.map((department) => ({ department: department.name, names: department.categories })),
  });
  return `${prompt?.body || DEFAULT_SYSTEM_PROMPT}\n\n${request}`;
}

async function handoff(job: { id: string; status: string; model: string; fallbackUsed: boolean; errorCategory: string; errorMessage: string; requestedProviderId: string | null }, session: UploadSession, providers: ListedProvider[]) {
  const provider = providers.find((item) => item.id === job.requestedProviderId);
  const local = provider?.kind === "local" && (job.status === "pending" || job.status === "processing");
  if (local && job.status === "pending") await claimGenerationJob(job.id);
  const fresh = local ? await readGeneration(job.id) : null;
  const status = fresh?.status ?? job.status;
  const stillLocal = Boolean(provider?.kind === "local" && (status === "pending" || status === "processing"));
  return {
    job: publicJob({ ...job, status }, stillLocal ? await localPromptFor(session) : null),
    run: !stillLocal && status === "pending",
  };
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
    return handoff(existingKey, session, providers);
  }
  const running = await activeGeneration(session.id);
  if (running) {
    const runningProvider = providers.find((provider) => provider.id === running.requestedProviderId);
    const staleMs = runningProvider?.kind === "local" ? LOCAL_STALE_MS : 120_000;
    const age = Date.now() - (running.startedAt ?? running.createdAt).getTime();
    if (age < staleMs) return handoff(running, session, providers);
    await failGenerationJob(running.id, "timeout", providerFailureMessage("timeout"), running.startedAt);
  }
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
  return handoff(created.job, session, providers);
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
    return handoff(existingKey, session, providers);
  }
  const running = await activeGeneration(session.id);
  if (running) {
    const age = Date.now() - (running.startedAt ?? running.createdAt).getTime();
    if (age < 120_000) return handoff(running, session, providers);
    await failGenerationJob(running.id, "timeout", providerFailureMessage("timeout"), running.startedAt);
  }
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
  return handoff(created.job, session, providers);
}

export async function processGeneration(jobId: string, mode: "catalogue" | "commerce" = "catalogue") {
  const claimed = await claimGenerationJob(jobId);
  if (!claimed) return;
  try {
    const providers = await listProviders();
    const primary = providers.find((provider) => provider.id === claimed.requestedProviderId) ?? providers.find((provider) => provider.enabled && provider.isDefault && providerReady(provider));
    if (primary?.kind === "local") {
      if (mode === "commerce") {
        await failGenerationJob(claimed.id, "unavailable", "Set a cloud model as the default provider before generating a batch.", claimed.startedAt);
      }
      return;
    }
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
    const fallback = providers.find((provider) => provider.enabled && provider.isFallback && providerReady(provider) && provider.kind !== "local" && provider.id !== primary?.id);
    if (!primary) {
      await failGenerationJob(claimed.id, "invalid_credentials", "Add a default provider before generating.", claimed.startedAt);
      return;
    }
    const prompt = await activePrompt(session.storeId);
    const shop = await getStoreById(session.storeId);
    const catalogue = await storeCatalogue(session.storeId);
    const checkoutCatalogue = catalogue.filter((department) => department.sourceKind !== "service" && department.sourceKind !== "service-category");
    const knownDepartments = checkoutCatalogue.map((department) => department.name);
    const serviceDepartments = catalogue.filter((department) => department.sourceKind === "service" || department.sourceKind === "service-category").map((department) => department.name);
    let usedFallback = false;
    const sequence = [primary, fallback].filter((provider): provider is ListedProvider => Boolean(provider));
    for (const [index, provider] of sequence.entries()) {
      try {
        const seller = readSellerInput(session.sellerInput);
        const generated = await generateWith(provider, {
          image,
          industry: shop?.industry,
          systemPrompt: mode === "commerce" ? shop?.storePrompt || "" : prompt?.body || DEFAULT_SYSTEM_PROMPT,
          additionalPrompt: seller.notes || session.additionalPrompt,
          sizes: mode === "commerce" && seller.sizes.length > 0 ? seller.sizes : session.sizes.map((size) => size.label),
          colours: mode === "commerce" && seller.colours.length > 0 ? seller.colours : session.colours.map((colour) => colour.name),
          departments: knownDepartments,
          serviceDepartments,
          categories: checkoutCatalogue.map((department) => ({ department: department.name, names: department.categories })),
          mode,
          priceKes: seller.priceKes,
          stockQuantity: seller.stockQuantity,
          seller,
        });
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

async function finishCopy(input: {
  id: string;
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
  startedAt: Date | null;
}) {
  await completeGenerationJob({
    id: input.id,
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
    startedAt: input.startedAt,
  });
  await applyColourHex(input.sessionId, input.colourHex);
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
    seller?: ReturnType<typeof readSellerInput>;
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
    seller: input.seller,
  });
}

function categoryOf(error: unknown): ProviderFailure {
  if (error instanceof GenerationParseError) return error.category === "malformed" ? "malformed" : "invalid_input";
  if (error instanceof ProviderRequestError) return error.category;
  return "unknown";
}

type GenerationRow = NonNullable<Awaited<ReturnType<typeof readGenerationJob>>>;

const LOCAL_CLIENT_ERRORS = {
  no_webgpu: { category: "unavailable" as const, message: "This browser cannot run the on-device model." },
  timeout: { category: "timeout" as const, message: "The on-device model took too long." },
  unavailable: { category: "unavailable" as const, message: "The on-device model could not run." },
};

export async function localModelImage(gate: Gate, jobId: string) {
  const job = await readGenerationJob(jobId);
  if (!job || !canReadSession(gate, job.storeId)) throw new GenerationActionError("Generation was not found", 404);
  const session = await readUploadSession(job.sessionId);
  const baseline = session?.images.find((image) => image.id === job.baselineImageId);
  if (!baseline) throw new GenerationActionError("The baseline photograph is no longer on this draft.", 404);
  const bytes = await modelImage(baseline);
  if (!bytes) throw new GenerationActionError("The baseline photograph could not be read.", 404);
  return bytes;
}

export async function acceptLocalResult(gate: Gate, jobId: string, body: { text?: string; error?: keyof typeof LOCAL_CLIENT_ERRORS }) {
  const job = await readGenerationJob(jobId);
  if (!job || !canReadSession(gate, job.storeId)) throw new GenerationActionError("Generation was not found", 404);
  if (job.status !== "pending" && job.status !== "processing") return generationForStaff(gate, jobId);
  if (job.status === "pending") await claimGenerationJob(job.id);
  const current = await readGenerationJob(job.id);
  if (!current || current.status !== "processing") return generationForStaff(gate, jobId);
  const providers = await listProviders();
  const primary = providers.find((provider) => provider.id === current.requestedProviderId);
  if (!primary || primary.kind !== "local") throw new GenerationActionError("This generation is not running on this computer.", 409);
  const session = await readUploadSession(current.sessionId);
  if (!session) {
    await failGenerationJob(current.id, "invalid_input", "The baseline photograph is no longer on this draft.", current.startedAt);
    return generationForStaff(gate, jobId);
  }
  if (body.text) {
    try {
      const catalogue = await storeCatalogue(session.storeId);
      const known = catalogue.map((department) => department.name);
      const colourHex = colourHexFromGeneration(body.text);
      const fields = productCopyFromLocalText(body.text, {
        departments: known,
        categories: catalogue.flatMap((department) => department.categories),
      });
      await finishCopy({
        id: current.id,
        sessionId: session.id,
        providerId: primary.id,
        model: primary.model,
        fallbackUsed: false,
        attempt: 1,
        fields,
        colourHex,
        known,
        startedAt: current.startedAt,
      });
      return generationForStaff(gate, jobId);
    } catch (error) {
      const category = categoryOf(error);
      if (!localFailureFallsBack(category)) {
        await failGenerationJob(current.id, category, providerFailureMessage(category), current.startedAt);
        return generationForStaff(gate, jobId);
      }
      await runCloudFallback(current, session, providers, primary.id, { category, message: providerFailureMessage(category) });
      return generationForStaff(gate, jobId);
    }
  }
  const mapped = LOCAL_CLIENT_ERRORS[body.error ?? "unavailable"];
  await runCloudFallback(current, session, providers, primary.id, mapped);
  return generationForStaff(gate, jobId);
}

async function runCloudFallback(job: GenerationRow, session: UploadSession, providers: ListedProvider[], localId: string, localFailure: { category: ProviderFailure; message: string }) {
  const fallback = providers.find((provider) => provider.enabled && provider.isFallback && providerReady(provider) && provider.kind !== "local" && provider.id !== localId);
  if (!fallback) {
    await failGenerationJob(job.id, localFailure.category, localFailure.message, job.startedAt);
    return;
  }
  const stillRunning = await readGenerationJob(job.id);
  if (!stillRunning || stillRunning.status !== "processing") return;
  try {
    const baseline = session.images.find((image) => image.id === job.baselineImageId);
    const image = baseline ? await modelImage(baseline) : null;
    if (!image) {
      await failGenerationJob(job.id, "invalid_input", "The baseline photograph could not be read.", job.startedAt);
      return;
    }
    const prompt = await activePrompt(session.storeId);
    const catalogue = await storeCatalogue(session.storeId);
    const knownDepartments = catalogue.map((department) => department.name);
    const { usage, colourHex, ...fields } = await generateWith(fallback, {
      image,
      systemPrompt: prompt?.body || DEFAULT_SYSTEM_PROMPT,
      additionalPrompt: session.additionalPrompt,
      sizes: session.sizes.map((size) => size.label),
      colours: session.colours.map((colour) => colour.name),
      departments: knownDepartments,
      categories: catalogue.map((department) => ({ department: department.name, names: department.categories })),
    });
    await finishCopy({
      id: job.id,
      sessionId: session.id,
      providerId: fallback.id,
      model: fallback.model,
      fallbackUsed: true,
      attempt: 2,
      fields,
      colourHex,
      known: knownDepartments,
      inputTokens: usage.inputTokens,
      outputTokens: usage.outputTokens,
      startedAt: job.startedAt,
    });
  } catch (error) {
    const category = categoryOf(error);
    await failGenerationJob(job.id, category, providerFailureMessage(category), job.startedAt);
  }
}

export async function generationForStaff(gate: Gate, id: string) {
  const job = await readGeneration(id);
  if (!job || !canReadSession(gate, job.storeId)) throw new GenerationActionError("Generation was not found", 404);
  const row = await readGenerationJob(id);
  let localPrompt: string | null = null;
  if (row && (row.status === "pending" || row.status === "processing")) {
    const provider = (await listProviders()).find((item) => item.id === row.requestedProviderId);
    if (provider?.kind === "local") {
      const session = await readUploadSession(row.sessionId);
      if (session) localPrompt = await localPromptFor(session);
    }
  }
  return { ...job, localPrompt };
}

export async function editGeneration(gate: Gate, id: string, output: GeneratedProductCopy) {
  const job = await generationForStaff(gate, id);
  if (job.status !== "completed") throw new GenerationActionError("This generation is not ready to edit.", 409);
  const known = await storeDepartmentNames(job.storeId);
  const saved = await saveGenerationEdits(id, keepKnownDepartments(output, known));
  if (!saved) throw new GenerationActionError("Generation was not found", 404);
  return generationForStaff(gate, id);
}
