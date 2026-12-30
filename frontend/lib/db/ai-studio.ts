import { and, desc, eq, inArray, isNull, or, sql } from "drizzle-orm";
import { encryptSecret, randomToken, sha256Hex } from "@/lib/ai-studio/crypto";
import { googleLinkDecision, type GoogleIdentity } from "@/lib/ai-studio/google-claims";
import type { StaffRole } from "@/lib/ai-studio/roles";
import { db } from "@/lib/db";
import {
  adminAuditLogs,
  aiGenerationJobs,
  aiGenerationResults,
  aiProviderCredentials,
  aiProviders,
  aiStudioLimits,
  aiSystemPrompts,
  staffPasswordResets,
  staffSessions,
  staffUsers,
  stores,
} from "@/lib/db/schema";
import { PLAN_LIMIT_PRESETS, planLimitId, type LimitNumbers } from "@/lib/plan-limits";
import { hashPassword } from "@/lib/passwords";

const PERSIST_MS = 400 * 24 * 60 * 60 * 1000;
const RESET_MS = 60 * 60 * 1000;

export async function countStaff() {
  const rows = await db.select({ id: staffUsers.id }).from(staffUsers).limit(1);
  return rows.length;
}

export async function createFirstOwner(input: { email: string; fullName: string; password: string }) {
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(input.password);
  return db.transaction(async (tx) => {
    await tx.execute(sql`lock table staff_users in exclusive mode`);
    const existing = await tx.select({ id: staffUsers.id }).from(staffUsers).limit(1);
    if (existing.length > 0) return null;
    await tx.insert(staffUsers).values({
      id,
      email: input.email,
      fullName: input.fullName,
      passwordHash,
      emailVerifiedAt: new Date(),
      role: "owner",
    });
    await tx.insert(adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: id,
      action: "staff.bootstrap",
      entityType: "staff_user",
      entityId: id,
    });
    return id;
  });
}

export async function findStaffRowsByEmail(email: string) {
  return db.select().from(staffUsers).where(sql`lower(${staffUsers.email}) = ${email}`);
}

export async function findStaffByEmail(email: string) {
  const rows = await findStaffRowsByEmail(email);
  return rows[0] ?? null;
}

export async function openStaffSession(input: { userId: string; userAgent: string; ip: string; remember?: boolean }) {
  const token = randomToken();
  const expiresAt = new Date(Date.now() + PERSIST_MS);
  await db.insert(staffSessions).values({
    id: crypto.randomUUID(),
    userId: input.userId,
    tokenHash: sha256Hex(token),
    expiresAt,
    userAgent: input.userAgent.slice(0, 200),
    ip: input.ip.slice(0, 80),
  });
  return { token, expiresAt };
}

export async function staffByTokenHash(tokenHash: string) {
  const [row] = await db
    .select({
      sessionId: staffSessions.id,
      expiresAt: staffSessions.expiresAt,
      revokedAt: staffSessions.revokedAt,
      userId: staffUsers.id,
      email: staffUsers.email,
      fullName: staffUsers.fullName,
      role: staffUsers.role,
      storeId: staffUsers.storeId,
      disabledAt: staffUsers.disabledAt,
      emailVerifiedAt: staffUsers.emailVerifiedAt,
    })
    .from(staffSessions)
    .innerJoin(staffUsers, eq(staffSessions.userId, staffUsers.id))
    .where(eq(staffSessions.tokenHash, tokenHash))
    .limit(1);
  if (!row || row.revokedAt || row.disabledAt || !row.emailVerifiedAt) return null;
  if (row.expiresAt.getTime() <= Date.now()) return null;
  if (row.expiresAt.getTime() - Date.now() < PERSIST_MS / 2) {
    await db.update(staffSessions).set({ expiresAt: new Date(Date.now() + PERSIST_MS) }).where(eq(staffSessions.id, row.sessionId));
  }
  return {
    sessionId: row.sessionId,
    userId: row.userId,
    email: row.email,
    fullName: row.fullName,
    role: row.role as StaffRole,
    storeId: row.storeId,
  };
}

export async function revokeTokenHash(tokenHash: string) {
  await db
    .update(staffSessions)
    .set({ revokedAt: new Date() })
    .where(and(eq(staffSessions.tokenHash, tokenHash), isNull(staffSessions.revokedAt)));
}

