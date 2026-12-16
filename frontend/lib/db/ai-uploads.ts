import { and, asc, desc, eq, inArray, lt, notInArray } from "drizzle-orm";
import { db } from "@/lib/db";
import {
  aiGenerationJobs,
  aiStorageLedger,
  aiUploadColours,
  aiUploadImages,
  aiUploadSessions,
  aiUploadSizes,
  aiUploadStock,
} from "@/lib/db/schema";
import { deleteObject } from "@/lib/storage";
import { merchantGroups, storedColourKey } from "@/lib/commerce/colour-groups";

const DAY_MS = 24 * 60 * 60 * 1000;

export async function sweepExpiredUploads() {
  const expired = await db
    .select({ id: aiUploadSessions.id })
    .from(aiUploadSessions)
    .where(and(lt(aiUploadSessions.expiresAt, new Date()), inArray(aiUploadSessions.status, ["open", "ready"])));
  for (const session of expired) {
    const images = await db.select().from(aiUploadImages).where(eq(aiUploadImages.sessionId, session.id));
    try {
      for (const image of images) {
        await deleteObject(image.storageKey);
        await deleteObject(image.thumbKey);
        if (image.modelKey) await deleteObject(image.modelKey);
      }
    } catch (error) {
      console.error("upload sweep", error);
      continue;
    }
    await db
      .update(aiStorageLedger)
      .set({ releasedAt: new Date() })
      .where(and(eq(aiStorageLedger.sessionId, session.id), inArray(aiStorageLedger.kind, ["catalogue", "thumbnail", "model"])));
    await db.update(aiUploadSessions).set({ status: "expired" }).where(eq(aiUploadSessions.id, session.id));
  }
}

export async function storageUsage(storeId: string) {
  const monthStart = new Date();
  monthStart.setUTCDate(1);
  monthStart.setUTCHours(0, 0, 0, 0);
  const rows = await db
    .select({
      byteSize: aiStorageLedger.byteSize,
      kind: aiStorageLedger.kind,
      createdAt: aiStorageLedger.createdAt,
      releasedAt: aiStorageLedger.releasedAt,
    })
    .from(aiStorageLedger)
    .where(eq(aiStorageLedger.storeId, storeId));
  let monthlyOriginal = 0;
  let managed = 0;
  for (const row of rows) {
    if (row.kind === "original" && row.createdAt >= monthStart) monthlyOriginal += row.byteSize;
    if (!row.releasedAt) managed += row.byteSize;
  }
  return { monthlyOriginal, managed };
}

export async function createUploadSession(input: {
  storeId: string;
  staffUserId: string;
  sellingPriceCents: number;
  additionalPrompt: string;
  colours: { name: string; hex: string }[];
  sizes: { label: string }[];
  stock: { colourName: string; sizeLabel: string; quantity: number; hidden: boolean }[];
  batchId?: string | null;
  sort?: number;
  sellerInput?: Record<string, unknown>;
}) {
  const id = crypto.randomUUID();
  const expiresAt = new Date(Date.now() + DAY_MS);
  await db.transaction(async (tx) => {
    await tx.insert(aiUploadSessions).values({
      id,
      storeId: input.storeId,
      staffUserId: input.staffUserId,
      batchId: input.batchId ?? null,
      sort: input.sort ?? 0,
      status: "open",
      sellingPriceCents: input.sellingPriceCents,
      additionalPrompt: input.additionalPrompt,
      sellerInput: input.sellerInput ?? {},
      expiresAt,
    });
    if (input.colours.length > 0) {
      await tx.insert(aiUploadColours).values(
        input.colours.map((colour, index) => ({
          id: crypto.randomUUID(),
          sessionId: id,
          name: colour.name,
          hex: colour.hex,
          sort: index,
        })),
      );
    }
    if (input.sizes.length > 0) {
      await tx.insert(aiUploadSizes).values(
        input.sizes.map((size, index) => ({
          id: crypto.randomUUID(),
          sessionId: id,
          label: size.label,
          sort: index,
        })),
      );
    }
    if (input.stock.length > 0) {
      await tx.insert(aiUploadStock).values(
        input.stock.map((row) => ({
          id: crypto.randomUUID(),
          sessionId: id,
          colourName: row.colourName,
          sizeLabel: row.sizeLabel,
          quantity: row.quantity,
          hidden: row.hidden,
        })),
      );
    }
  });
  return readUploadSession(id);
}

