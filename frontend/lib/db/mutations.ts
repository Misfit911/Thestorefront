import { and, desc, eq, inArray, isNull, sql } from "drizzle-orm";
import { kesToCents } from "@/lib/money";
import { hashPassword } from "@/lib/passwords";
import type { DeliveryEstimateConfig } from "@/lib/delivery-estimate";
import type { PackagingPreset } from "@/lib/delivery-pricing";
import {
  catalogueProviderById,
  coordinatesInCountry,
  COUNTRY_BOUNDS,
  normalizeShopCountry,
  type MtaaniPoint,
  type ShopDeliveryProviderConfig,
} from "@/lib/delivery-providers";
import { safeWebUrl } from "@/lib/web-url";
import { db } from "@/lib/db/index";
import {
  categories,
  departments,
  heroes,
  highlights,
  platformNotices,
  platformSettings,
  productColors,
  productDepartments,
  productImages,
  productInventory,
  productSizes,
  products,
  storeApplications,
  stores,
  subscribers,
  aiGenerationJobs,
  aiStorageLedger,
  aiStudioBatches,
  aiUploadSessions,
} from "@/lib/db/schema";
import { sealInstagramUserId, sealSecret } from "@/lib/commerce/instagram";
import { mergeProductDetails } from "@/lib/commerce/draft";
import { departmentCatalogue, departmentLimit, isIndustry, marketFor } from "@/lib/industries";
import { planOffer, productCap, trialEndFrom } from "@/lib/plans";
import { deleteObject } from "@/lib/storage";
import { ensureCustomsStore } from "@/lib/db/customs-store";
import { CUSTOMS_SLUG, hasDepartmentRoom, isValidStoreSlug, slugifyName } from "@/lib/stores";
import { seedStoreContent } from "@/lib/db/store-content";
import { ensureDefaultDeliveryCards } from "@/lib/db/delivery-cards";
import { resetStoreLimits } from "@/lib/db/ai-studio";
import { deleteThemeFile, renameThemeFile, writeThemeFile } from "@/lib/theme-file";
import type { ProductInput } from "@/lib/validators";

export class StoreEditError extends Error {}

async function storeDepartment(storeId: string, slug: string) {
  const [row] = await db
    .select()
    .from(departments)
    .where(and(eq(departments.storeId, storeId), eq(departments.slug, slug)))
    .limit(1);
  return row ?? null;
}

export async function savePlatformSettings(input: { companyName: string; logo: string }) {
  await db
    .insert(platformSettings)
    .values({ id: "platform", companyName: input.companyName, logo: input.logo })
    .onConflictDoUpdate({
      target: platformSettings.id,
      set: { companyName: input.companyName, logo: input.logo },
    });
}

export async function ensureLegacyStorePasswords() {
  const password = process.env.ADMIN_PASSWORD;
  if (!password) return;
  const rows = await db.select().from(stores).where(isNull(stores.passwordHash));
  const passwordHash = await hashPassword(password);
  for (const row of rows) {
    await db.update(stores).set({ passwordHash }).where(eq(stores.id, row.id));
  }
}

export async function createStore(input: {
  slug: string;
  companyName: string;
  logo: string;
  description: string;
  socialUrl: string;
  facebookPageLink?: string;
  announcement: string;
  pickupAddress: string;
  deliveryFeeKes: number;
  freeDeliveryThresholdKes: number;
  subscriptionStatus: string;
  adminAccessEnabled: boolean;
  directoryVisible?: boolean;
  password: string;
  plan?: string;
  phone?: string;
  email?: string;
  location?: string;
  hoursDays?: string;
  hoursOpen?: string;
  hoursClose?: string;
  setupPaid?: boolean;
  industry?: string;
  country?: string;
  currency?: string;
  timezone?: string;
  instagramUserId?: string;
  instagramAccessToken?: string;
  facebookPageId?: string;
  facebookAccessToken?: string;
}) {
  if (!isValidStoreSlug(input.slug)) throw new StoreEditError("Use a path of letters, numbers, hyphens, or underscores");
  const [taken] = await db.select({ id: stores.id }).from(stores).where(eq(stores.slug, input.slug)).limit(1);
  if (taken) throw new StoreEditError("That path is already used");
  const id = crypto.randomUUID();
  await db.insert(stores).values({
    id,
    slug: input.slug,
    companyName: input.companyName,
    logo: input.logo,
    description: input.description,
    socialUrl: safeWebUrl(input.socialUrl),
    announcement: input.announcement,
    pickupAddress: input.pickupAddress,
    deliveryFeeCents: kesToCents(input.deliveryFeeKes),
    freeDeliveryThresholdCents: kesToCents(input.freeDeliveryThresholdKes),
    subscriptionStatus: input.subscriptionStatus,
    adminAccessEnabled: input.adminAccessEnabled,
    directoryVisible: input.directoryVisible ?? true,
    passwordHash: await hashPassword(input.password),
    phone: input.phone ?? "",
    email: input.email ?? "",
    location: input.location ?? "",
    hoursDays: input.hoursDays ?? "mon,tue,wed,thu,fri,sat",
    hoursOpen: input.hoursOpen ?? "09:00",
    hoursClose: input.hoursClose ?? "18:00",
    plan: input.plan ?? "link",
    industry: isIndustry(input.industry ?? "") ? input.industry : "apparel",
    catalogueReady: false,
    country: input.country || "KE",
    currency: input.currency || "KES",
    timezone: input.timezone || "Africa/Nairobi",
    storePrompt: "",
    setupPaid: input.setupPaid ?? false,
    trialEndsAt: input.subscriptionStatus === "trial" ? trialEndFrom() : null,
    pickupEnabled: true,
    deliveryEnabled: true,
    ...(input.instagramUserId !== undefined ? sealInstagramUserId(input.instagramUserId) : {}),
    ...(input.instagramAccessToken !== undefined ? (() => { const s = sealSecret(input.instagramAccessToken); return { igAccessCiphertext: s.ciphertext, igAccessIv: s.iv, igAccessAuthTag: s.authTag }; })() : {}),
    ...(input.facebookAccessToken !== undefined ? (() => { const s = sealSecret(input.facebookAccessToken); return { fbAccessCiphertext: s.ciphertext, fbAccessIv: s.iv, fbAccessAuthTag: s.authTag }; })() : {}),
    ...(input.facebookPageId !== undefined ? { fbPageId: input.facebookPageId.trim() } : {}),
    ...(input.facebookPageLink !== undefined ? { fbPageLink: safeWebUrl(input.facebookPageLink) } : {}),
  });
  await writeThemeFile(input.slug);
  await seedStoreContent(id);
  await ensureDefaultDeliveryCards(id, input.country || "KE").catch((error) => console.error("Default delivery cards failed", error));
  return id;
}

