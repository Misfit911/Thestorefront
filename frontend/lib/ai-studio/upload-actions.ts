import { isSafeObjectKey } from "@/lib/images";
import { kesToCents } from "@/lib/money";
import { beginUpload, endUpload, enqueueSession } from "@/lib/ai-studio/inflight";
import { ImageProcessError, processStudioImage } from "@/lib/ai-studio/process-image";
import { normalizeMime, sniffImage, validateUploadBatch } from "@/lib/ai-studio/uploads";
import { uploadSessionSchema } from "@/lib/ai-studio/validators";
import type { StaffContext, StudioContext } from "@/lib/ai-studio/guard";
import {
  addUploadImage,
  createUploadSession,
  markUploadReady,
  readUploadSession,
  replaceUploadDetails,
  storageUsage,
  sweepExpiredUploads,
} from "@/lib/db/ai-uploads";
import { studioLimits } from "@/lib/db/ai-studio";
import { getStoreById } from "@/lib/db/queries";
import { deleteObject, putObject, storageConfigured } from "@/lib/storage";
import { CUSTOMS_SLUG } from "@/lib/stores";

type Gate = { studio: StudioContext; staff: StaffContext };

export class UploadActionError extends Error {
  status: number;

  constructor(message: string, status: number) {
    super(message);
    this.status = status;
  }
}

export function uploadFailure(error: unknown) {
  if (error instanceof UploadActionError) return Response.json({ error: error.message }, { status: error.status });
  console.error(error);
  return Response.json({ error: "Upload failed" }, { status: 500 });
}

const fallbackLimits = {
  maxColours: 5,
  maxPhotosPerColour: 7,
  maxPhotosPerProduct: 35,
  maxImageBytes: 3_145_728,
  maxConcurrentUploads: 5,
  maxMonthlyUploadBytes: 2_147_483_648,
  maxStorageBytes: 10_737_418_240,
};

async function limits(storeId?: string | null) {
  const row = await studioLimits(storeId);
  return row
    ? {
        maxColours: row.maxColours,
        maxPhotosPerColour: row.maxPhotosPerColour,
        maxPhotosPerProduct: row.maxPhotosPerProduct,
        maxImageBytes: row.maxImageBytes,
        maxConcurrentUploads: row.maxConcurrentUploads,
        maxMonthlyUploadBytes: row.maxMonthlyUploadBytes,
        maxStorageBytes: row.maxStorageBytes,
      }
    : fallbackLimits;
}

export async function storeForUpload(gate: Gate, requested: string | null) {
  if (gate.studio.kind === "store") {
    const store = await getStoreById(gate.studio.storeId);
    return store && store.slug !== CUSTOMS_SLUG ? store.id : null;
  }
  if (gate.staff.role !== "owner") {
    if (!gate.staff.storeId) return null;
    const store = await getStoreById(gate.staff.storeId);
    return store && store.slug !== CUSTOMS_SLUG ? store.id : null;
  }
  if (!requested) return null;
  const store = await getStoreById(requested);
  return store && store.slug !== CUSTOMS_SLUG ? store.id : null;
}

export function canReadSession(gate: Gate, storeId: string) {
  if (gate.staff.role === "owner" && gate.studio.kind === "platform") return true;
  const ownStore = gate.studio.kind === "store" ? gate.studio.storeId : gate.staff.storeId;
  return ownStore === storeId;
}

async function readyLimits(storeId?: string | null) {
  await sweepExpiredUploads().catch((error) => console.error("upload sweep", error));
  return limits(storeId);
}

export async function initiateUpload(gate: Gate, body: unknown) {
  const parsed = uploadSessionSchema.safeParse(body);
  if (!parsed.success) throw new UploadActionError(parsed.error.issues[0]?.message ?? "Check the product details", 400);
  const storeId = await storeForUpload(gate, parsed.data.storeId ?? null);
  if (!storeId) throw new UploadActionError("Choose a selling shop. Customs cannot hold new products.", 400);
  const activeLimits = await readyLimits(storeId);
  const countError = validateUploadBatch(
    {
      colourCount: parsed.data.colours.length,
      photosPerColour: [],
      fileBytes: [],
      baselineCount: 1,
      concurrent: 1,
    },
    activeLimits,
  ).find((error) => error.includes("colour"));
  if (countError) throw new UploadActionError(countError, 400);
  const session = await createUploadSession({
    storeId,
    staffUserId: gate.staff.userId,
    sellingPriceCents: kesToCents(parsed.data.sellingPriceKes),
    additionalPrompt: parsed.data.additionalPrompt,
    colours: parsed.data.colours,
    sizes: parsed.data.sizes,
    stock: parsed.data.stock,
  });
  return session;
}

export async function updateUpload(gate: Gate, sessionId: string, body: unknown) {
  const session = await assertSession(gate, sessionId);
  const parsed = uploadSessionSchema.safeParse(body);
  if (!parsed.success) throw new UploadActionError(parsed.error.issues[0]?.message ?? "Check the product details", 400);
  const activeLimits = await limits(session.storeId);
  if (parsed.data.colours.length > activeLimits.maxColours) {
    throw new UploadActionError(`A product can have at most ${activeLimits.maxColours} colours.`, 400);
  }
  return replaceUploadDetails(session.id, {
    sellingPriceCents: kesToCents(parsed.data.sellingPriceKes),
    additionalPrompt: parsed.data.additionalPrompt,
    colours: parsed.data.colours,
    sizes: parsed.data.sizes,
    stock: parsed.data.stock,
  });
}