export async function readUploadSession(id: string) {
  const [session] = await db.select().from(aiUploadSessions).where(eq(aiUploadSessions.id, id)).limit(1);
  if (!session) return null;
  const [colours, sizes, stock, images] = await Promise.all([
    db.select().from(aiUploadColours).where(eq(aiUploadColours.sessionId, id)).orderBy(asc(aiUploadColours.sort)),
    db.select().from(aiUploadSizes).where(eq(aiUploadSizes.sessionId, id)).orderBy(asc(aiUploadSizes.sort)),
    db.select().from(aiUploadStock).where(eq(aiUploadStock.sessionId, id)),
    db.select().from(aiUploadImages).where(eq(aiUploadImages.sessionId, id)).orderBy(asc(aiUploadImages.sort)),
  ]);
  return {
    id: session.id,
    storeId: session.storeId,
    staffUserId: session.staffUserId,
    batchId: session.batchId,
    sort: session.sort,
    status: session.status,
    sellingPriceCents: session.sellingPriceCents,
    additionalPrompt: session.additionalPrompt,
    sellerInput: session.sellerInput,
    expiresAt: session.expiresAt.toISOString(),
    expired: session.expiresAt.getTime() <= Date.now() || session.status === "expired",
    colours: colours.map((colour) => ({ id: colour.id, name: colour.name, hex: colour.hex, sort: colour.sort })),
    sizes: sizes.map((size) => ({ id: size.id, label: size.label, sort: size.sort })),
    stock: stock.map((row) => ({
      colourName: row.colourName,
      sizeLabel: row.sizeLabel,
      quantity: row.quantity,
      hidden: row.hidden,
    })),
    images: images.map((image) => ({
      id: image.id,
      colourName: image.colourName,
      sort: image.sort,
      storageKey: image.storageKey,
      thumbKey: image.thumbKey,
      modelKey: image.modelKey,
      byteSize: image.byteSize,
      isBaseline: image.isBaseline,
    })),
  };
}

export async function listUploadSessions(storeId: string) {
  const rows = await db
    .select()
    .from(aiUploadSessions)
    .where(and(eq(aiUploadSessions.storeId, storeId), inArray(aiUploadSessions.status, ["open", "ready", "generated"])))
    .orderBy(desc(aiUploadSessions.createdAt))
    .limit(50);
  const listed = [];
  for (const row of rows) {
    if (row.expiresAt.getTime() <= Date.now()) continue;
    const images = await db.select({ id: aiUploadImages.id, isBaseline: aiUploadImages.isBaseline }).from(aiUploadImages).where(eq(aiUploadImages.sessionId, row.id));
    listed.push({
      id: row.id,
      status: row.status,
      sellingPriceCents: row.sellingPriceCents,
      expiresAt: row.expiresAt.toISOString(),
      imageCount: images.length,
      hasBaseline: images.some((image) => image.isBaseline),
      createdAt: row.createdAt.toISOString(),
    });
  }
  return listed;
}