export async function updateStoreRegistry(input: {
  id: string;
  slug?: string;
  companyName?: string;
  logo?: string;
  description?: string;
  socialUrl?: string;
  facebookPageLink?: string;
  announcement?: string;
  pickupAddress?: string;
  deliveryFeeKes?: number;
  freeDeliveryThresholdKes?: number;
  subscriptionStatus?: string;
  adminAccessEnabled?: boolean;
  directoryVisible?: boolean;
  password?: string;
  plan?: string;
  phone?: string;
  email?: string;
  location?: string;
  hoursDays?: string;
  hoursOpen?: string;
  hoursClose?: string;
  setupPaid?: boolean;
  industry?: string;
  country?: string;
  instagramUserId?: string;
  instagramAccessToken?: string;
  facebookPageId?: string;
  facebookAccessToken?: string;
}) {
  const [current] = await db.select().from(stores).where(eq(stores.id, input.id)).limit(1);
  if (!current) throw new StoreEditError("Store was not found");
  if (input.industry && !isIndustry(input.industry)) throw new StoreEditError("Choose a valid industry");
  if (input.slug !== undefined && input.slug !== current.slug) {
    if (!isValidStoreSlug(input.slug)) throw new StoreEditError("Use a path of letters, numbers, hyphens, or underscores");
    const [taken] = await db.select({ id: stores.id }).from(stores).where(eq(stores.slug, input.slug)).limit(1);
    if (taken) throw new StoreEditError("That path is already used");
  }
  const set: Partial<typeof stores.$inferInsert> = {};
  if (input.slug !== undefined) set.slug = input.slug;
  if (input.companyName !== undefined) set.companyName = input.companyName;
  if (input.logo !== undefined) set.logo = input.logo;
  if (input.description !== undefined) set.description = input.description;
  if (input.socialUrl !== undefined) set.socialUrl = safeWebUrl(input.socialUrl);
  if (input.facebookPageLink !== undefined) set.fbPageLink = safeWebUrl(input.facebookPageLink);
  if (input.announcement !== undefined) set.announcement = input.announcement;
  if (input.pickupAddress !== undefined) set.pickupAddress = input.pickupAddress;
  if (input.deliveryFeeKes !== undefined) set.deliveryFeeCents = kesToCents(input.deliveryFeeKes);
  if (input.freeDeliveryThresholdKes !== undefined) set.freeDeliveryThresholdCents = kesToCents(input.freeDeliveryThresholdKes);
  if (input.subscriptionStatus !== undefined) set.subscriptionStatus = input.subscriptionStatus;
  if (input.adminAccessEnabled !== undefined) set.adminAccessEnabled = input.adminAccessEnabled;
  if (input.directoryVisible !== undefined) set.directoryVisible = input.directoryVisible;
  if (input.password) set.passwordHash = await hashPassword(input.password);
  if (input.plan !== undefined) set.plan = input.plan;
  if (input.phone !== undefined) set.phone = input.phone;
  if (input.email !== undefined) set.email = input.email;
  if (input.location !== undefined) set.location = input.location;
  if (input.hoursDays !== undefined) set.hoursDays = input.hoursDays;
  if (input.hoursOpen !== undefined) set.hoursOpen = input.hoursOpen;
  if (input.hoursClose !== undefined) set.hoursClose = input.hoursClose;
  if (input.setupPaid !== undefined) set.setupPaid = input.setupPaid;
  if (input.industry) set.industry = input.industry;
  if (input.country) Object.assign(set, { country: input.country, currency: marketFor(input.country).currency, timezone: marketFor(input.country).timezone });
  if (input.instagramUserId !== undefined) Object.assign(set, sealInstagramUserId(input.instagramUserId));
  if (input.instagramAccessToken !== undefined) {
    const s = sealSecret(input.instagramAccessToken);
    Object.assign(set, { igAccessCiphertext: s.ciphertext, igAccessIv: s.iv, igAccessAuthTag: s.authTag });
  }
  if (input.facebookAccessToken !== undefined) {
    const s = sealSecret(input.facebookAccessToken);
    Object.assign(set, { fbAccessCiphertext: s.ciphertext, fbAccessIv: s.iv, fbAccessAuthTag: s.authTag });
  }
  if (input.facebookPageId !== undefined) set.fbPageId = input.facebookPageId.trim();
  if (Object.keys(set).length > 0) await db.update(stores).set(set).where(eq(stores.id, input.id));
  if (input.instagramUserId?.trim()) {
    await db.delete(platformNotices).where(and(eq(platformNotices.storeId, input.id), eq(platformNotices.target, "instagram")));
  }
  if (input.slug !== undefined && input.slug !== current.slug) await renameThemeFile(current.slug, input.slug);
  return current.slug;
}

export async function releaseStorageKeys(storeId: string, keys: string[]) {
  const unique = [...new Set(keys.map((key) => key.trim()).filter((key) => key.length > 0 && !key.startsWith("http") && !key.startsWith("/")))];
  if (unique.length === 0) return;
  await db
    .update(aiStorageLedger)
    .set({ releasedAt: new Date() })
    .where(and(eq(aiStorageLedger.storeId, storeId), inArray(aiStorageLedger.storageKey, unique)));
  await Promise.all(unique.map((key) => deleteObject(key).catch((error) => console.error("storage delete", error))));
}

export async function clearShopAiRows(storeId: string) {
  await db.delete(aiGenerationJobs).where(eq(aiGenerationJobs.storeId, storeId));
  await db.delete(aiUploadSessions).where(eq(aiUploadSessions.storeId, storeId));
  await db.delete(aiStudioBatches).where(eq(aiStudioBatches.storeId, storeId));
}