export async function assertSession(gate: Gate, sessionId: string) {
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new UploadActionError("Upload was not found", 404);
  if (session.status === "saved") throw new UploadActionError("This draft is already in the catalogue.", 409);
  if (session.expired) throw new UploadActionError("This upload has expired", 410);
  return session;
}

async function removeWritten(keys: string[]) {
  // Best effort: a failed cleanup must never hide the original error.
  await Promise.allSettled(keys.map((key) => deleteObject(key)));
}

export async function acceptUpload(gate: Gate, sessionId: string, colourName: string, file: File, options?: { baseline?: boolean }) {
  const session = await assertSession(gate, sessionId);
  const named = colourName.trim();
  const colour = named ? session.colours.find((item) => item.name.toLowerCase() === named.toLowerCase()) : null;
  if (named && !colour) throw new UploadActionError("Choose a colour for this photograph", 400);
  const activeLimits = await limits(session.storeId);
  if (!storageConfigured()) throw new UploadActionError("Image storage is not configured", 503);
  if (file.size > activeLimits.maxImageBytes) throw new UploadActionError("Each original photograph must be 3 MB or smaller.", 400);
  const declared = normalizeMime(file.type);
  if (declared !== "image/jpeg" && declared !== "image/png" && declared !== "image/webp") {
    throw new UploadActionError("Use a JPEG, PNG, or WebP image", 400);
  }
  const started = beginUpload(gate.staff.userId, activeLimits.maxConcurrentUploads);
  if (!started) throw new UploadActionError(`Upload at most ${activeLimits.maxConcurrentUploads} photographs at once.`, 429);
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    return await enqueueSession(session.id, async () => {
      const current = await assertSession(gate, session.id);
      if (buffer.length > activeLimits.maxImageBytes) throw new UploadActionError("Each original photograph must be 3 MB or smaller.", 400);
      const sniffed = sniffImage(buffer);
      if (!sniffed || sniffed.mimeType !== declared) throw new UploadActionError("That file is not a readable JPEG, PNG, or WebP image.", 400);
      const photos = colour ? current.images.filter((image) => image.colourName.toLowerCase() === colour.name.toLowerCase()).length : 0;
      if (colour && photos + 1 > activeLimits.maxPhotosPerColour) {
        throw new UploadActionError(`A colour can have at most ${activeLimits.maxPhotosPerColour} photographs.`, 400);
      }
      if (current.images.length + 1 > activeLimits.maxPhotosPerProduct) {
        throw new UploadActionError(`A product can have at most ${activeLimits.maxPhotosPerProduct} photographs.`, 400);
      }
      const usage = await storageUsage(current.storeId);
      if (usage.monthlyOriginal + buffer.length > activeLimits.maxMonthlyUploadBytes) {
        throw new UploadActionError("This store has reached its monthly upload limit.", 429);
      }
      const processed = await processStudioImage(buffer);
      if (usage.managed + processed.catalogue.length + processed.thumb.length + processed.model.length > activeLimits.maxStorageBytes) {
        throw new UploadActionError("AI Studio storage is full.", 429);
      }
      const imageId = crypto.randomUUID();
      const catalogueKey = `ai-studio/${current.storeId}/${current.id}/${imageId}.webp`;
      const thumbKey = `ai-studio/${current.storeId}/${current.id}/${imageId}-thumb.webp`;
      const modelKey = `ai-studio/${current.storeId}/${current.id}/${imageId}-model.webp`;
      if (!isSafeObjectKey(catalogueKey) || !isSafeObjectKey(thumbKey) || !isSafeObjectKey(modelKey)) {
        throw new UploadActionError("Could not store that image", 400);
      }
      const written: string[] = [];
      try {
        await putObject(catalogueKey, processed.catalogue, processed.mimeType);
        written.push(catalogueKey);
        await putObject(thumbKey, processed.thumb, processed.mimeType);
        written.push(thumbKey);
        await putObject(modelKey, processed.model, processed.mimeType);
        written.push(modelKey);
        return await addUploadImage({
          sessionId: current.id,
          storeId: current.storeId,
          staffUserId: gate.staff.userId,
          colourName: colour?.name ?? "",
          catalogueKey,
          thumbKey,
          modelKey,
          originalBytes: buffer.length,
          catalogueBytes: processed.catalogue.length,
          thumbBytes: processed.thumb.length,
          modelBytes: processed.model.length,
          baseline: options?.baseline,
        });
      } catch (error) {
        await removeWritten(written);
        throw error;
      }
    });
  } catch (error) {
    if (error instanceof ImageProcessError) throw new UploadActionError(error.message, 400);
    throw error;
  } finally {
    endUpload(gate.staff.userId);
  }
}

export async function completeUpload(gate: Gate, sessionId: string) {
  const session = await assertSession(gate, sessionId);
  const baselines = session.images.filter((image) => image.isBaseline).length;
  if (baselines !== 1) throw new UploadActionError("Select exactly one baseline photograph.", 400);
  if (session.images.length === 0) throw new UploadActionError("Add a photograph before continuing.", 400);
  const activeLimits = await limits(session.storeId);
  const perColour = session.colours.map((colour) => session.images.filter((image) => image.colourName === colour.name).length);
  const errors = validateUploadBatch(
    {
      colourCount: session.colours.length,
      photosPerColour: perColour,
      fileBytes: [],
      baselineCount: baselines,
      concurrent: 1,
    },
    activeLimits,
  );
  if (errors.length > 0) throw new UploadActionError(errors[0] ?? "Check the photographs", 400);
  return markUploadReady(session.id);
}
