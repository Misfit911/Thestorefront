import { decryptSecret } from "@/lib/ai-studio/crypto";
import { fallbackAllowed, ProviderRequestError, providerFailureMessage, providerSequence, type ProviderFailure } from "@/lib/ai-studio/fallback";
import {
  brandMentionAllowed,
  buildGenerationRequest,
  DEFAULT_SYSTEM_PROMPT,
  GenerationParseError,
  keepKnownDepartments,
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
  saveGenerationEdits,
  storeCatalogue,
  storeDepartmentNames,
} from "@/lib/db/ai-generations";
import { applyColourHex, applyNamedColourGroups, readUploadSession } from "@/lib/db/ai-uploads";
import { generationGroups, imageColourId } from "@/lib/commerce/colour-groups";
import { readSellerInput, validateSellerFields, type CommerceDraft } from "@/lib/commerce/draft";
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

const STALE_MS = 5 * 60 * 1000;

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
  const running = await activeGeneration(session.id);
  if (running) {
    const age = Date.now() - (running.startedAt ?? running.createdAt).getTime();
    if (age < STALE_MS) return handoff(running);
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
  return handoff(created.job);
}

export async function startCommerceGeneration(gate: Gate, sessionId: string, idempotencyKey: string) {
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new GenerationActionError("Draft was not found", 404);
  if (session.expired || session.status === "saved") throw new GenerationActionError("This draft has expired", 410);
  const baselines = session.images.filter((image) => image.isBaseline);
  if (baselines.length !== 1) throw new GenerationActionError("Select a primary photograph.", 400);
  const shop = await getStoreById(session.storeId);
  const sellerCheck = validateSellerFields(readSellerInput(session.sellerInput), shop?.industry ?? "apparel", {
    photoCount: session.images.length,
    requireForGeneration: true,
  });
  if (!sellerCheck.ok) {
    throw new GenerationActionError(sellerCheck.messages[0] || "Complete the required seller fields before generating.", 400);
  }
  const providers = await listProviders();
  const existingKey = await generationByKey(idempotencyKey);
  if (existingKey) {
    if (existingKey.sessionId !== session.id || !canReadSession(gate, existingKey.storeId)) throw new GenerationActionError("Draft was not found", 404);
    return handoff(existingKey);
  }
  const running = await activeGeneration(session.id);
  if (running) {
    const age = Date.now() - (running.startedAt ?? running.createdAt).getTime();
    if (age < STALE_MS) return handoff(running);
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
  return handoff(created.job);
}

export type ExistingCopyContext = Partial<{
  name: string;
  subtitle: string;
  description: string;
  seoTitle: string;
  seoDescription: string;
  tags: string[];
  details: Record<string, string>;
}>;

export async function processGeneration(jobId: string, mode: "catalogue" | "commerce" = "catalogue", existingCopy?: ExistingCopyContext) {
  const claimed = await claimGenerationJob(jobId);
  if (!claimed) return;
  try {
    const providers = await listProviders();
    const sequence = providerSequence(providers, claimed.requestedProviderId);
    if (sequence.length === 0) {
      await failGenerationJob(claimed.id, "invalid_credentials", "Add a default provider before generating.", claimed.startedAt);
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
    const prompt = await activePrompt(session.storeId);
    const shop = await getStoreById(session.storeId);
    const catalogue = await storeCatalogue(session.storeId);
    const checkoutCatalogue = catalogue.filter((department) => department.sourceKind !== "service" && department.sourceKind !== "service-category");
    const knownDepartments = checkoutCatalogue.map((department) => department.name);
    const serviceDepartments = catalogue.filter((department) => department.sourceKind === "service" || department.sourceKind === "service-category").map((department) => department.name);
    const seller = readSellerInput(session.sellerInput);
    const groups = mode === "commerce" ? generationGroups(session.colours, session.images, seller.variations) : [];
    const supporting: { id: string; groupId: string; bytes: Buffer }[] = [];
    if (mode === "commerce") {
      for (const extra of session.images) {
        if (extra.id === baseline.id) continue;
        const bytes = await modelImage(extra);
        if (bytes) supporting.push({ id: extra.id, groupId: imageColourId(extra, session.colours), bytes });
      }
    }
    const photos = [
      { id: baseline.id, groupId: imageColourId(baseline, session.colours), primary: true },
      ...supporting.map((extra) => ({ id: extra.id, groupId: extra.groupId, primary: false })),
    ];
    const brandAllowed = brandMentionAllowed(seller.notes, session.additionalPrompt, shop?.storePrompt);
    let usedFallback = false;
    for (const [index, provider] of sequence.entries()) {
      try {
        const notes = seller.notes.trim() && session.additionalPrompt.trim() && !seller.notes.includes(session.additionalPrompt.trim())
          ? `${seller.notes.trim()}\n${session.additionalPrompt.trim()}`
          : seller.notes || session.additionalPrompt;
        const generated = await generateWith(provider, {
          image,
          industry: shop?.industry,
          systemPrompt: mode === "commerce" ? shop?.storePrompt || "" : prompt?.body || DEFAULT_SYSTEM_PROMPT,
          additionalPrompt: notes,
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
          currency: shop?.currency ?? "KES",
          brandAllowed,
          seller,
          storeContext: shop ? { name: shop.companyName, description: shop.description, country: shop.country } : undefined,
          existingCopy,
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
        const hasNext = index < sequence.length - 1;
        if (hasNext && fallbackAllowed(category)) {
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
  if (input.commerce?.colours.some((colour) => colour.id)) await applyNamedColourGroups(input.sessionId, input.commerce.colours);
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
    currency?: string;
    brandAllowed?: boolean;
    seller?: ReturnType<typeof readSellerInput>;
    colourGroups?: { id: string; name: string; imageIds: string[] }[];
    photos?: { id: string; groupId: string; primary: boolean }[];
    supportingImages?: Buffer[];
    storeContext?: { name?: string; description?: string; country?: string };
    existingCopy?: ExistingCopyContext;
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
    currency: input.currency,
    brandAllowed: input.brandAllowed,
    seller: input.seller,
    colourGroups: input.colourGroups,
    photos: input.photos,
    supportingImages: input.supportingImages,
    storeContext: input.storeContext,
    existingCopy: input.existingCopy,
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