export async function deleteStore(id: string) {
  const [store] = await db.select().from(stores).where(eq(stores.id, id)).limit(1);
  if (!store) throw new StoreEditError("Store was not found");
  const [ledger, imageRows, heroRows, highlightRows] = await Promise.all([
    db.select({ storageKey: aiStorageLedger.storageKey }).from(aiStorageLedger).where(and(eq(aiStorageLedger.storeId, id), isNull(aiStorageLedger.releasedAt))),
    db.select({ image: productImages.image }).from(productImages).innerJoin(products, eq(products.id, productImages.productId)).where(eq(products.storeId, id)),
    db.select({ image: heroes.image }).from(heroes).where(eq(heroes.storeId, id)),
    db.select({ image: highlights.image }).from(highlights).where(eq(highlights.storeId, id)),
  ]);
  await releaseStorageKeys(id, [store.logo, ...ledger.map((row) => row.storageKey), ...imageRows.map((row) => row.image), ...heroRows.map((row) => row.image), ...highlightRows.map((row) => row.image)]);
  await clearShopAiRows(id);
  await db.delete(subscribers).where(eq(subscribers.storeId, id));
  await db.update(storeApplications).set({ storeId: null }).where(eq(storeApplications.storeId, id));
  await db.delete(stores).where(eq(stores.id, id));
  await deleteThemeFile(store.slug);
  return store.slug;
}

export async function saveSettings(
  storeId: string,
  input: {
    companyName: string;
    logo: string;
    description: string;
    socialUrl: string;
    facebookPageLink?: string;
    announcement: string;
    pickupAddress: string;
    deliveryFeeKes: number;
    freeDeliveryThresholdKes: number;
    password?: string;
    phone: string;
    email: string;
    location: string;
    locationUrl: string;
    hoursDays: string;
    hoursOpen: string;
    hoursClose: string;
    pickupEnabled: boolean;
    deliveryEnabled: boolean;
    mtaaniAccount: string;
    mpesaShortcode: string;
    mpesaPasskey: string;
    mpesaConsumerKey: string;
    mpesaConsumerSecret: string;
    stripePublishableKey: string;
    stripeSecretKey: string;
    deliveryProviders?: unknown;
    pickupLocations?: unknown;
  },
) {
  const [updated] = await db
    .update(stores)
    .set({
      companyName: input.companyName,
      logo: input.logo,
      description: input.description,
      socialUrl: safeWebUrl(input.socialUrl),
      ...(input.facebookPageLink !== undefined ? { fbPageLink: safeWebUrl(input.facebookPageLink) } : {}),
      announcement: input.announcement,
      pickupAddress: input.pickupAddress,
      deliveryFeeCents: kesToCents(input.deliveryFeeKes),
      freeDeliveryThresholdCents: kesToCents(input.freeDeliveryThresholdKes),
      ...(input.password ? { passwordHash: await hashPassword(input.password) } : {}),
      phone: input.phone,
      email: input.email,
      location: input.location,
      locationUrl: input.locationUrl,
      hoursDays: input.hoursDays,
      hoursOpen: input.hoursOpen,
      hoursClose: input.hoursClose,
      pickupEnabled: input.pickupEnabled,
      deliveryEnabled: input.deliveryEnabled,
      mtaaniAccount: input.mtaaniAccount,
      mpesaShortcode: input.mpesaShortcode,
      mpesaPasskey: input.mpesaPasskey,
      mpesaConsumerKey: input.mpesaConsumerKey,
      mpesaConsumerSecret: input.mpesaConsumerSecret,
      stripePublishableKey: input.stripePublishableKey,
      stripeSecretKey: input.stripeSecretKey,
      ...(input.deliveryProviders !== undefined ? { deliveryProviders: input.deliveryProviders } : {}),
      ...(input.pickupLocations !== undefined ? { pickupLocations: input.pickupLocations } : {}),
    })
    .where(eq(stores.id, storeId))
    .returning({ id: stores.id });
  if (!updated) throw new StoreEditError("Store was not found");
}

export async function saveProfileSettings(
  storeId: string,
  input: {
    companyName: string;
    logo: string;
    description: string;
    socialUrl: string;
    facebookPageLink?: string;
    pickupAddress: string;
    password?: string;
    phone: string;
    email: string;
    location: string;
    locationUrl: string;
    hoursDays: string;
    hoursOpen: string;
    hoursClose: string;
  },
) {
  const [updated] = await db
    .update(stores)
    .set({
      companyName: input.companyName,
      logo: input.logo,
      description: input.description,
      socialUrl: safeWebUrl(input.socialUrl),
      ...(input.facebookPageLink !== undefined ? { fbPageLink: safeWebUrl(input.facebookPageLink) } : {}),
      pickupAddress: input.pickupAddress,
      ...(input.password ? { passwordHash: await hashPassword(input.password) } : {}),
      phone: input.phone,
      email: input.email,
      location: input.location,
      locationUrl: input.locationUrl,
      hoursDays: input.hoursDays,
      hoursOpen: input.hoursOpen,
      hoursClose: input.hoursClose,
    })
    .where(eq(stores.id, storeId))
    .returning({ id: stores.id });
  if (!updated) throw new StoreEditError("Store was not found");
}

export async function savePaymentSettings(
  storeId: string,
  input: {
    deliveryFeeKes: number;
    freeDeliveryThresholdKes: number;
    pickupEnabled: boolean;
    deliveryEnabled: boolean;
    mtaaniAccount: string;
    mpesaShortcode: string;
    mpesaPasskey: string;
    mpesaConsumerKey: string;
    mpesaConsumerSecret: string;
    stripePublishableKey: string;
    stripeSecretKey: string;
  },
) {
  if (input.pickupEnabled) {
    const [row] = await db.select({ pickupAddress: stores.pickupAddress }).from(stores).where(eq(stores.id, storeId)).limit(1);
    if (!row?.pickupAddress.trim()) throw new StoreEditError("Pickup address: add a pickup address");
  }
  const [updated] = await db
    .update(stores)
    .set({
      deliveryFeeCents: kesToCents(input.deliveryFeeKes),
      freeDeliveryThresholdCents: kesToCents(input.freeDeliveryThresholdKes),
      pickupEnabled: input.pickupEnabled,
      deliveryEnabled: input.deliveryEnabled,
      mtaaniAccount: input.mtaaniAccount,
      mpesaShortcode: input.mpesaShortcode,
      mpesaPasskey: input.mpesaPasskey,
      mpesaConsumerKey: input.mpesaConsumerKey,
      mpesaConsumerSecret: input.mpesaConsumerSecret,
      stripePublishableKey: input.stripePublishableKey,
      stripeSecretKey: input.stripeSecretKey,
    })
    .where(eq(stores.id, storeId))
    .returning({ id: stores.id });
  if (!updated) throw new StoreEditError("Store was not found");
}

