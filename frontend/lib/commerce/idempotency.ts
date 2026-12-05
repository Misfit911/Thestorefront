import { createHash } from "node:crypto";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { idempotencyRecords } from "@/lib/db/schema";

export function requestFingerprint(payload: unknown) {
  return createHash("sha256").update(JSON.stringify(payload ?? {})).digest("hex");
}

type Outcome<T> = { status: number; body: T };

export async function withIdempotency<T = Record<string, unknown>>(input: {
  key?: string | null;
  storeId: string;
  userId: string;
  operation: string;
  payload: unknown;
  run: () => Promise<{ status: number; body: T }>;
}): Promise<{ status: number; body: T | { error: string } }> {
  const key = input.key?.trim() ?? "";
  if (!key) return input.run();
  const fingerprint = requestFingerprint(input.payload);
  const now = new Date();
  await db.delete(idempotencyRecords).where(and(eq(idempotencyRecords.status, "completed"), lt(idempotencyRecords.expiresAt, now))).catch(() => undefined);
  const scope = and(
    eq(idempotencyRecords.storeId, input.storeId),
    eq(idempotencyRecords.userId, input.userId || ""),
    eq(idempotencyRecords.operation, input.operation),
    eq(idempotencyRecords.idempotencyKey, key),
  );
  const [existing] = await db.select().from(idempotencyRecords).where(scope).limit(1);
  if (existing && existing.fingerprint !== fingerprint) {
    return { status: 409, body: { error: "This idempotency key was already used for a different request." } };
  }
  if (existing?.status === "completed" && existing.response) return { status: 200, body: existing.response as T };
  if (existing?.status === "processing" && now.getTime() - existing.updatedAt.getTime() < 120_000) {
    return { status: 202, body: { error: "This request is already being processed." } };
  }
  if (existing) {
    await db.update(idempotencyRecords).set({ status: "processing", fingerprint, response: null, updatedAt: now }).where(eq(idempotencyRecords.id, existing.id));
  } else {
    try {
      await db.insert(idempotencyRecords).values({
        id: crypto.randomUUID(),
        idempotencyKey: key,
        storeId: input.storeId,
        userId: input.userId || "",
        operation: input.operation,
        fingerprint,
        status: "processing",
        expiresAt: new Date(now.getTime() + 24 * 60 * 60 * 1000),
      });
    } catch {
      return { status: 202, body: { error: "This request is already being processed." } };
    }
  }
  try {
    const result = await input.run();
    await db.update(idempotencyRecords).set({
      status: result.status >= 400 ? "failed" : "completed",
      response: result.body as never,
      updatedAt: new Date(),
      expiresAt: new Date(Date.now() + 24 * 60 * 60 * 1000),
    }).where(scope);
    return result;
  } catch (error) {
    await db.update(idempotencyRecords).set({ status: "failed", response: { error: "The operation failed" }, updatedAt: new Date() }).where(scope).catch(() => undefined);
    throw error;
  }
}
