import { and, desc, eq, gt, isNull } from "drizzle-orm";
import { sha256Hex } from "@/lib/ai-studio/crypto";
import { findStaffByEmail } from "@/lib/db/ai-studio";
import { db } from "@/lib/db";
import { staffEmailVerifications, staffUsers } from "@/lib/db/schema";

const TEN_MINUTES = 10 * 60 * 1000;
const HOUR = 60 * 60 * 1000;

function sixDigitCode() {
  const value = crypto.getRandomValues(new Uint32Array(1))[0] % 1000000;
  return String(value).padStart(6, "0");
}

export async function issueVerificationCode(userId: string) {
  const since = new Date(Date.now() - HOUR);
  const recent = await db
    .select({ id: staffEmailVerifications.id })
    .from(staffEmailVerifications)
    .where(and(eq(staffEmailVerifications.userId, userId), gt(staffEmailVerifications.createdAt, since)));
  if (recent.length >= 4) return { error: "Too many codes. Wait an hour and try again." as const };
  await db
    .update(staffEmailVerifications)
    .set({ usedAt: new Date() })
    .where(and(eq(staffEmailVerifications.userId, userId), isNull(staffEmailVerifications.usedAt)));
  const code = sixDigitCode();
  await db.insert(staffEmailVerifications).values({
    id: crypto.randomUUID(),
    userId,
    tokenHash: sha256Hex(`${userId}:${code}`),
    expiresAt: new Date(Date.now() + TEN_MINUTES),
    attempts: 0,
  });
  return { code };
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
  if (!row || row.expiresAt.getTime() <= Date.now()) return { error: "That code has expired. Send a new one." as const };
  if (row.attempts >= 5) {
    await db.update(staffEmailVerifications).set({ usedAt: new Date() }).where(eq(staffEmailVerifications.id, row.id));
    return { error: "Too many attempts. Send a new code." as const };
  }
  if (row.tokenHash !== sha256Hex(`${user.id}:${code.trim()}`)) {
    const attempts = row.attempts + 1;
    await db
      .update(staffEmailVerifications)
      .set({ attempts, usedAt: attempts >= 5 ? new Date() : null })
      .where(eq(staffEmailVerifications.id, row.id));
    return { error: attempts >= 5 ? "Too many attempts. Send a new code." as const : "That code does not match." as const };
  }
  await db.update(staffEmailVerifications).set({ usedAt: new Date() }).where(eq(staffEmailVerifications.id, row.id));
  await db.update(staffUsers).set({ emailVerifiedAt: new Date() }).where(eq(staffUsers.id, user.id));
  return { userId: user.id };
}
