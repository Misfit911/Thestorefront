import { eq } from "drizzle-orm";
import { randomToken } from "@/lib/ai-studio/crypto";
import { findStaffByEmail, openStaffSession } from "@/lib/db/ai-studio";
import { createStore, StoreEditError } from "@/lib/db/mutations";
import { db } from "@/lib/db";
import { adminAuditLogs, staffUsers, stores } from "@/lib/db/schema";
import { hashPassword } from "@/lib/passwords";
import { isCountry, isIndustry, marketFor } from "@/lib/industries";
import { isPlanId } from "@/lib/plans";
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

export async function createTrialShop(input: {
  fullName: string;
  email: string;
  password: string | null;
  shopName: string;
  googleSub?: string;
  verified?: boolean;
  industry?: string;
  country?: string;
  plan?: string;
  deferShop?: boolean;
}) {
  const email = input.email.trim().toLowerCase();
  const existing = await findStaffByEmail(email);
  if (existing) return { error: "An account with this email already exists" as const };
  const industry = isIndustry(input.industry ?? "") ? input.industry! : "apparel";
  const country = isCountry(input.country ?? "") ? input.country! : "KE";
  const plan = isPlanId(input.plan ?? "") ? input.plan! : "link";
  const market = marketFor(country);
  if (input.deferShop) {
    const userId = crypto.randomUUID();
    const passwordHash = await hashPassword(input.password || randomToken());
    await db.insert(staffUsers).values({
      id: userId,
      email,
      fullName: input.fullName.trim() || email,
      passwordHash,
      emailVerifiedAt: null,
      googleSub: input.googleSub,
      role: "owner",
      storeId: null,
      pendingShopName: input.shopName.trim(),
      pendingIndustry: industry,
      pendingCountry: country,
      pendingPlan: plan,
    });
    return { userId, slug: null, storeId: null };
  }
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
      plan,
      industry,
      country,
      currency: market.currency,
      timezone: market.timezone,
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

export async function openPendingShop(userId: string) {
  const [user] = await db.select().from(staffUsers).where(eq(staffUsers.id, userId)).limit(1);
  if (!user) return { error: "Account was not found" as const };
  if (user.storeId) {
    const [store] = await db.select({ slug: stores.slug }).from(stores).where(eq(stores.id, user.storeId)).limit(1);
    return { slug: store?.slug ?? null, storeId: user.storeId };
  }
  const shopName = user.pendingShopName.trim();
  if (shopName.length < 2) return { error: "The shop details are missing" as const };
  const industry = isIndustry(user.pendingIndustry) ? user.pendingIndustry : "apparel";
  const country = isCountry(user.pendingCountry) ? user.pendingCountry : "KE";
  const plan = isPlanId(user.pendingPlan) ? user.pendingPlan : "link";
  const market = marketFor(country);
  const slug = await freeSlug(shopName);
  let storeId = "";
  try {
    storeId = await createStore({
      slug,
      companyName: shopName,
      logo: "",
      description: "",
      socialUrl: "",
      announcement: "",
      pickupAddress: "",
      deliveryFeeKes: 0,
      freeDeliveryThresholdKes: 0,
      subscriptionStatus: "trial",
      adminAccessEnabled: true,
      password: randomToken(),
      plan,
      industry,
      country,
      currency: market.currency,
      timezone: market.timezone,
      email: user.email,
    });
  } catch (error) {
    if (error instanceof StoreEditError) return { error: error.message as string };
    throw error;
  }
  await db
    .update(staffUsers)
    .set({
      storeId,
      emailVerifiedAt: new Date(),
      pendingShopName: "",
      pendingIndustry: "",
      pendingCountry: "",
      pendingPlan: "",
    })
    .where(eq(staffUsers.id, user.id));
  await db.insert(adminAuditLogs).values({
    id: crypto.randomUUID(),
    actorId: user.id,
    storeId,
    action: "shop.create",
    entityType: "store",
    entityId: storeId,
  });
  return { slug, storeId };
}

export async function sessionForUser(userId: string, request: Request) {
  return openStaffSession({
    userId,
    userAgent: request.headers.get("user-agent") ?? "",
    ip: request.headers.get("x-forwarded-for") ?? "",
  });
}
