import { and, asc, desc, eq, inArray } from "drizzle-orm";
import { GenerationActionError, processGeneration, startCommerceGeneration } from "@/lib/ai-studio/run-generation";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import type { StaffContext, StudioContext } from "@/lib/ai-studio/guard";
import { createUploadSession, readUploadSession, saveSellerInput } from "@/lib/db/ai-uploads";
import { recoverExpiredGenerationJobs, storeCatalogue } from "@/lib/db/ai-generations";
import { db } from "@/lib/db";
import { deleteProduct } from "@/lib/db/mutations";
import { aiGenerationJobs, aiGenerationResults, aiProductLinks, aiStudioBatches, aiUploadColours, aiUploadImages, aiUploadSessions } from "@/lib/db/schema";
import { imageColourId } from "@/lib/commerce/colour-groups";
import { sendPush } from "@/lib/alerts";
import { readSellerInput, type SellerInput } from "@/lib/commerce/draft";

type Gate = { studio: Extract<StudioContext, { kind: "store" }>; staff: StaffContext; slug: string };

const MAX_PRODUCTS = 20;
/** Products generated in parallel within one batch. The per-instance semaphore still caps total load. */
export const BATCH_CONCURRENCY = 3;
/** Batches currently being drained by this process. Cross-instance duplicates are stopped by the atomic job claim. */
const ACTIVE_BATCHES = new Set<string>();

export async function createBatch(gate: Gate, count: number) {
  const total = Math.min(MAX_PRODUCTS, Math.max(1, Math.floor(count)));
  const id = crypto.randomUUID();
  await db.insert(aiStudioBatches).values({
    id,
    storeId: gate.studio.storeId,
    staffUserId: gate.staff.userId,
    status: "pending",
  });
  const sessions = [];
  try {
    for (let index = 0; index < total; index += 1) {
      const session = await createUploadSession({
        storeId: gate.studio.storeId,
        staffUserId: gate.staff.userId,
        sellingPriceCents: 0,
        additionalPrompt: "",
        batchId: id,
        sort: index,
        colours: [],
        sizes: [],
        stock: [],
        sellerInput: {},
      });
      if (session) sessions.push(session);
    }
  } catch (error) {
    await db.delete(aiStudioBatches).where(eq(aiStudioBatches.id, id));
    throw error;
  }
  return { id, sessions };
}

export async function addBatchProduct(gate: Gate, batchId: string) {
  const state = await batchState(gate, batchId);
  if (!state) throw new GenerationActionError("Batch was not found", 404);
  if (state.items.length >= MAX_PRODUCTS) throw new GenerationActionError("A batch can hold 20 products.", 400);
  return createUploadSession({
    storeId: gate.studio.storeId,
    staffUserId: gate.staff.userId,
    sellingPriceCents: 0,
    additionalPrompt: "",
    batchId,
    sort: state.items.length,
    colours: [],
    sizes: [],
    stock: [],
    sellerInput: {},
  });
}

export async function saveProductNotes(gate: Gate, sessionId: string, seller: SellerInput) {
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new GenerationActionError("Draft was not found", 404);
  return saveSellerInput(sessionId, { ...seller }, seller.notes);
}

