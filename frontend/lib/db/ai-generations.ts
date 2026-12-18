import { and, asc, desc, eq, gt, inArray, isNull, lt, or } from "drizzle-orm";
import { GENERATION_JOB_LEASE_MS } from "@/lib/ai-studio/concurrency";
import type { GeneratedProductCopy } from "@/lib/ai-studio/generation";
import type { CommerceDraft } from "@/lib/commerce/draft";
import { db } from "@/lib/db";
import { aiGenerationJobs, aiGenerationResults, aiProductLinks, aiUploadSessions, categories, departments } from "@/lib/db/schema";

const HOUR_MS = 60 * 60 * 1000;

type LeasedJob = {
  lastHeartbeatAt: Date | null;
  processingStartedAt: Date | null;
  startedAt: Date | null;
  createdAt: Date;
};

/** Age of the most recent liveness signal for a job. */
export function generationLeaseAge(job: LeasedJob, now = Date.now()) {
  const reference = job.lastHeartbeatAt ?? job.processingStartedAt ?? job.startedAt ?? job.createdAt;
  return now - reference.getTime();
}

export function activeGenerationStale(job: LeasedJob, leaseMs = GENERATION_JOB_LEASE_MS) {
  return generationLeaseAge(job) >= leaseMs;
}

export async function storeCatalogue(storeId: string) {
  const [departmentRows, categoryRows] = await Promise.all([
    db.select().from(departments).where(eq(departments.storeId, storeId)).orderBy(asc(departments.sort)),
    db.select().from(categories).where(eq(categories.storeId, storeId)).orderBy(asc(categories.sort)),
  ]);
  return departmentRows.map((department) => ({
    slug: department.slug,
    name: department.name,
    sourceKind: department.sourceKind,
    categories: categoryRows.filter((category) => category.department === department.slug).map((category) => category.name),
  }));
}

export async function storeDepartmentNames(storeId: string) {
  const rows = await db
    .select({ name: departments.name })
    .from(departments)
    .where(eq(departments.storeId, storeId));
  return rows.map((row) => row.name);
}

export async function generationQuota(storeId: string, sessionId: string) {
  const since = new Date(Date.now() - HOUR_MS);
  const recent = await db
    .select({
      id: aiGenerationJobs.id,
      sessionId: aiGenerationJobs.sessionId,
      status: aiGenerationJobs.status,
      createdAt: aiGenerationJobs.createdAt,
    })
    .from(aiGenerationJobs)
    .where(and(eq(aiGenerationJobs.storeId, storeId), gt(aiGenerationJobs.createdAt, since)));
  const sessionIds = [...new Set(recent.map((job) => job.sessionId).concat(sessionId))];
  const history =
    sessionIds.length === 0
      ? []
      : await db
          .select({
            id: aiGenerationJobs.id,
            sessionId: aiGenerationJobs.sessionId,
            status: aiGenerationJobs.status,
            createdAt: aiGenerationJobs.createdAt,
          })
          .from(aiGenerationJobs)
          .where(inArray(aiGenerationJobs.sessionId, sessionIds));
  let generations = 0;
  let regenerations = 0;
  for (const job of recent) {
    const priorCompleted = history.some(
      (earlier) => earlier.sessionId === job.sessionId && earlier.status === "completed" && earlier.createdAt < job.createdAt,
    );
    if (priorCompleted) regenerations += 1;
    else generations += 1;
  }
  const regeneration = history.some((job) => job.sessionId === sessionId && job.status === "completed");
  return { generations, regenerations, regeneration };
}

export async function activeGeneration(sessionId: string) {
  const [job] = await db
    .select()
    .from(aiGenerationJobs)
    .where(and(eq(aiGenerationJobs.sessionId, sessionId), inArray(aiGenerationJobs.status, ["pending", "processing"])))
    .orderBy(desc(aiGenerationJobs.createdAt))
    .limit(1);
  return job ?? null;
}

export async function generationByKey(idempotencyKey: string) {
  const [job] = await db.select().from(aiGenerationJobs).where(eq(aiGenerationJobs.idempotencyKey, idempotencyKey)).limit(1);
  return job ?? null;
}