export async function saveDeliveryEstimateSettings(storeId: string, config: DeliveryEstimateConfig | null) {
  const [updated] = await db
    .update(stores)
    .set({
      deliveryEstimateConfig: config,
      ...(config?.timezone ? { timezone: config.timezone } : {}),
    })
    .where(eq(stores.id, storeId))
    .returning({ id: stores.id });
  if (!updated) throw new StoreEditError("Store was not found");
}

export async function saveDeliveryCollectionSettings(
  storeId: string,
  input: {
    deliveryEnabled: boolean;
    pickupEnabled: boolean;
    pickupAddress?: string;
    freeDeliveryThreshold?: number;
    vatInclusiveLabel: boolean;
    mtaaniEnabled: boolean;
    providers: Array<{
      id: string;
      enabled: boolean;
      fee: number;
      minDays: number;
      maxDays: number;
      zones: ("local" | "major" | "remote")[];
      displayOrder: number;
      instructions?: string;
    }>;
    mtaaniPoints: Array<{
      id: string;
      name: string;
      town: string;
      county?: string;
      address: string;
      landmark?: string;
      lat?: number | null;
      lng?: number | null;
      contact?: string;
      fee: number;
      availabilityEstimate?: string;
      active: boolean;
      displayOrder: number;
    }>;
    packagingPresets?: PackagingPreset[];
    defaultPackagingWeightKg?: number | null;
    handlingFee?: number;
    vatRatePct?: number | null;
  },
) {
  const [store] = await db
    .select({ id: stores.id, country: stores.country, pickupAddress: stores.pickupAddress })
    .from(stores)
    .where(eq(stores.id, storeId))
    .limit(1);
  if (!store) throw new StoreEditError("Store was not found");

  const country = normalizeShopCountry(store.country);
  if (!country) throw new StoreEditError("Store country is not configured");

  const effectivePickupAddress = input.pickupAddress !== undefined ? input.pickupAddress.trim() : store.pickupAddress.trim();
  if (input.pickupEnabled && !effectivePickupAddress) {
    throw new StoreEditError("Pickup address: add a store pickup address before enabling store pickup");
  }

  if (input.freeDeliveryThreshold !== undefined && (!Number.isFinite(input.freeDeliveryThreshold) || input.freeDeliveryThreshold < 0)) {
    throw new StoreEditError("Free delivery threshold cannot be negative");
  }

  const seenProviders = new Set<string>();
  const normalizedProviders: ShopDeliveryProviderConfig[] = [];
  for (const item of input.providers) {
    const spec = catalogueProviderById(country, item.id);
    if (!spec) {
      throw new StoreEditError(`Provider "${item.id}" is not available for ${COUNTRY_BOUNDS[country].label}`);
    }
    if (seenProviders.has(spec.id)) continue;
    if (!Number.isFinite(item.fee) || item.fee < 0) {
      throw new StoreEditError(`${spec.name}: delivery fee cannot be negative`);
    }
    if (!Number.isInteger(item.minDays) || !Number.isInteger(item.maxDays) || item.minDays < 0 || item.minDays > item.maxDays) {
      throw new StoreEditError(`${spec.name}: max days must be at least min days`);
    }
    seenProviders.add(spec.id);
    normalizedProviders.push({
      id: spec.id,
      name: spec.name,
      logoPath: spec.logoPath,
      enabled: Boolean(item.enabled),
      feeCents: kesToCents(item.fee),
      minDays: item.minDays,
      maxDays: item.maxDays,
      zones: [...new Set(item.zones)],
      displayOrder: Math.max(0, Math.round(item.displayOrder)),
      instructions: (item.instructions ?? "").trim().slice(0, 300),
    });
  }
  normalizedProviders.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));

  if (country !== "KE" && (input.mtaaniEnabled || input.mtaaniPoints.length > 0)) {
    throw new StoreEditError("Pickup Mtaani is only available for Kenya shops");
  }

  const seenPoints = new Set<string>();
  const normalizedPoints: MtaaniPoint[] = [];
  for (const point of input.mtaaniPoints) {
    const id = point.id.trim();
    if (!id || seenPoints.has(id)) continue;
    if (!Number.isFinite(point.fee) || point.fee < 0) {
      throw new StoreEditError(`${point.name}: fee cannot be negative`);
    }
    let lat: number | null = null;
    let lng: number | null = null;
    if (point.lat !== null && point.lat !== undefined && point.lng !== null && point.lng !== undefined) {
      if (!coordinatesInCountry(point.lat, point.lng, "KE")) {
        throw new StoreEditError(`${point.name}: coordinates must be inside Kenya`);
      }
      lat = point.lat;
      lng = point.lng;
    }
    seenPoints.add(id);
    normalizedPoints.push({
      id,
      name: point.name.trim().slice(0, 120),
      town: point.town.trim().slice(0, 100),
      county: (point.county ?? "").trim().slice(0, 100),
      address: point.address.trim().slice(0, 240),
      landmark: (point.landmark ?? "").trim().slice(0, 200),
      lat,
      lng,
      contact: (point.contact ?? "").trim().slice(0, 80),
      feeCents: kesToCents(point.fee),
      availabilityEstimate: (point.availabilityEstimate ?? "").trim().slice(0, 120),
      active: Boolean(point.active),
      displayOrder: Math.max(0, Math.round(point.displayOrder)),
    });
  }
  normalizedPoints.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));

  let normalizedPresets: PackagingPreset[] | undefined;
  if (input.packagingPresets !== undefined) {
    const seenPresetIds = new Set<string>();
    let defaultAssigned = false;
    normalizedPresets = [];
    for (const preset of input.packagingPresets) {
      const id = preset.id.trim();
      const name = preset.name.trim().slice(0, 80);
      if (!id || !name || seenPresetIds.has(id)) continue;
      if (
        !Number.isFinite(preset.lengthCm) || preset.lengthCm <= 0 ||
        !Number.isFinite(preset.widthCm) || preset.widthCm <= 0 ||
        !Number.isFinite(preset.heightCm) || preset.heightCm <= 0
      ) {
        throw new StoreEditError(`Packaging preset "${name}": dimensions must be greater than 0`);
      }
      if (!Number.isFinite(preset.weightKg) || preset.weightKg < 0) {
        throw new StoreEditError(`Packaging preset "${name}": weight cannot be negative`);
      }
      seenPresetIds.add(id);
      const isDefault = Boolean(preset.isDefault) && !defaultAssigned;
      if (isDefault) defaultAssigned = true;
      normalizedPresets.push({
        id,
        name,
        lengthCm: Math.round(preset.lengthCm * 100) / 100,
        widthCm: Math.round(preset.widthCm * 100) / 100,
        heightCm: Math.round(preset.heightCm * 100) / 100,
        weightKg: Math.round(preset.weightKg * 1000) / 1000,
        isDefault,
      });
    }
  }

  await db
    .update(stores)
    .set({
      deliveryEnabled: input.deliveryEnabled,
      pickupEnabled: input.pickupEnabled,
      ...(input.pickupAddress !== undefined ? { pickupAddress: effectivePickupAddress } : {}),
      ...(input.freeDeliveryThreshold !== undefined ? { freeDeliveryThresholdCents: kesToCents(input.freeDeliveryThreshold) } : {}),
      vatInclusiveLabel: input.vatInclusiveLabel,
      mtaaniEnabled: country === "KE" ? input.mtaaniEnabled : false,
      deliveryProviders: normalizedProviders,
      mtaaniPoints: country === "KE" ? normalizedPoints : [],
      ...(normalizedPresets !== undefined ? { packagingPresets: normalizedPresets } : {}),
      ...(input.defaultPackagingWeightKg !== undefined ? { defaultPackagingWeightKg: input.defaultPackagingWeightKg } : {}),
      ...(input.handlingFee !== undefined ? { handlingFeeCents: kesToCents(input.handlingFee) } : {}),
      ...(input.vatRatePct !== undefined ? { vatRatePct: input.vatRatePct } : {}),
    })
    .where(eq(stores.id, storeId));
}