export async function listStaff() {
  const rows = await db
    .select({
      id: staffUsers.id,
      email: staffUsers.email,
      fullName: staffUsers.fullName,
      role: staffUsers.role,
      storeId: staffUsers.storeId,
      emailVerifiedAt: staffUsers.emailVerifiedAt,
      disabledAt: staffUsers.disabledAt,
      googleSub: staffUsers.googleSub,
    })
    .from(staffUsers)
    .orderBy(desc(staffUsers.createdAt));
  return rows.map((row) => ({
    id: row.id,
    email: row.email,
    fullName: row.fullName,
    role: row.role,
    storeId: row.storeId,
    emailVerified: Boolean(row.emailVerifiedAt),
    disabled: Boolean(row.disabledAt),
    googleLinked: Boolean(row.googleSub),
  }));
}

export async function inviteStaff(input: {
  actorId: string;
  fullName: string;
  email: string;
  role: StaffRole;
  storeId: string | null;
}) {
  const id = crypto.randomUUID();
  const passwordHash = await hashPassword(randomToken());
  const token = randomToken();
  await db.transaction(async (tx) => {
    await tx.insert(staffUsers).values({
      id,
      email: input.email,
      fullName: input.fullName,
      passwordHash,
      role: input.role,
      storeId: input.storeId,
    });
    await tx.insert(staffPasswordResets).values({
      id: crypto.randomUUID(),
      userId: id,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(Date.now() + RESET_MS),
    });
    await tx.insert(adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: input.actorId,
      storeId: input.storeId,
      action: "staff.invite",
      entityType: "staff_user",
      entityId: id,
      metadata: { role: input.role },
    });
  });
  return { id, token };
}

export async function setStaffDisabled(input: { actorId: string; userId: string; disabled: boolean }) {
  const [user] = await db.select().from(staffUsers).where(eq(staffUsers.id, input.userId)).limit(1);
  if (!user) return { error: "Account was not found" as const };
  if (input.disabled && user.role === "owner") {
    const owners = await db
      .select({ id: staffUsers.id })
      .from(staffUsers)
      .where(and(eq(staffUsers.role, "owner"), isNull(staffUsers.disabledAt)));
    const activeOthers = owners.filter((owner) => owner.id !== user.id);
    if (activeOthers.length === 0) return { error: "Keep at least one active owner" as const };
  }
  await db.transaction(async (tx) => {
    await tx
      .update(staffUsers)
      .set({ disabledAt: input.disabled ? new Date() : null })
      .where(eq(staffUsers.id, user.id));
    if (input.disabled) {
      await tx
        .update(staffSessions)
        .set({ revokedAt: new Date() })
        .where(and(eq(staffSessions.userId, user.id), isNull(staffSessions.revokedAt)));
    }
    await tx.insert(adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: input.actorId,
      action: input.disabled ? "staff.disable" : "staff.enable",
      entityType: "staff_user",
      entityId: user.id,
    });
  });
  return { ok: true as const };
}

export async function createPasswordReset(email: string) {
  const rows = await findStaffRowsByEmail(email.trim().toLowerCase());
  const active = rows.filter((row) => !row.disabledAt);
  const user = active.find((row) => row.storeId || row.pendingShopName) ?? active[0] ?? null;
  if (!user) return null;
  const token = randomToken();
  const userIds = active.map((row) => row.id);
  await db.transaction(async (tx) => {
    await tx
      .update(staffPasswordResets)
      .set({ usedAt: new Date() })
      .where(and(inArray(staffPasswordResets.userId, userIds), isNull(staffPasswordResets.usedAt)));
    await tx.insert(staffPasswordResets).values({
      id: crypto.randomUUID(),
      userId: user.id,
      tokenHash: sha256Hex(token),
      expiresAt: new Date(Date.now() + RESET_MS),
    });
  });
  return { email: user.email, fullName: user.fullName, token };
}

export async function consumePasswordReset(token: string, password: string) {
  const tokenHash = sha256Hex(token);
  const [row] = await db.select().from(staffPasswordResets).where(eq(staffPasswordResets.tokenHash, tokenHash)).limit(1);
  if (!row || row.usedAt || row.expiresAt.getTime() <= Date.now()) return false;
  const [owner] = await db.select({ id: staffUsers.id, email: staffUsers.email, disabledAt: staffUsers.disabledAt }).from(staffUsers).where(eq(staffUsers.id, row.userId)).limit(1);
  if (!owner || owner.disabledAt) return false;
  const siblings = await findStaffRowsByEmail(owner.email.toLowerCase());
  const userIds = siblings.filter((item) => !item.disabledAt).map((item) => item.id);
  if (userIds.length === 0) return false;
  const passwordHash = await hashPassword(password);
  await db.transaction(async (tx) => {
    await tx
      .update(staffUsers)
      .set({ passwordHash, emailVerifiedAt: new Date() })
      .where(inArray(staffUsers.id, userIds));
    await tx.update(staffPasswordResets).set({ usedAt: new Date() }).where(eq(staffPasswordResets.id, row.id));
    await tx
      .update(staffSessions)
      .set({ revokedAt: new Date() })
      .where(and(inArray(staffSessions.userId, userIds), isNull(staffSessions.revokedAt)));
  });
  return true;
}

