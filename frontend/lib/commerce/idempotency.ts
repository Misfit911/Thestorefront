import { createHash } from "node:crypto";
import { and, eq, lt } from "drizzle-orm";
import { db } from "@/lib/db";
import { idempotencyRecords } from "@/lib/db/schema";
import { decideIdempotencyReplay } from "@/lib/commerce/idempotency-decision";

export function requestFingerprint(payload: unknown) {
  return createHash("sha256").update(JSON.stringify(payload ?? {})).digest("hex");
}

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
  const decision = decideIdempotencyReplay(existing ? { status: existing.status, fingerprint: existing.fingerprint, response: existing.response } : null, fingerprint);
  if (decision.action === "mismatch") {
    return { status: 409, body: { error: "This idempotency key was already used for a different request." } };
  }
  if (decision.action === "replay") return { status: 200, body: decision.body as T };
  if (decision.action === "processing") {
    return { status: 409, body: { error: "This request did not finish. Refresh and try again." } };
  }
  if (decision.action === "failed") {
    const body = decision.body && typeof decision.body === "object" ? decision.body as { error?: string } : { error: "The operation failed" };
    return { status: 409, body: { error: body.error || "The operation failed" } };
  }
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
    return { status: 409, body: { error: "This request is already being processed." } };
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