export async function saveAnnouncement(storeId: string, announcement: string) {
  const text = announcement.trim();
  if (!text) throw new StoreEditError("Write an announcement");
  if (text.length > 2000) throw new StoreEditError("Keep the announcement under 2000 characters");
  const updated = await db.update(stores).set({ announcement: text }).where(eq(stores.id, storeId)).returning({ id: stores.id });
  if (updated.length === 0) throw new StoreEditError("Store was not found");
}

export async function saveStorePrompt(storeId: string, storePrompt: string) {
  const updated = await db.update(stores).set({ storePrompt: storePrompt.trim() }).where(eq(stores.id, storeId)).returning({ id: stores.id });
  if (updated.length === 0) throw new StoreEditError("Store was not found");
}

export async function changeShopPlan(storeId: string, next: "link" | "growth") {
  const [store] = await db.select({ plan: stores.plan }).from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!store) throw new StoreEditError("Store was not found");
  if (store.plan === next) return;
  if (next === "link") {
    const active = await db
      .select({ id: products.id })
      .from(products)
      .where(and(eq(products.storeId, storeId), eq(products.active, true)))
      .orderBy(desc(products.updatedAt));
    const hide = active.slice(30).map((row) => row.id);
    if (hide.length > 0) await db.update(products).set({ active: false, updatedAt: new Date() }).where(inArray(products.id, hide));
  }
  await db.update(stores).set({ plan: next }).where(eq(stores.id, storeId));
  await resetStoreLimits(storeId);
}

export async function addDepartment(storeId: string, name: string, source?: { id: string; kind: string }) {
  const [store] = await db.select({ slug: stores.slug, plan: stores.plan }).from(stores).where(eq(stores.id, storeId)).limit(1);
  const rows = await db.select().from(departments).where(eq(departments.storeId, storeId));
  if (store?.slug !== CUSTOMS_SLUG && !hasDepartmentRoom(rows.length, store?.plan ?? "link")) {
    throw new StoreEditError("upgrade your plan to add more departments");
  }
  const base = slugifyName(name);
  if (!base) throw new StoreEditError("Use a category name with letters or numbers");
  let slug = base;
  let suffix = 2;
  while (rows.some((row) => row.slug === slug)) {
    slug = `${base}-${suffix}`.slice(0, 40);
    suffix += 1;
  }
  const id = crypto.randomUUID();
  const sort = rows.reduce((max, row) => Math.max(max, row.sort), -1) + 1;
  const trimmed = name.trim();
  await db.insert(departments).values({
    id,
    storeId,
    slug,
    name: trimmed,
    sort,
    sourceId: source?.id ?? "",
    sourceKind: source?.kind ?? "",
  });
  const home = await db.select({ id: heroes.id }).from(heroes).where(and(eq(heroes.storeId, storeId), isNull(heroes.department)));
  await db.insert(heroes).values({
    id: crypto.randomUUID(),
    storeId,
    slot: "department",
    department: slug,
    sort: home.length,
    eyebrow: "",
    headline: trimmed,
    image: "",
    buttonLabel: "Shop",
  });
  return { id, slug, name: trimmed, sort, sourceId: source?.id ?? "", sourceKind: source?.kind ?? "" };
}

export async function renameDepartment(storeId: string, id: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new StoreEditError("Enter a department name");
  const [department] = await db.select().from(departments).where(and(eq(departments.id, id), eq(departments.storeId, storeId))).limit(1);
  if (!department) throw new StoreEditError("Department was not found");
  await db.update(departments).set({ name: trimmed }).where(eq(departments.id, department.id));
  await db.update(heroes).set({ headline: trimmed }).where(and(eq(heroes.storeId, storeId), eq(heroes.department, department.slug)));
}

export async function deleteDepartment(storeId: string, id: string) {
  const [department] = await db
    .select()
    .from(departments)
    .where(and(eq(departments.id, id), eq(departments.storeId, storeId)))
    .limit(1);
  if (!department) throw new StoreEditError("Category was not found");
  const used = await db
    .select({ productId: productDepartments.productId })
    .from(productDepartments)
    .innerJoin(products, eq(products.id, productDepartments.productId))
    .where(and(eq(products.storeId, storeId), eq(productDepartments.department, department.slug)))
    .limit(1);
  if (used.length > 0) throw new StoreEditError("Remove this category from its products before deleting it");
  await db.delete(categories).where(and(eq(categories.storeId, storeId), eq(categories.department, department.slug)));
  await db.delete(heroes).where(and(eq(heroes.storeId, storeId), eq(heroes.department, department.slug)));
  await db.delete(departments).where(eq(departments.id, department.id));
}