export async function createGenerationJob(input: {
  sessionId: string;
  storeId: string;
  staffUserId: string;
  baselineImageId: string;
  promptId: string | null;
  requestedProviderId: string;
  model: string;
  additionalPrompt: string;
  idempotencyKey: string;
}) {
  const inserted = await db
    .insert(aiGenerationJobs)
    .values({
      id: crypto.randomUUID(),
      sessionId: input.sessionId,
      storeId: input.storeId,
      staffUserId: input.staffUserId,
      baselineImageId: input.baselineImageId,
      promptId: input.promptId,
      requestedProviderId: input.requestedProviderId,
      model: input.model,
      additionalPrompt: input.additionalPrompt,
      status: "pending",
      idempotencyKey: input.idempotencyKey,
    })
    .onConflictDoNothing({ target: aiGenerationJobs.idempotencyKey })
    .returning();
  if (inserted[0]) return { job: inserted[0], created: true };
  const existing = await generationByKey(input.idempotencyKey);
  if (!existing) throw new Error("generation job was not stored");
  return { job: existing, created: false };
}

/** Atomic claim: exactly one worker can move a pending job to processing. */
export async function claimGenerationJob(id: string) {
  const now = new Date();
  const leaseToken = crypto.randomUUID();
  const [job] = await db
    .update(aiGenerationJobs)
    .set({ status: "processing", startedAt: now, processingStartedAt: now, lastHeartbeatAt: now, leaseToken })
    .where(and(eq(aiGenerationJobs.id, id), eq(aiGenerationJobs.status, "pending")))
    .returning();
  return job ?? null;
}

/** Refresh a worker's lease during long-running work. */
export async function touchGenerationJob(id: string, leaseToken: string | null) {
  if (!leaseToken) return false;
  const [updated] = await db
    .update(aiGenerationJobs)
    .set({ lastHeartbeatAt: new Date() })
    .where(and(eq(aiGenerationJobs.id, id), eq(aiGenerationJobs.status, "processing"), eq(aiGenerationJobs.leaseToken, leaseToken)))
    .returning({ id: aiGenerationJobs.id });
  return Boolean(updated);
}

export async function completeGenerationJob(input: { 
  id: string;
  providerId: string;
  model: string;
  fallbackUsed: boolean;
  attempt: number;
  output: GeneratedProductCopy & { colours?: { name: string; hex: string }[]; commerce?: CommerceDraft };
  inputTokens?: number;
  outputTokens?: number;
  cachedContentTokenCount?: number;
  startedAt: Date | null;
  leaseToken?: string | null; }): Promise<boolean> {
  const finishedAt = new Date();
  return db.transaction(async (tx) => {
    const conditions = [eq(aiGenerationJobs.id, input.id), eq(aiGenerationJobs.status, "processing")];
    if (input.leaseToken) conditions.push(eq(aiGenerationJobs.leaseToken, input.leaseToken));
    const [updated] = await tx
      .update(aiGenerationJobs)
      .set({ 
        status: "completed",
        providerId: input.providerId,
        model: input.model,
        fallbackUsed: input.fallbackUsed,
        attempt: input.attempt,
        finishedAt,
        durationMs: input.startedAt ? finishedAt.getTime() - input.startedAt.getTime() : null,
        inputTokens: input.inputTokens,
        outputTokens: input.outputTokens,
        cachedContentTokenCount: input.cachedContentTokenCount ?? null,
        errorCategory: "",
        errorMessage: "", })
      .where(and(...conditions))
      .returning({ id: aiGenerationJobs.id });
    if (!updated) return false;
    await tx
      .insert(aiGenerationResults)
      .values({ jobId: input.id, output: input.output })
      .onConflictDoUpdate({ target: aiGenerationResults.jobId, set: { output: input.output, updatedAt: new Date() } });
    const [job] = await tx.select({ sessionId: aiGenerationJobs.sessionId }).from(aiGenerationJobs).where(eq(aiGenerationJobs.id, input.id)).limit(1);
    if (job) await tx.update(aiUploadSessions).set({ status: "generated" }).where(eq(aiUploadSessions.id, job.sessionId));
    return true;
  });
}