export async function replaceUploadDetails(
  id: string,
  input: {
    sellingPriceCents: number;
    additionalPrompt: string;
    colours: { id?: string; name: string; hex: string }[];
    sizes: { label: string }[];
    stock: { colourName: string; sizeLabel: string; quantity: number; hidden: boolean }[];
  },
) {
  const current = await readUploadSession(id);
  if (!current || current.expired || current.status === "saved") return null;
  const removed = current.colours.filter((colour) => !input.colours.some((next) => next.id === colour.id || next.name.toLowerCase() === colour.name.toLowerCase()));
  const removedImages = current.images.filter((image) => removed.some((colour) => colour.name === image.colourName));
  for (const image of removedImages) {
    await deleteObject(image.storageKey);
    await deleteObject(image.thumbKey);
    if (image.modelKey) await deleteObject(image.modelKey);
  }
  await db.transaction(async (tx) => {
    await tx
      .update(aiUploadSessions)
      .set({
        sellingPriceCents: input.sellingPriceCents,
        additionalPrompt: input.additionalPrompt,
        status: "open",
      })
      .where(eq(aiUploadSessions.id, id));
    await detachGenerationImages(tx, id, removedImages.map((image) => image.id));
    for (const colour of removed) {
      await tx.delete(aiUploadImages).where(and(eq(aiUploadImages.sessionId, id), eq(aiUploadImages.colourName, colour.name)));
    }
    const keptIds = new Set(input.colours.map((colour) => colour.id).filter(Boolean));
    for (const colour of current.colours) {
      if (!keptIds.has(colour.id) && removed.some((item) => item.id === colour.id)) {
        await tx.delete(aiUploadColours).where(eq(aiUploadColours.id, colour.id));
      }
    }
    for (const [index, colour] of input.colours.entries()) {
      const existing = current.colours.find((item) => item.id === colour.id) ?? current.colours.find((item) => item.name.toLowerCase() === colour.name.toLowerCase());
      if (existing) {
        await tx.update(aiUploadColours).set({ name: colour.name, hex: colour.hex, sort: index }).where(eq(aiUploadColours.id, existing.id));
        if (existing.name !== colour.name) {
          await tx
            .update(aiUploadImages)
            .set({ colourName: colour.name })
            .where(and(eq(aiUploadImages.sessionId, id), eq(aiUploadImages.colourName, existing.name)));
        }
      } else {
        await tx.insert(aiUploadColours).values({
          id: crypto.randomUUID(),
          sessionId: id,
          name: colour.name,
          hex: colour.hex,
          sort: index,
        });
      }
    }
    await tx.delete(aiUploadSizes).where(eq(aiUploadSizes.sessionId, id));
    if (input.sizes.length > 0) {
      await tx.insert(aiUploadSizes).values(
        input.sizes.map((size, index) => ({
          id: crypto.randomUUID(),
          sessionId: id,
          label: size.label,
          sort: index,
        })),
      );
    }
    await tx.delete(aiUploadStock).where(eq(aiUploadStock.sessionId, id));
    if (input.stock.length > 0) {
      await tx.insert(aiUploadStock).values(
        input.stock.map((row) => ({
          id: crypto.randomUUID(),
          sessionId: id,
          colourName: row.colourName,
          sizeLabel: row.sizeLabel,
          quantity: row.quantity,
          hidden: row.hidden,
        })),
      );
    }
    for (const image of removedImages) {
      await tx.update(aiStorageLedger).set({ releasedAt: new Date() }).where(eq(aiStorageLedger.storageKey, image.storageKey));
      await tx.update(aiStorageLedger).set({ releasedAt: new Date() }).where(eq(aiStorageLedger.storageKey, image.thumbKey));
      if (image.modelKey) await tx.update(aiStorageLedger).set({ releasedAt: new Date() }).where(eq(aiStorageLedger.storageKey, image.modelKey));
    }
  });
  return readUploadSession(id);
}