export async function linkGoogleAccount(identity: GoogleIdentity, scope: { shop: boolean; storeId?: string | null } = { shop: false }) {
  const found = await db
    .select({
      id: staffUsers.id,
      email: staffUsers.email,
      googleSub: staffUsers.googleSub,
      disabledAt: staffUsers.disabledAt,
      role: staffUsers.role,
      storeId: staffUsers.storeId,
      fullName: staffUsers.fullName,
      emailVerifiedAt: staffUsers.emailVerifiedAt,
    })
    .from(staffUsers)
    .where(or(eq(staffUsers.googleSub, identity.sub), sql`lower(${staffUsers.email}) = ${identity.email}`));
  let rows = scope.shop ? found.filter((row) => row.storeId) : found.filter((row) => !row.storeId);
  if (scope.shop && scope.storeId) {
    const scoped = rows.filter((row) => row.storeId === scope.storeId);
    if (scoped.length > 0) rows = scoped;
  }
  if (scope.shop && !rows.some((row) => row.googleSub === identity.sub)) {
    const byEmail = rows.filter((row) => row.email.toLowerCase() === identity.email && !row.disabledAt);
    if (byEmail.length > 1) return { decision: "choose" as const, user: null, choices: byEmail.map((row) => ({ userId: row.id, storeId: row.storeId!, name: row.fullName, email: row.email })) };
  }
  const decision = googleLinkDecision(rows, identity);
  if (decision === "unknown" || decision === "disabled" || decision === "conflict") return { decision, user: null, choices: [] as { userId: string; storeId: string; name: string; email: string }[] };
  const user =
    decision === "match-sub" ? rows.find((row) => row.googleSub === identity.sub) : rows.find((row) => row.email.toLowerCase() === identity.email);
  if (!user) return { decision: "unknown" as const, user: null, choices: [] as { userId: string; storeId: string; name: string; email: string }[] };
  if (decision === "link-email" || !user.emailVerifiedAt) {
    await db
      .update(staffUsers)
      .set({
        googleSub: identity.sub,
        emailVerifiedAt: user.emailVerifiedAt ?? new Date(),
      })
      .where(eq(staffUsers.id, user.id));
  }
  return {
    decision,
    user: { id: user.id, role: user.role as StaffRole, storeId: user.storeId, email: user.email, fullName: user.fullName },
    choices: [] as { userId: string; storeId: string; name: string; email: string }[],
  };
}

export async function listProviders() {
  const rows = await db
    .select({
      id: aiProviders.id,
      kind: aiProviders.kind,
      label: aiProviders.label,
      endpoint: aiProviders.endpoint,
      model: aiProviders.model,
      enabled: aiProviders.enabled,
      isDefault: aiProviders.isDefault,
      isFallback: aiProviders.isFallback,
      credentialId: aiProviderCredentials.providerId,
    })
    .from(aiProviders)
    .leftJoin(aiProviderCredentials, eq(aiProviderCredentials.providerId, aiProviders.id))
    .where(isNull(aiProviders.storeId))
    .orderBy(desc(aiProviders.createdAt));
  return rows.map((row) => ({
    id: row.id,
    kind: row.kind,
    label: row.label,
    endpoint: row.endpoint,
    model: row.model,
    enabled: row.enabled,
    isDefault: row.isDefault,
    isFallback: row.isFallback,
    hasKey: Boolean(row.credentialId),
  }));
}

export async function providerSecret(providerId: string) {
  const [row] = await db
    .select({
      id: aiProviders.id,
      kind: aiProviders.kind,
      model: aiProviders.model,
      endpoint: aiProviders.endpoint,
      ciphertext: aiProviderCredentials.ciphertext,
      iv: aiProviderCredentials.iv,
      authTag: aiProviderCredentials.authTag,
    })
    .from(aiProviders)
    .innerJoin(aiProviderCredentials, eq(aiProviderCredentials.providerId, aiProviders.id))
    .where(and(eq(aiProviders.id, providerId), isNull(aiProviders.storeId)))
    .limit(1);
  return row ?? null;
}