function sameDepartmentName(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function catalogueCopies<T extends { sourceKind: string; sourceId: string; name: string }>(rows: T[], kind: string, id: string, name: string) {
  return rows.filter((row) => (row.sourceKind === kind && row.sourceId === id) || (row.sourceKind === "" && row.sourceId === "" && sameDepartmentName(row.name, name)));
}

export async function chooseCatalogueEntry(
  storeId: string,
  input: { departmentId: string; categoryId?: string; selected: boolean },
) {
  const [store] = await db.select({ slug: stores.slug, plan: stores.plan, industry: stores.industry }).from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!store) throw new StoreEditError("Store was not found");
  const catalogue = departmentCatalogue(store.industry);
  const builtin = catalogue.find((entry) => entry.id === input.departmentId);
  if (!builtin) throw new StoreEditError("That department is not in this shop's industry");
  const category = input.categoryId ? builtin.categories.find((entry) => entry.id === input.categoryId) : undefined;
  if (input.categoryId && !category) throw new StoreEditError("That category is not in this department");
  const rows = await db.select().from(departments).where(eq(departments.storeId, storeId));
  const parentKind = builtin.listing === "service" ? "service" : "department";
  const childKind = builtin.listing === "service" ? "service-category" : "category";
  const parents = catalogueCopies(rows, parentKind, builtin.id, builtin.name);
  const children = builtin.categories.flatMap((entry) => catalogueCopies(rows, childKind, entry.id, entry.name));
  const target = category ? catalogueCopies(rows, childKind, category.id, category.name) : parents;
  const removing = input.selected ? (category ? parents : children).filter((row) => !target.some((kept) => kept.id === row.id)) : target;
  const adding = input.selected && target.length === 0 ? 1 : 0;
  const nextCount = rows.length - removing.length + adding;
  const limit = departmentLimit(store.plan);
  if (store.slug !== CUSTOMS_SLUG && nextCount > limit) {
    throw new StoreEditError("upgrade your plan to add more departments");
  }
  for (const row of removing) {
    const used = await db
      .select({ productId: productDepartments.productId })
      .from(productDepartments)
      .innerJoin(products, eq(products.id, productDepartments.productId))
      .where(and(eq(products.storeId, storeId), eq(productDepartments.department, row.slug)))
      .limit(1);
    if (used.length > 0) throw new StoreEditError(`Move products out of ${row.name} before changing this selection`);
  }
  for (const row of removing) await deleteDepartment(storeId, row.id);
  if (!input.selected) return;
  const slug = target[0]?.slug ?? (await addDepartment(storeId, category ? category.name : builtin.name, {
    id: category ? category.id : builtin.id,
    kind: category ? childKind : parentKind,
  })).slug;
  if (!category) {
    const existing = await db.select().from(categories).where(and(eq(categories.storeId, storeId), eq(categories.department, slug)));
    const missing = builtin.categories.filter((entry) => !existing.some((row) => sameDepartmentName(row.name, entry.name)));
    if (missing.length > 0) {
      await db.insert(categories).values(missing.map((entry, index) => ({
        id: crypto.randomUUID(),
        storeId,
        name: entry.name,
        department: slug,
        sort: existing.length + index,
      })));
    }
  }
}

export async function addHero(input: {
  storeId: string;
  department: string | null;
  eyebrow: string;
  headline: string;
  image: string;
  buttonLabel: string;
}) {
  if (input.department && !(await storeDepartment(input.storeId, input.department))) {
    throw new StoreEditError("Choose a main category for this hero");
  }
  const rows = await db
    .select()
    .from(heroes)
    .where(
      input.department
        ? and(eq(heroes.storeId, input.storeId), eq(heroes.department, input.department))
        : and(eq(heroes.storeId, input.storeId), isNull(heroes.department)),
    );
  const sort = rows.reduce((max, row) => Math.max(max, row.sort), -1) + 1;
  await db.insert(heroes).values({
    id: crypto.randomUUID(),
    storeId: input.storeId,
    slot: input.department ? "category" : "home",
    department: input.department,
    sort,
    eyebrow: input.eyebrow,
    headline: input.headline,
    image: input.image,
    buttonLabel: input.buttonLabel,
  });
}

export async function saveHero(input: {
  storeId: string;
  id: string;
  eyebrow: string;
  headline: string;
  image: string;
  buttonLabel: string;
}) {
  const updated = await db
    .update(heroes)
    .set({
      eyebrow: input.eyebrow,
      headline: input.headline,
      image: input.image,
      buttonLabel: input.buttonLabel,
    })
    .where(and(eq(heroes.id, input.id), eq(heroes.storeId, input.storeId)))
    .returning({ id: heroes.id });
  if (updated.length === 0) throw new StoreEditError("Hero was not found");
}

export async function deleteHero(storeId: string, id: string) {
  await db.delete(heroes).where(and(eq(heroes.id, id), eq(heroes.storeId, storeId)));
}

export async function addHighlight(storeId: string, image: string, categoryName: string) {
  const name = categoryName.trim();
  const [category] = await db
    .select({ name: categories.name })
    .from(categories)
    .where(and(eq(categories.storeId, storeId), eq(categories.name, name)))
    .limit(1);
  if (!category) throw new StoreEditError("Choose a category that is already in this shop");
  const rows = await db.select().from(highlights).where(eq(highlights.storeId, storeId));
  const sort = rows.reduce((max, row) => Math.max(max, row.sort), -1) + 1;
  await db.insert(highlights).values({ id: crypto.randomUUID(), storeId, image, sort, categoryName: category.name, productId: null });
}

export async function deleteHighlight(storeId: string, id: string) {
  await db.delete(highlights).where(and(eq(highlights.id, id), eq(highlights.storeId, storeId)));
}

export async function reorderHighlights(storeId: string, ids: string[]) {
  await db.transaction(async (tx) => {
    for (const [sort, id] of ids.entries()) {
      await tx.update(highlights).set({ sort }).where(and(eq(highlights.id, id), eq(highlights.storeId, storeId)));
    }
  });
}

export async function ensureCategory(storeId: string, department: string, name: string) {
  const trimmed = name.trim();
  if (!trimmed) throw new StoreEditError("Choose a category");
  if (!(await storeDepartment(storeId, department))) throw new StoreEditError("Assign the product to a main category this store has");
  const rows = await db
    .select()
    .from(categories)
    .where(and(eq(categories.storeId, storeId), eq(categories.department, department)));
  const existing = rows.find((row) => row.name.toLowerCase() === trimmed.toLowerCase());
  if (existing) return existing.name;
  await db.insert(categories).values({
    id: crypto.randomUUID(),
    storeId,
    name: trimmed,
    department,
    sort: rows.length,
  });
  return trimmed;
}

export async function addCategory(storeId: string, name: string, department: string) {
  if (!(await storeDepartment(storeId, department))) throw new StoreEditError("Choose a main category first");
  const rows = await db
    .select()
    .from(categories)
    .where(and(eq(categories.storeId, storeId), eq(categories.department, department)));
  const id = crypto.randomUUID();
  const sort = rows.length;
  await db.insert(categories).values({
    id,
    storeId,
    name,
    department,
    sort,
  });
  return { id, name, department, sort };
}