export async function addUploadImage(input: {
  sessionId: string;
  storeId: string;
  staffUserId: string;
  colourName: string;
  catalogueKey: string;
  thumbKey: string;
  modelKey: string;
  originalBytes: number;
  catalogueBytes: number;
  thumbBytes: number;
  modelBytes: number;
  baseline?: boolean;
}) {
  const images = await db.select().from(aiUploadImages).where(eq(aiUploadImages.sessionId, input.sessionId));
  const sort = images.filter((image) => image.colourName.toLowerCase() === input.colourName.toLowerCase()).length;
  const id = crypto.randomUUID();
  await db.transaction(async (tx) => {
    await tx.insert(aiUploadImages).values({
      id,
      sessionId: input.sessionId,
      colourName: input.colourName,
      sort,
      storageKey: input.catalogueKey,
      thumbKey: input.thumbKey,
      modelKey: input.modelKey,
      mimeType: "image/webp",
      byteSize: input.catalogueBytes,
      isBaseline: input.baseline ?? images.length === 0,
    });
    await tx.insert(aiStorageLedger).values([
      {
        id: crypto.randomUUID(),
        storeId: input.storeId,
        staffUserId: input.staffUserId,
        storageKey: `${input.catalogueKey}.original`,
        byteSize: input.originalBytes,
        kind: "original",
        sessionId: input.sessionId,
        releasedAt: new Date(),
      },
      {
        id: crypto.randomUUID(),
        storeId: input.storeId,
        staffUserId: input.staffUserId,
        storageKey: input.catalogueKey,
        byteSize: input.catalogueBytes,
        kind: "catalogue",
        sessionId: input.sessionId,
      },
      {
        id: crypto.randomUUID(),
        storeId: input.storeId,
        staffUserId: input.staffUserId,
        storageKey: input.thumbKey,
        byteSize: input.thumbBytes,
        kind: "thumbnail",
        sessionId: input.sessionId,
      },
      {
        id: crypto.randomUUID(),
        storeId: input.storeId,
        staffUserId: input.staffUserId,
        storageKey: input.modelKey,
        byteSize: input.modelBytes,
        kind: "model",
        sessionId: input.sessionId,
      },
    ]);
  });
  return readUploadSession(input.sessionId);
}

type PhotoTx = Parameters<Parameters<typeof db.transaction>[0]>[0];

async function detachGenerationImages(tx: PhotoTx, sessionId: string, imageIds: string[]) {
  if (imageIds.length === 0) return null;
  const [replacement] = await tx
    .select({ id: aiUploadImages.id })
    .from(aiUploadImages)
    .where(and(eq(aiUploadImages.sessionId, sessionId), notInArray(aiUploadImages.id, imageIds)))
    .orderBy(asc(aiUploadImages.sort))
    .limit(1);
  if (replacement) {
    await tx.update(aiGenerationJobs).set({ baselineImageId: replacement.id }).where(inArray(aiGenerationJobs.baselineImageId, imageIds));
  } else {
    await tx.delete(aiGenerationJobs).where(inArray(aiGenerationJobs.baselineImageId, imageIds));
  }
  return replacement?.id ?? null;
}

async function forgetStoredPhoto(image: { storageKey: string; thumbKey: string; modelKey: string | null }) {
  await deleteObject(image.storageKey).catch((error) => console.error("photo delete", error));
  await deleteObject(image.thumbKey).catch((error) => console.error("photo delete", error));
  if (image.modelKey) await deleteObject(image.modelKey).catch((error) => console.error("photo delete", error));
}

export async function removeUploadImage(sessionId: string, imageId: string, options?: { promoteBaseline?: boolean }) {
  const [image] = await db
    .select()
    .from(aiUploadImages)
    .where(and(eq(aiUploadImages.id, imageId), eq(aiUploadImages.sessionId, sessionId)))
    .limit(1);
  if (!image) return null;
  await db.transaction(async (tx) => {
    const replacementId = await detachGenerationImages(tx, sessionId, [image.id]);
    await tx.delete(aiUploadImages).where(eq(aiUploadImages.id, image.id));
    const releasedAt = new Date();
    await tx.update(aiStorageLedger).set({ releasedAt }).where(eq(aiStorageLedger.storageKey, image.storageKey));
    await tx.update(aiStorageLedger).set({ releasedAt }).where(eq(aiStorageLedger.storageKey, image.thumbKey));
    if (image.modelKey) await tx.update(aiStorageLedger).set({ releasedAt }).where(eq(aiStorageLedger.storageKey, image.modelKey));
    if ((options?.promoteBaseline ?? true) && image.isBaseline && replacementId) {
      await tx.update(aiUploadImages).set({ isBaseline: true }).where(eq(aiUploadImages.id, replacementId));
    }
  });
  await forgetStoredPhoto(image);
  return readUploadSession(sessionId);
}