export async function saveProvider(input: {
  actorId: string;
  id?: string;
  kind: string;
  label: string;
  endpoint: string;
  model: string;
  apiKey?: string;
  enabled: boolean;
  isDefault: boolean;
  isFallback: boolean;
}) {
  const id = input.id ?? crypto.randomUUID();
  const encrypted = input.apiKey ? encryptSecret(input.apiKey) : null;
  await db.transaction(async (tx) => {
    if (input.isDefault) {
      await tx.update(aiProviders).set({ isDefault: false, updatedAt: new Date() }).where(isNull(aiProviders.storeId));
    }
    if (input.isFallback) {
      await tx.update(aiProviders).set({ isFallback: false, updatedAt: new Date() }).where(isNull(aiProviders.storeId));
    }
    const values = {
      kind: input.kind,
      label: input.label,
      endpoint: input.endpoint,
      model: input.model,
      enabled: input.enabled,
      isDefault: input.isDefault,
      isFallback: input.isFallback,
      updatedAt: new Date(),
    };
    const [existing] = await tx.select({ id: aiProviders.id }).from(aiProviders).where(eq(aiProviders.id, id)).limit(1);
    if (existing) await tx.update(aiProviders).set(values).where(eq(aiProviders.id, id));
    else await tx.insert(aiProviders).values({ id, storeId: null, ...values });
    if (encrypted) {
      await tx
        .insert(aiProviderCredentials)
        .values({ providerId: id, ...encrypted })
        .onConflictDoUpdate({
          target: aiProviderCredentials.providerId,
          set: { ...encrypted, updatedAt: new Date() },
        });
    }
    await tx.insert(adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId: input.actorId,
      action: existing ? "provider.update" : "provider.create",
      entityType: "ai_provider",
      entityId: id,
      metadata: { kind: input.kind, model: input.model, enabled: input.enabled },
    });
  });
  return id;
}

export async function removeProvider(actorId: string, id: string) {
  const [existing] = await db.select({ id: aiProviders.id }).from(aiProviders).where(eq(aiProviders.id, id)).limit(1);
  if (!existing) return false;
  await db.transaction(async (tx) => {
    await tx.delete(aiProviders).where(eq(aiProviders.id, id));
    await tx.insert(adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId,
      action: "provider.delete",
      entityType: "ai_provider",
      entityId: id,
    });
  });
  return true;
}

export async function activePrompt(storeId?: string | null) {
  if (storeId) {
    const [storeRow] = await db
      .select({ id: aiSystemPrompts.id, body: aiSystemPrompts.body, updatedAt: aiSystemPrompts.updatedAt })
      .from(aiSystemPrompts)
      .where(and(eq(aiSystemPrompts.storeId, storeId), eq(aiSystemPrompts.active, true)))
      .limit(1);
    if (storeRow) return storeRow;
  }
  const [row] = await db
    .select({ id: aiSystemPrompts.id, body: aiSystemPrompts.body, updatedAt: aiSystemPrompts.updatedAt })
    .from(aiSystemPrompts)
    .where(and(isNull(aiSystemPrompts.storeId), eq(aiSystemPrompts.active, true)))
    .limit(1);
  return row ?? null;
}

export async function savePrompt(actorId: string, body: string, storeId?: string | null) {
  const id = crypto.randomUUID();
  const scope = storeId ? eq(aiSystemPrompts.storeId, storeId) : isNull(aiSystemPrompts.storeId);
  await db.transaction(async (tx) => {
    await tx
      .update(aiSystemPrompts)
      .set({ active: false, updatedAt: new Date() })
      .where(and(scope, eq(aiSystemPrompts.active, true)));
    await tx.insert(aiSystemPrompts).values({ id, storeId: storeId || null, body, active: true, updatedBy: actorId });
    await tx.insert(adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId,
      action: "prompt.update",
      entityType: "ai_system_prompt",
      entityId: id,
    });
  });
  return id;
}

export async function ensurePlanPresets() {
  for (const plan of ["link", "growth", "custom"] as const) {
    await db
      .insert(aiStudioLimits)
      .values({ id: planLimitId(plan), storeId: null, ...PLAN_LIMIT_PRESETS[plan] })
      .onConflictDoNothing();
  }
}