export async function deleteCategory(storeId: string, id: string) {
  await db.delete(categories).where(and(eq(categories.id, id), eq(categories.storeId, storeId)));
}

export async function reorderDepartments(storeId: string, ids: string[]) {
  await db.transaction(async (tx) => {
    for (const [sort, id] of ids.entries()) {
      await tx.update(departments).set({ sort }).where(and(eq(departments.id, id), eq(departments.storeId, storeId)));
    }
  });
}

export async function reorderCategories(storeId: string, ids: string[]) {
  await db.transaction(async (tx) => {
    for (const [sort, id] of ids.entries()) {
      await tx.update(categories).set({ sort }).where(and(eq(categories.id, id), eq(categories.storeId, storeId)));
    }
  });
}

async function assertProductRoom(storeId: string, productId: string) {
  const [store] = await db.select({ plan: stores.plan }).from(stores).where(eq(stores.id, storeId)).limit(1);
  const cap = productCap(store?.plan ?? "link");
  if (cap == null) return;
  const active = await db
    .select({ id: products.id })
    .from(products)
    .where(and(eq(products.storeId, storeId), eq(products.active, true)));
  if (active.some((row) => row.id === productId)) return;
  if (active.length >= cap) {
    throw new StoreEditError(`The ${planOffer(store?.plan ?? "link").name} plan allows ${cap} active products`);
  }
}

async function editorOwns(storeId: string, productStoreId: string) {
  if (storeId === productStoreId) return true;
  const [store] = await db.select({ slug: stores.slug }).from(stores).where(eq(stores.id, storeId)).limit(1);
  return store?.slug === CUSTOMS_SLUG;
}

export async function setVariantQuantity(storeId: string, productId: string, colorName: string, sizeLabel: string, quantity: number, expected?: number) {
  const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!product || !(await editorOwns(storeId, product.storeId))) return false;
  const next = Math.max(0, Math.floor(quantity));
  const match = [eq(productInventory.productId, productId), eq(productInventory.colorName, colorName), eq(productInventory.sizeLabel, sizeLabel)];
  if (expected != null) match.push(eq(productInventory.quantity, Math.floor(expected)));
  const updated = await db
    .update(productInventory)
    .set({ quantity: next, updatedAt: new Date() })
    .where(and(...match))
    .returning({ id: productInventory.id });
  if (expected != null && updated.length === 0) return "conflict" as const;
  if (updated.length > 0 && next <= 2) {
    const { recordLowStock } = await import("@/lib/alerts");
    await recordLowStock(product.storeId, productId, colorName, sizeLabel, product.name, next).catch(() => undefined);
  }
  return updated.length > 0;
}

export async function adjustVariantQuantity(storeId: string, productId: string, colorName: string, sizeLabel: string, delta: number) {
  const [product] = await db.select().from(products).where(eq(products.id, productId)).limit(1);
  if (!product || !(await editorOwns(storeId, product.storeId))) return null;
  const change = Math.trunc(delta);
  const updated = await db
    .update(productInventory)
    .set({ quantity: sql`${productInventory.quantity} + ${change}`, updatedAt: new Date() })
    .where(and(
      eq(productInventory.productId, productId),
      eq(productInventory.colorName, colorName),
      eq(productInventory.sizeLabel, sizeLabel),
      sql`${productInventory.quantity} + ${change} >= 0`,
    ))
    .returning({ quantity: productInventory.quantity });
  const next = updated[0]?.quantity;
  if (typeof next === "number" && next <= 2) {
    const { recordLowStock } = await import("@/lib/alerts");
    await recordLowStock(product.storeId, productId, colorName, sizeLabel, product.name, next).catch(() => undefined);
  }
  return updated[0] ?? null;
}

export async function setProductActive(storeId: string, id: string, active: boolean) {
  const [product] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!product || !(await editorOwns(storeId, product.storeId))) return false;
  if (active) await assertProductRoom(product.storeId, id);
  const updated = await db.update(products).set({ active }).where(eq(products.id, id)).returning({ id: products.id });
  return updated.length > 0;
}

export async function deleteProduct(storeId: string, id: string) {
  const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  if (!existing || !(await editorOwns(storeId, existing.storeId))) return;
  const [imageRows, ledger] = await Promise.all([
    db.select({ image: productImages.image }).from(productImages).where(eq(productImages.productId, id)),
    db.select({ storageKey: aiStorageLedger.storageKey }).from(aiStorageLedger).where(and(eq(aiStorageLedger.productId, id), isNull(aiStorageLedger.releasedAt))),
  ]);
  await releaseStorageKeys(existing.storeId, [...imageRows.map((row) => row.image), ...ledger.map((row) => row.storageKey)]);
  await db.transaction(async (tx) => {
    await tx.delete(productImages).where(eq(productImages.productId, id));
    await tx.delete(productSizes).where(eq(productSizes.productId, id));
    await tx.delete(productInventory).where(eq(productInventory.productId, id));
    await tx.delete(productDepartments).where(eq(productDepartments.productId, id));
    await tx.delete(productColors).where(eq(productColors.productId, id));
    await tx.delete(products).where(eq(products.id, id));
  });
}