export async function setUploadBaseline(sessionId: string, imageId: string) {
  const [image] = await db
    .select({ id: aiUploadImages.id })
    .from(aiUploadImages)
    .where(and(eq(aiUploadImages.id, imageId), eq(aiUploadImages.sessionId, sessionId)))
    .limit(1);
  if (!image) return null;
  await db.transaction(async (tx) => {
    await tx.update(aiUploadImages).set({ isBaseline: false }).where(eq(aiUploadImages.sessionId, sessionId));
    await tx.update(aiUploadImages).set({ isBaseline: true }).where(eq(aiUploadImages.id, imageId));
  });
  return readUploadSession(sessionId);
}

export async function reorderUploadImages(sessionId: string, colourName: string, imageIds: string[]) {
  await db.transaction(async (tx) => {
    for (const [index, imageId] of imageIds.entries()) {
      await tx
        .update(aiUploadImages)
        .set({ sort: index })
        .where(and(eq(aiUploadImages.id, imageId), eq(aiUploadImages.sessionId, sessionId), eq(aiUploadImages.colourName, colourName)));
    }
  });
  return readUploadSession(sessionId);
}

export async function markUploadReady(sessionId: string) {
  await db.update(aiUploadSessions).set({ status: "ready" }).where(eq(aiUploadSessions.id, sessionId));
  return readUploadSession(sessionId);
}

export async function findSessionImageByKey(key: string) {
  const [image] = await db
    .select({
      sessionId: aiUploadImages.sessionId,
      storageKey: aiUploadImages.storageKey,
      thumbKey: aiUploadImages.thumbKey,
    })
    .from(aiUploadImages)
    .where(eq(aiUploadImages.storageKey, key))
    .limit(1);
  if (image) return image;
  const [thumb] = await db
    .select({
      sessionId: aiUploadImages.sessionId,
      storageKey: aiUploadImages.storageKey,
      thumbKey: aiUploadImages.thumbKey,
    })
    .from(aiUploadImages)
    .where(eq(aiUploadImages.thumbKey, key))
    .limit(1);
  return thumb ?? null;
}

export async function saveSellerInput(sessionId: string, sellerInput: Record<string, unknown>, additionalPrompt: string) {
  await db
    .update(aiUploadSessions)
    .set({ sellerInput, additionalPrompt })
    .where(eq(aiUploadSessions.id, sessionId));
  return readUploadSession(sessionId);
}

export async function ensureSessionColour(sessionId: string, name: string, hex = "#111111") {
  const trimmed = name.trim().slice(0, 40);
  if (!trimmed) return;
  const rows = await db.select().from(aiUploadColours).where(eq(aiUploadColours.sessionId, sessionId));
  if (rows.some((row) => row.name.toLowerCase() === trimmed.toLowerCase())) return;
  await db.insert(aiUploadColours).values({
    id: crypto.randomUUID(),
    sessionId,
    name: trimmed,
    hex: /^#[0-9a-fA-F]{6}$/.test(hex) ? hex : "#111111",
    sort: rows.length,
  });
}

export async function retagOrphanPhotos(sessionId: string, colourNames: string[]) {
  const names = colourNames.map((name) => name.trim()).filter(Boolean);
  if (names.length === 0) return;
  const [images, colours] = await Promise.all([
    db.select().from(aiUploadImages).where(eq(aiUploadImages.sessionId, sessionId)),
    db.select().from(aiUploadColours).where(eq(aiUploadColours.sessionId, sessionId)),
  ]);
  const known = new Set(names.map((name) => name.toLowerCase()));
  const groupIds = new Set(merchantGroups(colours).flatMap((colour) => [colour.id, colour.name]));
  const target = names[0];
  for (const image of images) {
    if (!image.colourName.trim()) continue;
    if (known.has(image.colourName.toLowerCase()) || groupIds.has(image.colourName)) continue;
    await db.update(aiUploadImages).set({ colourName: target }).where(eq(aiUploadImages.id, image.id));
  }
}

