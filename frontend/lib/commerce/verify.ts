import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { sha256Hex } from "@/lib/ai-studio/crypto";
import { findStaffByEmail } from "@/lib/db/ai-studio";
import { db } from "@/lib/db";
import { staffEmailVerifications, staffUsers } from "@/lib/db/schema";

export const VERIFICATION_POLICY = {
  codeLength: 6,
  codeTtlMs: 10 * 60 * 1000,       // Code valid for 10 minutes
  resendCooldownMs: 60 * 1000,     // Minimum 1 minute between sends
  rateLimitWindowMs: 60 * 60 * 1000, // Rolling 1-hour window
  maxSendsPerWindow: 4,            // Max 4 codes per hour
  maxAttemptsPerCode: 5,           // Max 5 wrong guesses per code
} as const;

function generateCode(length = VERIFICATION_POLICY.codeLength) {
  const max = 10 ** length;
  const value = crypto.getRandomValues(new Uint32Array(1))[0] % max;
  return String(value).padStart(length, "0");
}

function hashCode(userId: string, rawCode: string) {
  const normalized = rawCode.replace(/\D/g, "");
  return sha256Hex(`${userId}:${normalized}`);
}

export async function issueVerificationCode(userId: string) {
  const now = Date.now();
  const windowStart = new Date(now - VERIFICATION_POLICY.rateLimitWindowMs);

  const recent = await db
    .select({
      id: staffEmailVerifications.id,
      createdAt: staffEmailVerifications.createdAt,
    })
    .from(staffEmailVerifications)
    .where(and(eq(staffEmailVerifications.userId, userId), gt(staffEmailVerifications.createdAt, windowStart)))
    .orderBy(desc(staffEmailVerifications.createdAt));

  const latest = recent[0];
  if (latest) {
    const elapsedMs = now - latest.createdAt.getTime();
    if (elapsedMs < VERIFICATION_POLICY.resendCooldownMs) {
      const retryAfterSeconds = Math.ceil((VERIFICATION_POLICY.resendCooldownMs - elapsedMs) / 1000);
      return {
        error: `Please wait ${retryAfterSeconds}s before requesting another code.` as const,
        retryAfterSeconds,
      };
    }
  }

  if (recent.length >= VERIFICATION_POLICY.maxSendsPerWindow) {
    return { error: "Too many codes requested. Try again in an hour." as const };
  }

  await db
    .update(staffEmailVerifications)
    .set({ usedAt: new Date(now) })
    .where(and(eq(staffEmailVerifications.userId, userId), isNull(staffEmailVerifications.usedAt)));

  const code = generateCode();
  await db.insert(staffEmailVerifications).values({
    id: crypto.randomUUID(),
    userId,
    tokenHash: hashCode(userId, code),
    expiresAt: new Date(now + VERIFICATION_POLICY.codeTtlMs),
    attempts: 0,
  });

  return {
    code,
    cooldownSeconds: VERIFICATION_POLICY.resendCooldownMs / 1000,
  };
}

export async function checkVerificationCode(email: string, code: string) {
  const user = await findStaffByEmail(email.trim().toLowerCase());
  if (!user) return { error: "That code does not match." as const };

  const [row] = await db
    .select()
    .from(staffEmailVerifications)
    .where(and(eq(staffEmailVerifications.userId, user.id), isNull(staffEmailVerifications.usedAt)))
    .orderBy(desc(staffEmailVerifications.createdAt))
    .limit(1);

  const now = Date.now();
  if (!row || row.expiresAt.getTime() <= now) {
    return { error: "That code has expired. Send a new one." as const };
  }

  if (row.attempts >= VERIFICATION_POLICY.maxAttemptsPerCode) {
    await db.update(staffEmailVerifications).set({ usedAt: new Date(now) }).where(eq(staffEmailVerifications.id, row.id));
    return { error: "Too many attempts. Send a new code." as const };
  }

  if (row.tokenHash !== hashCode(user.id, code)) {
    const attempts = row.attempts + 1;
    const locked = attempts >= VERIFICATION_POLICY.maxAttemptsPerCode;
    await db
      .update(staffEmailVerifications)
      .set({ attempts, usedAt: locked ? new Date(now) : null })
      .where(eq(staffEmailVerifications.id, row.id));

    return {
      error: locked
        ? ("Too many attempts. Send a new code." as const)
        : ("That code does not match." as const),
    };
  }

  // The code is valid, but it is only consumed once the shop has been opened.
  // This keeps the code usable if creating the shop fails part-way through.
  return { userId: user.id };
}

export async function consumeVerificationCode(userId: string, code: string) {
  const [row] = await db
    .select()
    .from(staffEmailVerifications)
    .where(and(eq(staffEmailVerifications.userId, userId), isNull(staffEmailVerifications.usedAt)))
    .orderBy(desc(staffEmailVerifications.createdAt))
    .limit(1);

  const now = Date.now();
  if (!row || row.expiresAt.getTime() <= now || row.tokenHash !== hashCode(userId, code)) {
    return { error: "That code is no longer valid. Send a new one." as const };
  }

  await db.update(staffEmailVerifications).set({ usedAt: new Date(now) }).where(eq(staffEmailVerifications.id, row.id));
  await db.update(staffUsers).set({ emailVerifiedAt: new Date(now) }).where(eq(staffUsers.id, userId));

  return { ok: true as const };
}