export async function planLimitPresets() {
  await ensurePlanPresets();
  const rows = await db.select().from(aiStudioLimits).where(or(eq(aiStudioLimits.id, "plan:link"), eq(aiStudioLimits.id, "plan:growth"), eq(aiStudioLimits.id, "plan:custom")));
  const presets = {} as Record<"link" | "growth" | "custom", LimitNumbers>;
  for (const plan of ["link", "growth", "custom"] as const) {
    const row = rows.find((item) => item.id === planLimitId(plan));
    presets[plan] = row
      ? {
          maxColours: row.maxColours,
          maxPhotosPerColour: row.maxPhotosPerColour,
          maxPhotosPerProduct: row.maxPhotosPerProduct,
          maxImageBytes: row.maxImageBytes,
          maxConcurrentUploads: row.maxConcurrentUploads,
          maxMonthlyUploadBytes: row.maxMonthlyUploadBytes,
          maxStorageBytes: row.maxStorageBytes,
          maxGenerationsPerHour: row.maxGenerationsPerHour,
          maxRegenerationsPerHour: row.maxRegenerationsPerHour,
        }
      : PLAN_LIMIT_PRESETS[plan];
  }
  return presets;
}

export async function studioLimits(storeId?: string | null) {
  await ensurePlanPresets();
  if (storeId) {
    const [shop] = await db.select().from(aiStudioLimits).where(eq(aiStudioLimits.storeId, storeId)).limit(1);
    if (shop) return shop;
    const [store] = await db.select({ plan: stores.plan }).from(stores).where(eq(stores.id, storeId)).limit(1);
    const [preset] = await db.select().from(aiStudioLimits).where(eq(aiStudioLimits.id, planLimitId(store?.plan ?? "link"))).limit(1);
    if (preset) return preset;
  }
  const [row] = await db.select().from(aiStudioLimits).where(eq(aiStudioLimits.id, "platform")).limit(1);
  return row ?? null;
}

export async function resetStoreLimits(storeId: string) {
  await db.delete(aiStudioLimits).where(eq(aiStudioLimits.storeId, storeId));
}

export async function saveLimits(
  actorId: string,
  input: {
    maxColours: number;
    maxPhotosPerColour: number;
    maxPhotosPerProduct: number;
    maxImageBytes: number;
    maxConcurrentUploads: number;
    maxMonthlyUploadBytes: number;
    maxStorageBytes: number;
    maxGenerationsPerHour: number;
    maxRegenerationsPerHour: number;
  },
  storeId?: string | null,
  plan?: "link" | "growth" | "custom" | null,
) {
  const id = plan ? planLimitId(plan) : storeId || "platform";
  const owner = plan ? null : storeId || null;
  await db.transaction(async (tx) => {
    await tx
      .insert(aiStudioLimits)
      .values({ id, storeId: owner, ...input })
      .onConflictDoUpdate({ target: aiStudioLimits.id, set: { ...input, storeId: owner, updatedAt: new Date() } });
    await tx.insert(adminAuditLogs).values({
      id: crypto.randomUUID(),
      actorId,
      action: "limits.update",
      entityType: "ai_studio_limits",
      entityId: id,
    });
  });
}

export async function listGenerations(storeId: string | null, sessionId?: string | null) {
  const columns = {
    id: aiGenerationJobs.id,
    sessionId: aiGenerationJobs.sessionId,
    storeId: aiGenerationJobs.storeId,
    status: aiGenerationJobs.status,
    model: aiGenerationJobs.model,
    fallbackUsed: aiGenerationJobs.fallbackUsed,
    errorCategory: aiGenerationJobs.errorCategory,
    errorMessage: aiGenerationJobs.errorMessage,
    durationMs: aiGenerationJobs.durationMs,
    createdAt: aiGenerationJobs.createdAt,
    output: aiGenerationResults.output,
  };
  const filters = [
    storeId ? eq(aiGenerationJobs.storeId, storeId) : undefined,
    sessionId ? eq(aiGenerationJobs.sessionId, sessionId) : undefined,
  ].filter((filter) => filter !== undefined);
  const query = db
    .select(columns)
    .from(aiGenerationJobs)
    .leftJoin(aiGenerationResults, eq(aiGenerationResults.jobId, aiGenerationJobs.id));
  const filtered = filters.length > 0 ? query.where(and(...filters)) : query;
  const rows = await filtered.orderBy(desc(aiGenerationJobs.createdAt)).limit(50);
  return rows.map((row) => {
    const output = row.output && typeof row.output === "object" ? row.output as { name?: unknown } : null;
    return {
      id: row.id,
      sessionId: row.sessionId,
      storeId: row.storeId,
      status: row.status,
      model: row.model,
      fallbackUsed: row.fallbackUsed,
      errorCategory: row.errorCategory,
      errorMessage: row.errorMessage,
      durationMs: row.durationMs,
      createdAt: row.createdAt,
      productName: typeof output?.name === "string" ? output.name : "",
    };
  });
}
