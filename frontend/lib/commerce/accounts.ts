import { eq } from "drizzle-orm";
import { randomToken } from "@/lib/ai-studio/crypto";
import { findStaffByEmail, openStaffSession } from "@/lib/db/ai-studio";
import { createStore, StoreEditError } from "@/lib/db/mutations";
import { db } from "@/lib/db";
import { adminAuditLogs, staffUsers, stores } from "@/lib/db/schema";
import { hashPassword } from "@/lib/passwords";
import { isValidStoreSlug, slugifyName } from "@/lib/stores";

async function freeSlug(name: string) {
  const base = slugifyName(name) || "shop";
  const root = isValidStoreSlug(base) ? base : "shop";
  for (let attempt = 0; attempt < 20; attempt += 1) {
    const slug = attempt === 0 ? root : `${root.slice(0, 32)}-${attempt + 1}`;
    if (!isValidStoreSlug(slug)) continue;
    const [taken] = await db.select({ id: stores.id }).from(stores).where(eq(stores.slug, slug)).limit(1);
    if (!taken) return slug;
  }
  return `${root.slice(0, 24)}-${crypto.randomUUID().slice(0, 8)}`;
}

export async function createTrialShop(input: { fullName: string; email: string; password: string | null; shopName: string; googleSub?: string; verified?: boolean }) {
  const email = input.email.trim().toLowerCase();
  const existing = await findStaffByEmail(email);
  if (existing) return { error: "An account with this email already exists" as const };
  const slug = await freeSlug(input.shopName || input.fullName || "Shop");
  let storeId = "";
  try {
    storeId = await createStore({
      slug,
      companyName: input.shopName.trim() || input.fullName.trim() || "Shop",
      logo: "",
      description: "",
      socialUrl: "",
      announcement: "",
      pickupAddress: "",
      deliveryFeeKes: 0,
      freeDeliveryThresholdKes: 0,
      subscriptionStatus: "trial",
      adminAccessEnabled: true,
      password: input.password || randomToken(),
      plan: "link",
      email,
    });
  } catch (error) {
    if (error instanceof StoreEditError) return { error: error.message as string };
    throw error;
  }
  const userId = crypto.randomUUID();
  const passwordHash = await hashPassword(input.password || randomToken());
  await db.insert(staffUsers).values({
    id: userId,
    email,
    fullName: input.fullName.trim() || email,
    passwordHash,
    emailVerifiedAt: input.verified === false ? null : new Date(),
    googleSub: input.googleSub,
    role: "owner",
    storeId,
  });
  await db.insert(adminAuditLogs).values({
    id: crypto.randomUUID(),
    actorId: userId,
    storeId,
    action: "shop.create",
    entityType: "store",
    entityId: storeId,
  });
  return { userId, slug, storeId };
}

export async function sessionForUser(userId: string, request: Request) {
  return openStaffSession({
    userId,
    userAgent: request.headers.get("user-agent") ?? "",
    ip: request.headers.get("x-forwarded-for") ?? "",
  });
}