export async function failGenerationJob(
  id: string,
  category: string,
  message: string,
  startedAt: Date | null,
  options?: { leaseToken?: string | null; expectedStatuses?: string[]; expiredBefore?: Date },
) {
  const finishedAt = new Date();
  const conditions = [
    eq(aiGenerationJobs.id, id),
    inArray(aiGenerationJobs.status, options?.expectedStatuses ?? ["pending", "processing"]),
  ];
  if (options?.leaseToken) conditions.push(eq(aiGenerationJobs.leaseToken, options.leaseToken));
  const expiredCondition = options?.expiredBefore
    ? or(isNull(aiGenerationJobs.lastHeartbeatAt), lt(aiGenerationJobs.lastHeartbeatAt, options.expiredBefore))
    : undefined;
  if (expiredCondition) conditions.push(expiredCondition);
  const updated = await db
    .update(aiGenerationJobs)
    .set({
      status: "failed",
      errorCategory: category,
      errorMessage: message,
      finishedAt,
      durationMs: startedAt ? finishedAt.getTime() - startedAt.getTime() : null,
    })
    .where(and(...conditions))
    .returning({ id: aiGenerationJobs.id });
  return updated.length > 0;
}

/**
 * Fail processing jobs whose lease has expired. The conditional update checks
 * the lease token and heartbeat cutoff, so it cannot overwrite a completed job
 * or one that has just sent a fresh heartbeat.
 */
export async function recoverExpiredGenerationJobs(leaseMs = GENERATION_JOB_LEASE_MS) {
  const cutoff = new Date(Date.now() - leaseMs);
  const candidates = await db
    .select({ id: aiGenerationJobs.id, leaseToken: aiGenerationJobs.leaseToken })
    .from(aiGenerationJobs)
    .where(
      and(
        eq(aiGenerationJobs.status, "processing"),
        or(
          lt(aiGenerationJobs.lastHeartbeatAt, cutoff),
          and(isNull(aiGenerationJobs.lastHeartbeatAt), lt(aiGenerationJobs.processingStartedAt, cutoff)),
          and(
            isNull(aiGenerationJobs.lastHeartbeatAt),
            isNull(aiGenerationJobs.processingStartedAt),
            lt(aiGenerationJobs.startedAt, cutoff),
          ),
        ),
      ),
    );
  const recovered: string[] = [];
  for (const job of candidates) {
    const changed = await failGenerationJob(
      job.id,
      "timeout",
      "Generation lease expired before completion.",
      null,
      { leaseToken: job.leaseToken, expectedStatuses: ["processing"], expiredBefore: cutoff },
    );
    if (changed) recovered.push(job.id);
  }
  return recovered;
}

export async function readGenerationJob(id: string) {
  const [job] = await db.select().from(aiGenerationJobs).where(eq(aiGenerationJobs.id, id)).limit(1);
  return job ?? null;
}

export async function readGeneration(id: string) {
  const job = await readGenerationJob(id);
  if (!job) return null;
  const [result] = await db.select().from(aiGenerationResults).where(eq(aiGenerationResults.jobId, id)).limit(1);
  return {
    id: job.id,
    sessionId: job.sessionId,
    storeId: job.storeId,
    status: job.status,
    model: job.model,
    fallbackUsed: job.fallbackUsed,
    errorCategory: job.errorCategory,
    errorMessage: job.errorMessage,
    createdAt: job.createdAt.toISOString(),
    output: result ? (result.editedOutput ?? result.output) : null,
  };
}

export async function productForGeneration(jobId: string) {
  const [link] = await db.select().from(aiProductLinks).where(eq(aiProductLinks.jobId, jobId)).limit(1);
  return link ?? null;
}

export async function linkGenerationProduct(jobId: string, productId: string, savedBy: string) {
  const inserted = await db
    .insert(aiProductLinks)
    .values({ jobId, productId, savedBy })
    .onConflictDoNothing()
    .returning();
  return inserted[0] ?? null;
}

export async function markSessionSaved(sessionId: string) {
  await db.update(aiUploadSessions).set({ status: "saved" }).where(eq(aiUploadSessions.id, sessionId));
}

export async function saveGenerationEdits(id: string, output: GeneratedProductCopy | Record<string, unknown>) {
  const [result] = await db
    .update(aiGenerationResults)
    .set({ editedOutput: output, updatedAt: new Date() })
    .where(eq(aiGenerationResults.jobId, id))
    .returning();
  return result ?? null;
}