export async function upsertProduct(storeId: string, input: ProductInput) {
  const id = input.id ?? crypto.randomUUID();
  const [existing] = await db.select().from(products).where(eq(products.id, id)).limit(1);
  const [editor] = await db.select({ slug: stores.slug, plan: stores.plan, industry: stores.industry }).from(stores).where(eq(stores.id, storeId)).limit(1);
  const customs = editor?.slug === CUSTOMS_SLUG;
  if (existing && existing.storeId !== storeId && !customs) throw new StoreEditError("Product was not found");
  if (!existing && customs) throw new StoreEditError("Add this product from the shop that sells it");
  const ownerId = existing?.storeId ?? storeId;
  const ownerIndustry =
    ownerId === storeId
      ? (editor?.industry || input.industry || "apparel")
      : ((await db.select({ industry: stores.industry }).from(stores).where(eq(stores.id, ownerId)).limit(1))[0]?.industry || input.industry || "apparel");
  for (const entry of input.departments) {
    if (!(await storeDepartment(ownerId, entry.department))) {
      throw new StoreEditError("Assign the product to a main category this store has");
    }
  }
  if (input.active) await assertProductRoom(ownerId, id);
  const isService = input.listingKind === "service";
  const previousImages =
    existing && existing.listingKind === "service"
      ? await db.select({ image: productImages.image }).from(productImages).where(eq(productImages.productId, id))
      : [];
  await db.transaction(async (tx) => {
    const values = {
      name: input.name,
      subtitle: input.subtitle,
      description: input.description,
      deliveryReturns: input.deliveryReturns,
      priceCents: kesToCents(input.priceKes),
      compareAtPriceCents: input.compareAtKes == null ? null : kesToCents(input.compareAtKes),
      membersOnly: editor?.plan === "link" ? false : input.membersOnly,
      badge: input.badge || null,
      gender: input.gender,
      kids: input.kids,
      active: input.active,
      tags: input.tags,
      ...(input.sku !== undefined ? { sku: input.sku } : {}),
      ...(input.barcode !== undefined ? { barcode: input.barcode } : {}),
      ...(input.weight !== undefined ? { weight: input.weight } : {}),
      ...(input.weightKg !== undefined ? { weightKg: input.weightKg } : {}),
      ...(input.lengthCm !== undefined ? { lengthCm: input.lengthCm } : {}),
      ...(input.widthCm !== undefined ? { widthCm: input.widthCm } : {}),
      ...(input.heightCm !== undefined ? { heightCm: input.heightCm } : {}),
      ...(input.shippingCategory !== undefined ? { shippingCategory: input.shippingCategory?.trim() || null } : {}),
      ...(input.seoTitle !== undefined ? { seoTitle: input.seoTitle } : {}),
      ...(input.seoDescription !== undefined ? { seoDescription: input.seoDescription } : {}),
      ...(input.marketing !== undefined ? { marketing: input.marketing } : {}),
      ...(input.socialCaptions !== undefined ? { socialCaptions: input.socialCaptions } : {}),
      ...(input.details !== undefined ? { details: mergeProductDetails(existing?.details, input.details, ownerIndustry) } : {}),
      ...(isService || input.serviceMeta !== undefined ? { serviceMeta: input.serviceMeta ?? {} } : {}),
      listingKind: input.listingKind,
      updatedAt: new Date(),
    };
    const [row] = await tx.select().from(products).where(eq(products.id, id));
    if (row) {
      await tx.delete(productImages).where(eq(productImages.productId, id));
      await tx.delete(productSizes).where(eq(productSizes.productId, id));
      await tx.delete(productInventory).where(eq(productInventory.productId, id));
      await tx.delete(productDepartments).where(eq(productDepartments.productId, id));
      await tx.delete(productColors).where(eq(productColors.productId, id));
      await tx.update(products).set(values).where(eq(products.id, id));
    } else {
      await tx.insert(products).values({ id, storeId: ownerId, ...values });
    }

    const colorIds = new Map<string, string>();
    for (const [index, color] of input.colors.entries()) {
      const colorId = crypto.randomUUID();
      colorIds.set(color.name.toLowerCase(), colorId);
      await tx.insert(productColors).values({
        id: colorId,
        productId: id,
        name: color.name,
        hex: color.hex,
        sort: index,
      });
    }
    const stockMeta = (colorName: string, sizeLabel: string) => {
      const row = input.stock.find(
        (entry) =>
          entry.colorName.trim().toLowerCase() === colorName.trim().toLowerCase() &&
          entry.sizeLabel.trim().toLowerCase() === sizeLabel.trim().toLowerCase(),
      );
      return {
        quantity: row?.hidden ? 0 : (row?.quantity ?? 0),
        hidden: row?.hidden ?? !row,
        weightKg: row?.weightKg ?? null,
        lengthCm: row?.lengthCm ?? null,
        widthCm: row?.widthCm ?? null,
        heightCm: row?.heightCm ?? null,
        shippingCategory: row?.shippingCategory?.trim() || null,
      };
    };
    if (input.sizes.length > 0) {
      await tx.insert(productSizes).values(
        input.sizes.map((size, index) => ({
          id: crypto.randomUUID(),
          productId: id,
          label: size.label,
          sort: index,
          inStock:
            input.colors.some((color) => stockMeta(color.name, size.label).quantity > 0 && !stockMeta(color.name, size.label).hidden) ||
            (stockMeta("", size.label).quantity > 0 && !stockMeta("", size.label).hidden),
        })),
      );
    }
    if (!isService) {
      const inventoryColors = input.colors.length > 0 ? input.colors.map((color) => color.name) : [""];
      const inventorySizes = input.sizes.length > 0 ? input.sizes.map((size) => size.label) : [""];
      await tx.insert(productInventory).values(
        inventoryColors.flatMap((colorName) =>
          inventorySizes.map((sizeLabel) => {
            const meta = stockMeta(colorName, sizeLabel);
            return {
              id: crypto.randomUUID(),
              productId: id,
              colorName,
              sizeLabel,
              quantity: meta.quantity,
              hidden: meta.hidden,
              weightKg: meta.weightKg,
              lengthCm: meta.lengthCm,
              widthCm: meta.widthCm,
              heightCm: meta.heightCm,
              shippingCategory: meta.shippingCategory,
            };
          }),
        ),
      );
    }
    const assigned = new Map<string, { department: string; category: string }>();
    for (const entry of input.departments) {
      const category = entry.category.trim();
      if (!category) continue;
      assigned.set(`${entry.department}\0${category.toLowerCase()}`, { department: entry.department, category });
    }
    const placements = [...assigned.values()];
    if (placements.length === 0) throw new StoreEditError("Choose a category");
    await tx.insert(productDepartments).values(
      placements.map((entry) => ({
        productId: id,
        department: entry.department,
        category: entry.category,
      })),
    );
    if (input.images.length > 0) {
      await tx.insert(productImages).values(
        input.images.map((image, index) => ({
          id: crypto.randomUUID(),
          productId: id,
          colorId: image.colorName ? (colorIds.get(image.colorName.toLowerCase()) ?? null) : null,
          image: image.image,
          alt: image.alt || input.name,
          sort: index,
        })),
      );
    }
  });
  if (previousImages.length > 0) {
    const keptKeys = new Set(input.images.map((image) => image.image));
    const removedKeys = previousImages.map((row) => row.image).filter((key) => key && !keptKeys.has(key));
    if (removedKeys.length > 0) {
      await releaseStorageKeys(ownerId, removedKeys);
    }
  }
  await ensureCustomsStore();
  return { storeId: ownerId, id };
}