export async function batchState(gate: Gate, batchId: string) {
  const [batch] = await db.select().from(aiStudioBatches).where(eq(aiStudioBatches.id, batchId)).limit(1);
  if (!batch || batch.storeId !== gate.studio.storeId) return null;
  const sessions = await db
    .select()
    .from(aiUploadSessions)
    .where(eq(aiUploadSessions.batchId, batchId))
    .orderBy(asc(aiUploadSessions.sort));
  const jobs = sessions.length
    ? await db
        .select()
        .from(aiGenerationJobs)
        .where(inArray(aiGenerationJobs.sessionId, sessions.map((session) => session.id)))
        .orderBy(desc(aiGenerationJobs.createdAt))
    : [];
  const latest = new Map<string, (typeof jobs)[number]>();
  for (const job of jobs) {
    if (!latest.has(job.sessionId)) latest.set(job.sessionId, job);
  }
  const jobIds = [...latest.values()].map((job) => job.id);
  const completedIds = [...latest.values()].filter((job) => job.status === "completed").map((job) => job.id);
  const sessionIds = sessions.map((session) => session.id);
  const [links, results, images, colourRows, catalogue] = await Promise.all([
    jobIds.length ? db.select({ jobId: aiProductLinks.jobId }).from(aiProductLinks).where(inArray(aiProductLinks.jobId, jobIds)) : [],
    completedIds.length ? db.select().from(aiGenerationResults).where(inArray(aiGenerationResults.jobId, completedIds)) : [],
    sessionIds.length ? db.select().from(aiUploadImages).where(inArray(aiUploadImages.sessionId, sessionIds)).orderBy(asc(aiUploadImages.sort), asc(aiUploadImages.id)) : [],
    sessionIds.length ? db.select().from(aiUploadColours).where(inArray(aiUploadColours.sessionId, sessionIds)).orderBy(asc(aiUploadColours.sort)) : [],
    storeCatalogue(batch.storeId),
  ]);
  const savedIds = new Set(links.map((link) => link.jobId));
  const outputFor = new Map(results.map((result) => [result.jobId, result.editedOutput ?? result.output]));
  const items = sessions.map((session) => {
    const job = latest.get(session.id) ?? null;
    const output = job ? outputFor.get(job.id) : null;
    const commerce = output && typeof output === "object" && "commerce" in output ? (output as { commerce?: unknown }).commerce ?? null : null;
    const colours = colourRows.filter((colour) => colour.sessionId === session.id).map((colour) => ({ id: colour.id, name: colour.name, hex: colour.hex, sort: colour.sort }));
    return {
      sessionId: session.id,
      sort: session.sort,
      status: job?.status ?? "waiting",
      error: job?.errorMessage ?? "",
      seller: readSellerInput(session.sellerInput),
      colours,
      images: images.filter((image) => image.sessionId === session.id).map((image) => ({ id: image.id, thumbKey: image.thumbKey, colourName: image.colourName, isBaseline: image.isBaseline, colourId: imageColourId(image, colours), sort: image.sort })),
      commerce,
      jobId: job?.id ?? null,
      saved: job ? savedIds.has(job.id) : false,
    };
  });
  const done = items.filter((item) => item.status === "completed" || item.status === "failed").length;
  return { id: batch.id, status: batch.status, total: items.length, done, items, catalogue };
}

export async function removeBatchItem(gate: Gate, batchId: string, sessionId: string) {
  const state = await batchState(gate, batchId);
  if (!state) throw new GenerationActionError("Batch was not found", 404);
  const item = state.items.find((entry) => entry.sessionId === sessionId);
  if (!item) throw new GenerationActionError("Product was not found", 404);
  if (item.saved && item.jobId) {
    const [link] = await db.select({ productId: aiProductLinks.productId }).from(aiProductLinks).where(eq(aiProductLinks.jobId, item.jobId)).limit(1);
    if (link) await deleteProduct(gate.studio.storeId, link.productId);
  }
  await db.update(aiUploadSessions).set({ batchId: null }).where(and(eq(aiUploadSessions.id, sessionId), eq(aiUploadSessions.batchId, batchId)));
  return batchState(gate, batchId);
}

export async function markBatchRunning(gate: Gate, batchId: string) {
  const state = await batchState(gate, batchId);
  if (!state) throw new GenerationActionError("Batch was not found", 404);
  if (state.status !== "running") {
    await db.update(aiStudioBatches).set({ status: "running" }).where(eq(aiStudioBatches.id, batchId));
  }
}

export async function runBatch(gate: Gate, batchId: string) {
  const state = await batchState(gate, batchId);
  if (!state) throw new GenerationActionError("Batch was not found", 404);
  await db.update(aiStudioBatches).set({ status: "running" }).where(eq(aiStudioBatches.id, batchId));
  await continueBatch(gate, batchId);
  return batchState(gate, batchId);
}