export async function createColourGroup(sessionId: string) {
  const id = crypto.randomUUID();
  const rows = await db.select().from(aiUploadColours).where(eq(aiUploadColours.sessionId, sessionId));
  await db.insert(aiUploadColours).values({
    id,
    sessionId,
    name: id,
    hex: "#111111",
    sort: merchantGroups(rows).length,
  });
  return { session: await readUploadSession(sessionId), colourId: id };
}

export async function assignUploadImage(sessionId: string, imageId: string, colourId: string) {
  const session = await readUploadSession(sessionId);
  if (!session) return null;
  const image = session.images.find((item) => item.id === imageId);
  if (!image) return null;
  let colourName = "";
  let sort = image.sort;
  if (colourId) {
    const colour = session.colours.find((item) => item.id === colourId);
    if (!colour) return null;
    colourName = storedColourKey(colour);
    const siblings = session.images.filter((item) => item.id !== image.id && (item.colourName === colour.id || item.colourName.toLowerCase() === colour.name.toLowerCase()));
    if (image.colourName !== colour.id && image.colourName.toLowerCase() !== colour.name.toLowerCase()) sort = siblings.length;
  }
  await db.update(aiUploadImages).set({ colourName, sort }).where(and(eq(aiUploadImages.id, imageId), eq(aiUploadImages.sessionId, sessionId)));
  return readUploadSession(sessionId);
}

export async function deleteColourGroup(sessionId: string, colourId: string) {
  const session = await readUploadSession(sessionId);
  if (!session) return null;
  const colour = session.colours.find((item) => item.id === colourId);
  if (!colour) return session;
  const keys = [colour.id, colour.name].filter((value, index, list) => value && list.indexOf(value) === index);
  await db.transaction(async (tx) => {
    await tx.update(aiUploadImages).set({ colourName: "" }).where(and(eq(aiUploadImages.sessionId, sessionId), inArray(aiUploadImages.colourName, keys)));
    await tx.delete(aiUploadStock).where(and(eq(aiUploadStock.sessionId, sessionId), inArray(aiUploadStock.colourName, keys)));
    await tx.delete(aiUploadColours).where(eq(aiUploadColours.id, colour.id));
  });
  return readUploadSession(sessionId);
}

export async function applyNamedColourGroups(sessionId: string, colours: { id?: string; name: string; hex: string }[]) {
  const named = colours.filter((colour) => colour.id && colour.name.trim());
  if (named.length === 0) return readUploadSession(sessionId);
  const rows = await db.select().from(aiUploadColours).where(eq(aiUploadColours.sessionId, sessionId));
  for (const colour of named) {
    const row = rows.find((item) => item.id === colour.id);
    if (!row) continue;
    const nextName = colour.name.trim().slice(0, 40);
    const nextHex = /^#[0-9a-fA-F]{6}$/.test(colour.hex) ? colour.hex.toLowerCase() : row.hex;
    const keys = [row.id, row.name].filter((value, index, list) => value && list.indexOf(value) === index);
    if (row.name !== nextName || row.hex !== nextHex) {
      await db.update(aiUploadColours).set({ name: nextName, hex: nextHex }).where(eq(aiUploadColours.id, row.id));
    }
    if (row.name !== nextName) {
      await db.update(aiUploadImages).set({ colourName: nextName }).where(and(eq(aiUploadImages.sessionId, sessionId), inArray(aiUploadImages.colourName, keys)));
      await db.update(aiUploadStock).set({ colourName: nextName }).where(and(eq(aiUploadStock.sessionId, sessionId), inArray(aiUploadStock.colourName, keys)));
    }
    row.name = nextName;
    row.hex = nextHex;
  }
  return readUploadSession(sessionId);
}

export async function applyColourHex(sessionId: string, colours: { name: string; hex: string }[]) {
  if (colours.length === 0) return;
  const rows = await db.select().from(aiUploadColours).where(eq(aiUploadColours.sessionId, sessionId));
  for (const colour of colours) {
    const row = rows.find((item) => item.name.toLowerCase() === colour.name.trim().toLowerCase());
    if (!row || row.hex === colour.hex) continue;
    await db.update(aiUploadColours).set({ hex: colour.hex }).where(eq(aiUploadColours.id, row.id));
  }
}
