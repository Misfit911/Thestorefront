import { isSafeObjectKey } from "@/lib/images";
import { studioLimits } from "@/lib/db/ai-studio";
import { UploadActionError, assertSession } from "@/lib/ai-studio/upload-actions";
import type { StaffContext, StudioContext } from "@/lib/ai-studio/guard";
import { deleteObject, getObject, presignPut, storageConfigured } from "@/lib/storage";
import { acceptUpload } from "@/lib/ai-studio/upload-actions";

type Gate = { studio: StudioContext; staff: StaffContext };

const INCOMING = "incoming";

export function incomingKey(storeId: string, sessionId: string) {
  return `ai-studio/${storeId}/${sessionId}/${INCOMING}/${crypto.randomUUID()}.webp`;
}

export function keyBelongsToSession(key: string, storeId: string, sessionId: string) {
  const prefix = `ai-studio/${storeId}/${sessionId}/${INCOMING}/`;
  return key.startsWith(prefix) && key.endsWith(".webp") && isSafeObjectKey(key) && !key.includes("..");
}

export async function signStudioPhoto(gate: Gate, sessionId: string, contentType: string, colourName = "") {
  if (!storageConfigured()) throw new UploadActionError("Image storage is not configured", 503);
  if (contentType !== "image/webp" && contentType !== "image/jpeg") {
    throw new UploadActionError("Upload a WebP or JPEG photograph", 400);
  }
  const session = await assertSession(gate, sessionId);
  const limits = await studioLimits(session.storeId);
  const maxPerProduct = limits?.maxPhotosPerProduct ?? 35;
  const maxPerColour = limits?.maxPhotosPerColour ?? 7;
  if (session.images.length >= maxPerProduct) throw new UploadActionError(`A product can have at most ${maxPerProduct} photographs.`, 400);
  if (colourName.trim()) {
    const count = session.images.filter((image) => image.colourName.toLowerCase() === colourName.trim().toLowerCase()).length;
    if (count >= maxPerColour) throw new UploadActionError(`A colour can have at most ${maxPerColour} photographs.`, 400);
  }
  const key = incomingKey(session.storeId, session.id);
  const uploadUrl = await presignPut(key, contentType);
  return { uploadUrl, key };
}

export async function finishSignedPhoto(gate: Gate, sessionId: string, key: string, colourName: string) {
  const session = await assertSession(gate, sessionId);
  if (!keyBelongsToSession(key, session.storeId, session.id)) throw new UploadActionError("That upload could not be confirmed", 400);
  const stored = await getObject(key);
  if (!stored) throw new UploadActionError("The photograph did not finish uploading", 400);
  if (stored.bytes.byteLength > 3_145_728) {
    await deleteObject(key).catch(() => undefined);
    throw new UploadActionError("Each photograph must be 3 MB or smaller after compression.", 400);
  }
  const file = new File([Buffer.from(stored.bytes)], "photo.webp", { type: stored.contentType || "image/webp" });
  try {
    const named = colourName.trim();
    const next = await acceptUpload(gate, sessionId, named, file, named ? undefined : { baseline: false });
    return next;
  } finally {
    await deleteObject(key).catch(() => undefined);
  }
}