async function markReady(gate: Gate, batchId: string) {
  const won = await db.transaction(async (tx) => {
    const sessions = await tx.select({ id: aiUploadSessions.id }).from(aiUploadSessions).where(eq(aiUploadSessions.batchId, batchId));
    if (sessions.length === 0) return false;
    const jobs = await tx
      .select({ sessionId: aiGenerationJobs.sessionId, status: aiGenerationJobs.status })
      .from(aiGenerationJobs)
      .where(inArray(aiGenerationJobs.sessionId, sessions.map((session) => session.id)))
      .orderBy(desc(aiGenerationJobs.createdAt));
    const latest = new Map<string, string>();
    for (const job of jobs) if (!latest.has(job.sessionId)) latest.set(job.sessionId, job.status);
    const settled = sessions.every((session) => {
      const status = latest.get(session.id);
      return status === "completed" || status === "failed";
    });
    if (!settled) return false;
    const [updated] = await tx
      .update(aiStudioBatches)
      .set({ status: "ready", finishedAt: new Date() })
      .where(and(eq(aiStudioBatches.id, batchId), eq(aiStudioBatches.status, "running")))
      .returning({ id: aiStudioBatches.id });
    return Boolean(updated);
  });
  if (!won) return false;
  await sendPush(gate.studio.storeId, {
    title: "Products are ready to review",
    body: "Generation has finished. Open Studio to review the drafts.",
    url: `/${gate.slug}/studio/product-studio?batch=${batchId}`,
    storeId: gate.studio.storeId,
  }).catch(() => undefined);
  return true;
}

export async function continueBatch(gate: Gate, batchId: string) {
  await recoverExpiredGenerationJobs().catch((error) => console.error("recover-generations", error instanceof Error ? error.name : "error"));
  const state = await batchState(gate, batchId);
  if (!state) return null;
  if (ACTIVE_BATCHES.has(batchId)) return state;
  if (state.items.some((item) => item.status === "processing")) return state;
  const pending = state.items.find((item) => item.status === "waiting" || item.status === "pending");
  if (!pending) {
    if (state.items.length > 0 && state.items.every((item) => item.status === "completed" || item.status === "failed")) {
      await markReady(gate, batchId);
    }
    return batchState(gate, batchId);
  }
  const started = await startCommerceGeneration(gate, pending.sessionId, `commerce:${pending.sessionId}:initial`);
  if (started.run) await processGeneration(started.job.id, "commerce");
  return batchState(gate, batchId);
}

async function runItem(gate: Gate, sessionId: string) {
  try {
    const started = await startCommerceGeneration(gate, sessionId, `commerce:${sessionId}:initial`);
    if (started.run) await processGeneration(started.job.id, "commerce");
  } catch (error) {
    // Failure isolation: one item never stops the other workers.
    console.error("batch-item", error instanceof Error ? error.name : "error");
  }
}

export async function drainBatch(gate: Gate, batchId: string) {
  if (ACTIVE_BATCHES.has(batchId)) return batchState(gate, batchId);
  ACTIVE_BATCHES.add(batchId);
  try {
    await recoverExpiredGenerationJobs().catch((error) => console.error("recover-generations", error instanceof Error ? error.name : "error"));
    const state = await batchState(gate, batchId);
    if (!state) return null;
    if (state.status === "ready") return state;
    const queue = state.items.filter((item) => item.status === "waiting" || item.status === "pending").map((item) => item.sessionId);
    let next = 0;
    const workers = Array.from({ length: Math.min(BATCH_CONCURRENCY, queue.length) }, async () => {
      // Each worker takes the next waiting session as soon as it finishes: no fixed chunks.
      while (next < queue.length) {
        const sessionId = queue[next++];
        await runItem(gate, sessionId);
      }
    });
    await Promise.all(workers);
    await markReady(gate, batchId);
    return batchState(gate, batchId);
  } finally {
    ACTIVE_BATCHES.delete(batchId);
  }
}

export async function activeBatch(gate: Gate) {
  const [batch] = await db
    .select()
    .from(aiStudioBatches)
    .where(and(eq(aiStudioBatches.storeId, gate.studio.storeId), inArray(aiStudioBatches.status, ["pending", "running"])))
    .orderBy(desc(aiStudioBatches.createdAt))
    .limit(1);
  if (!batch) return null;
  return batchState(gate, batch.id);
}