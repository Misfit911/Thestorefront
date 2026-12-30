import { cache } from "react";
import { openInstagramUserId } from "@/lib/commerce/instagram";
import { logStudioError } from "@/lib/commerce/errors";
import { unstable_cache } from "next/cache";
import { and, asc, count, desc, eq, inArray, isNull, or } from "drizzle-orm";
import { db } from "@/lib/db/index";
import {
  categories,
  departments,
  heroes,
  highlights,
  platformSettings,
  productColors,
  productDepartments,
  productImages,
  productInventory,
  productSizes,
  orders,
  products,
  stockAlerts,
  storeApplications,
  stores,
} from "@/lib/db/schema";
import { nairobiDate } from "@/lib/hours";
import { pickupChoices, readProviders } from "@/lib/commerce/fulfilment";
import {
  activeMtaaniPoints,
  enabledShopProviders,
  hasCatalogueProviderConfig,
  readMtaaniPoints,
  readShopProviders,
} from "@/lib/delivery-providers";
import { shopMethods } from "@/lib/shop-methods";
import { ensureCustomsStore } from "@/lib/db/customs-store";
import { ensureCustomsContent, ensureStoreContent, loadFooter, loadHelp } from "@/lib/db/store-content";
import { CUSTOMS_SLUG, isPublicSubscription } from "@/lib/stores";
import { isCountry } from "@/lib/industries";
import { readServiceMeta } from "@/lib/services";
import { normalizeSocialCaptions } from "@/lib/social-captions";
import { readDeliveryEstimateConfig, type DeliveryEstimateConfig } from "@/lib/delivery-estimate";
import { loadActiveRateCards } from "@/lib/db/delivery-cards";
import { fastestDeliveryDuration, readPackagingPresets, type PackagingPreset } from "@/lib/delivery-pricing";
import type { Gender, Product, StorefrontPayload, StoreSettings } from "@/lib/types";

export type ManagedStore = {
  id: string;
  slug: string;
  companyName: string;
  logo: string;
  description: string;
  socialUrl: string;
  facebookPageLink: string;
  announcement: string;
  pickupAddress: string;
  deliveryFeeCents: number;
  freeDeliveryThresholdCents: number;
  subscriptionStatus: string;
  adminAccessEnabled: boolean;
  directoryVisible: boolean;
  phone: string;
  email: string;
  location: string;
  locationUrl: string;
  hoursDays: string;
  hoursOpen: string;
  hoursClose: string;
  plan: string;
  industry: string;
  catalogueReady: boolean;
  country: string;
  currency: string;
  timezone: string;
  storePrompt: string;
  trialEndsAt: string | null;
  setupPaid: boolean;
  registrationNumber: string;
  identificationDetails: string;
  taxDetails: string;
  pickupEnabled: boolean;
  deliveryEnabled: boolean;
  mtaaniEnabled: boolean;
  mtaaniAccount: string;
  mtaaniPoints: unknown;
  vatInclusiveLabel: boolean;
  mpesaShortcode: string;
  mpesaPasskey: string;
  mpesaConsumerKey: string;
  mpesaConsumerSecret: string;
  stripePublishableKey: string;
  stripeSecretKey: string;
  deliveryProviders: unknown;
  pickupLocations: unknown;
  deliveryEstimateConfig: DeliveryEstimateConfig | null;
  packagingPresets: PackagingPreset[];
  defaultPackagingWeightKg: number | null;
  handlingFeeCents: number;
  vatRatePct: number | null;
  instagramUserId: string;
  instagramAccessToken: string;
  facebookPageId: string;
  facebookAccessToken: string;
};

export type DirectoryStore = {
  slug: string;
  companyName: string;
  logo: string;
  description: string;
  country: "KE" | "GB";
  industry: string;
};

function methodInput(row: typeof stores.$inferSelect) {
  return {
    pickupEnabled: row.pickupEnabled,
    deliveryEnabled: row.deliveryEnabled,
    country: row.country,
    mtaaniEnabled: row.mtaaniEnabled,
    mtaaniAccount: row.mtaaniAccount,
    mtaaniPoints: row.mtaaniPoints,
    mpesaShortcode: row.mpesaShortcode,
    mpesaPasskey: row.mpesaPasskey,
    mpesaConsumerKey: row.mpesaConsumerKey,
    mpesaConsumerSecret: row.mpesaConsumerSecret,
    stripePublishableKey: row.stripePublishableKey,
    stripeSecretKey: row.stripeSecretKey,
  };
}

function settingsFromRow(row: typeof stores.$inferSelect, revealSecrets: boolean): StoreSettings {
  return {
    companyName: row.companyName,
    logo: row.logo,
    description: row.description,
    socialUrl: row.socialUrl,
    facebookPageLink: row.fbPageLink,
    announcement: row.announcement,
    pickupAddress: row.pickupAddress,
    deliveryFeeCents: row.deliveryFeeCents,
    freeDeliveryThresholdCents: row.freeDeliveryThresholdCents,
    slug: row.slug,
    subscriptionStatus: row.subscriptionStatus,
    adminAccessEnabled: row.adminAccessEnabled,
    phone: row.phone,
    email: row.email,
    location: row.location,
    locationUrl: row.locationUrl,
    hoursDays: row.hoursDays,
    hoursOpen: row.hoursOpen,
    hoursClose: row.hoursClose,
    plan: row.plan,
    industry: row.industry,
    country: row.country,
    currency: row.currency,
    timezone: row.timezone,
    storePrompt: row.storePrompt,
    trialEndsAt: row.trialEndsAt ? row.trialEndsAt.toISOString() : null,
    setupPaid: row.setupPaid,
    pickupEnabled: row.pickupEnabled,
    deliveryEnabled: row.deliveryEnabled,
    mtaaniEnabled: row.mtaaniEnabled,
    mtaaniAccount: row.mtaaniAccount,
    mtaaniPoints: revealSecrets ? readMtaaniPoints(row.mtaaniPoints) : activeMtaaniPoints(row.mtaaniPoints, row.country, row.mtaaniEnabled),
    vatInclusiveLabel: row.vatInclusiveLabel,
    mpesaShortcode: revealSecrets ? row.mpesaShortcode : "",
    mpesaPasskey: revealSecrets ? row.mpesaPasskey : "",
    mpesaConsumerKey: revealSecrets ? row.mpesaConsumerKey : "",
    mpesaConsumerSecret: revealSecrets ? row.mpesaConsumerSecret : "",
    stripePublishableKey: row.stripePublishableKey,
    stripeSecretKey: revealSecrets ? row.stripeSecretKey : "",
    deliveryEstimateConfig: readDeliveryEstimateConfig(row.deliveryEstimateConfig, row.timezone),
    deliveryProviders: revealSecrets ? readShopProviders(row.deliveryProviders, row.country) : enabledShopProviders(row.deliveryProviders, row.country),
    packagingPresets: readPackagingPresets(row.packagingPresets),
    defaultPackagingWeightKg: row.defaultPackagingWeightKg ?? null,
    handlingFeeCents: row.handlingFeeCents ?? 0,
    vatRatePct: row.vatRatePct ?? null,
  };
}

function openSecret(row: { ciphertext: string; iv: string; authTag: string }) {
  if (!row.ciphertext || !row.iv || !row.authTag) return "";
  try {
    const { decryptSecret } = require("@/lib/ai-studio/crypto") as typeof import("@/lib/ai-studio/crypto");
    return decryptSecret({ ciphertext: row.ciphertext, iv: row.iv, authTag: row.authTag });
  } catch {
    return "";
  }
}

function mapStore(row: typeof stores.$inferSelect): ManagedStore {
  return {
    id: row.id,
    slug: row.slug,
    companyName: row.companyName,
    logo: row.logo,
    description: row.description,
    socialUrl: row.socialUrl,
    facebookPageLink: row.fbPageLink,
    announcement: row.announcement,
    pickupAddress: row.pickupAddress,
    deliveryFeeCents: row.deliveryFeeCents,
    freeDeliveryThresholdCents: row.freeDeliveryThresholdCents,
    subscriptionStatus: row.subscriptionStatus,
    adminAccessEnabled: row.adminAccessEnabled,
    directoryVisible: row.directoryVisible ?? true,
    phone: row.phone,
    email: row.email,
    location: row.location,
    locationUrl: row.locationUrl,
    hoursDays: row.hoursDays,
    hoursOpen: row.hoursOpen,
    hoursClose: row.hoursClose,
    plan: row.plan,
    industry: row.industry,
    catalogueReady: row.catalogueReady,
    country: row.country,
    currency: row.currency,
    timezone: row.timezone,
    storePrompt: row.storePrompt,
    trialEndsAt: row.trialEndsAt ? row.trialEndsAt.toISOString() : null,
    setupPaid: row.setupPaid,
    registrationNumber: row.registrationNumber,
    identificationDetails: row.identificationDetails,
    taxDetails: row.taxDetails,
    pickupEnabled: row.pickupEnabled,
    deliveryEnabled: row.deliveryEnabled,
    mtaaniEnabled: row.mtaaniEnabled,
    mtaaniAccount: row.mtaaniAccount,
    mtaaniPoints: row.mtaaniPoints,
    vatInclusiveLabel: row.vatInclusiveLabel,
    mpesaShortcode: row.mpesaShortcode,
    mpesaPasskey: row.mpesaPasskey,
    mpesaConsumerKey: row.mpesaConsumerKey,
    mpesaConsumerSecret: row.mpesaConsumerSecret,
    stripePublishableKey: row.stripePublishableKey,
    stripeSecretKey: row.stripeSecretKey,
    deliveryProviders: row.deliveryProviders,
    pickupLocations: row.pickupLocations,
    deliveryEstimateConfig: readDeliveryEstimateConfig(row.deliveryEstimateConfig, row.timezone),
    packagingPresets: readPackagingPresets(row.packagingPresets),
    defaultPackagingWeightKg: row.defaultPackagingWeightKg ?? null,
    handlingFeeCents: row.handlingFeeCents ?? 0,
    vatRatePct: row.vatRatePct ?? null,
    instagramUserId: openInstagramUserId(row),
    instagramAccessToken: openSecret({ ciphertext: row.igAccessCiphertext, iv: row.igAccessIv, authTag: row.igAccessAuthTag }),
    facebookPageId: row.fbPageId,
    facebookAccessToken: openSecret({ ciphertext: row.fbAccessCiphertext, iv: row.fbAccessIv, authTag: row.fbAccessAuthTag }),
  };
}

function detailStrings(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const details: Record<string, string> = {};
  for (const [key, item] of Object.entries(value)) {
    if (typeof item === "string" && item.trim()) details[key] = item;
  }
  return details;
}

function asGender(value: string): Gender {
  if (value === "men" || value === "women" || value === "unisex") return value;
  return "unisex";
}

export async function loadPlatformSettings() {
  const [row] = await db.select().from(platformSettings).where(eq(platformSettings.id, "platform")).limit(1);
  if (!row) return null;
  return { companyName: row.companyName, logo: row.logo };
}

export async function listManageStores() {
  const rows = await db.select().from(stores).orderBy(asc(stores.companyName));
  return rows.map(mapStore);
}

export async function listDirectoryStores(): Promise<DirectoryStore[]> {
  const rows = await listManageStores();
  return rows
    .filter((store) => store.directoryVisible && isPublicSubscription(store.subscriptionStatus, store.trialEndsAt))
    .map((store) => ({
      slug: store.slug,
      companyName: store.companyName,
      logo: store.logo,
      description: store.description,
      country: isCountry(store.country) ? store.country : "KE",
      industry: store.industry || "apparel",
    }));
}

export const getStoreBySlug = cache(async function getStoreBySlug(slug: string) {
  if (slug === CUSTOMS_SLUG) await ensureCustomsStore();
  const [row] = await db.select().from(stores).where(eq(stores.slug, slug)).limit(1);
  return row ? mapStore(row) : null;
});

export const getStoreById = cache(async function getStoreById(id: string) {
  const [row] = await db.select().from(stores).where(eq(stores.id, id)).limit(1);
  return row ? mapStore(row) : null;
});

export async function loadCatalog(storeId: string, activeOnly: boolean): Promise<StorefrontPayload | null> {
  const [row] = await db.select({ slug: stores.slug }).from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!row) return null;
  return unstable_cache(() => readCatalog(storeId, activeOnly), ["catalog", storeId, activeOnly ? "public" : "all"], {
    revalidate: 60,
    tags: [`storefront:${row.slug}`],
  })();
}

async function readCatalog(storeId: string, activeOnly: boolean): Promise<StorefrontPayload | null> {
  const [settingsRow] = await db.select().from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!settingsRow) return null;

  const [departmentRowsInit, heroRows, highlightRows, categoryRowsInit, productRowsInit, activeRateCards] =
    await Promise.all([
      db.select().from(departments).where(eq(departments.storeId, storeId)).orderBy(asc(departments.sort)),
      db.select().from(heroes).where(eq(heroes.storeId, storeId)).orderBy(asc(heroes.sort)),
      db.select().from(highlights).where(eq(highlights.storeId, storeId)).orderBy(asc(highlights.sort)),
      db.select().from(categories).where(eq(categories.storeId, storeId)).orderBy(asc(categories.sort)),
      db
        .select()
        .from(products)
        .where(activeOnly ? and(eq(products.storeId, storeId), eq(products.active, true)) : eq(products.storeId, storeId)),
      loadActiveRateCards(storeId).catch(() => []),
    ]);

  let departmentRows = [...departmentRowsInit];
  let categoryRows = [...categoryRowsInit];
  let productRows = productRowsInit;
  const sharedSlugs = new Set<string>();
  const ownerById = new Map<string, typeof settingsRow>();

  if (settingsRow.slug === CUSTOMS_SLUG) {
    const allStores = await db.select().from(stores);
    for (const row of allStores) {
      if (row.id === settingsRow.id) continue;
      if (activeOnly && !isPublicSubscription(row.subscriptionStatus, row.trialEndsAt)) continue;
      ownerById.set(row.id, row);
    }
    const ownerIds = [...ownerById.keys()];
    productRows =
      ownerIds.length === 0
        ? []
        : await db
            .select()
            .from(products)
            .where(activeOnly ? and(inArray(products.storeId, ownerIds), eq(products.active, true)) : inArray(products.storeId, ownerIds));
    const included = new Set(productRows.map((product) => product.id));
    const ownerAssignments = included.size === 0 ? [] : await db.select().from(productDepartments).where(inArray(productDepartments.productId, [...included]));
    const usedSlugs = new Set(ownerAssignments.map((entry) => entry.department));
    const ownSlugs = new Set(departmentRows.map((department) => department.slug));
    const sourceDepartments = await db.select().from(departments);
    let nextSort = departmentRows.reduce((max, row) => Math.max(max, row.sort), -1) + 1;
    for (const slug of usedSlugs) {
      if (ownSlugs.has(slug)) continue;
      const source = sourceDepartments.find((department) => department.slug === slug && ownerById.has(department.storeId));
      if (!source) continue;
      sharedSlugs.add(slug);
      departmentRows.push({ ...source, sort: nextSort });
      nextSort += 1;
    }
    const sourceCategories = await db.select().from(categories);
    const seenCategories = new Set(categoryRows.map((category) => `${category.department}::${category.name}`));
    const departmentSlugSet = new Set(departmentRows.map((department) => department.slug));
    for (const category of sourceCategories) {
      if (!ownerById.has(category.storeId) || !departmentSlugSet.has(category.department)) continue;
      const key = `${category.department}::${category.name}`;
      if (seenCategories.has(key)) continue;
      seenCategories.add(key);
      categoryRows.push(category);
    }
  }

  const productIds = productRows.map((product) => product.id);
  const [assignmentRows, colorRows, sizeRows, imageRows, stockRows] = productIds.length === 0
    ? [[], [], [], [], []] as const
    : await Promise.all([
        db.select().from(productDepartments).where(inArray(productDepartments.productId, productIds)),
        db.select().from(productColors).where(inArray(productColors.productId, productIds)).orderBy(asc(productColors.sort)),
        db.select().from(productSizes).where(inArray(productSizes.productId, productIds)).orderBy(asc(productSizes.sort)),
        db.select().from(productImages).where(inArray(productImages.productId, productIds)).orderBy(asc(productImages.sort)),
        db.select().from(productInventory).where(inArray(productInventory.productId, productIds)),
      ]);

  const departmentSlugs = new Set(departmentRows.map((department) => department.slug));

    const linkPlan = settingsRow.plan === "link";
  const mappedProducts: Product[] = productRows.map((product) => {
    const owner = ownerById.get(product.storeId) ?? settingsRow;
    return {
    id: product.id,
    name: product.name,
    subtitle: product.subtitle,
    description: product.description,
    deliveryReturns: product.deliveryReturns,
    details: detailStrings(product.details),
    seoTitle: product.seoTitle || undefined,
    seoDescription: product.seoDescription || undefined,
    listingKind: product.listingKind === "service" ? "service" : "product",
    serviceMeta: product.listingKind === "service" ? readServiceMeta(product.serviceMeta) : undefined,
    ...(activeOnly ? {} : { socialCaptions: normalizeSocialCaptions(product.socialCaptions) }),
    weightKg: product.weightKg ?? null,
    lengthCm: product.lengthCm ?? null,
    widthCm: product.widthCm ?? null,
    heightCm: product.heightCm ?? null,
    shippingCategory: product.shippingCategory ?? null,
    priceCents: product.priceCents,
    compareAtPriceCents: product.compareAtPriceCents,
    membersOnly: linkPlan ? false : product.membersOnly,
    badge: product.badge,
    gender: asGender(product.gender),
    kids: product.kids,
    active: product.active,
    departments: assignmentRows
      .filter((entry) => entry.productId === product.id && departmentSlugs.has(entry.department))
      .map((entry) => ({ department: entry.department, category: entry.category })),
    colors: colorRows
      .filter((color) => color.productId === product.id)
      .map((color) => ({ id: color.id, name: color.name, hex: color.hex, sort: color.sort })),
    sizes: sizeRows
      .filter((size) => size.productId === product.id)
      .map((size) => ({
        id: size.id,
        label: size.label,
        sort: size.sort,
        inStock: stockRows.some(
          (row) =>
            row.productId === product.id &&
            !row.hidden &&
            row.sizeLabel === size.label &&
            row.quantity > 0,
        ),
      })),
    stock: stockRows
      .filter((row) => row.productId === product.id)
      .map((row) => ({
        colorName: row.colorName,
        sizeLabel: row.sizeLabel,
        quantity: row.quantity,
        hidden: row.hidden,
        weightKg: row.weightKg ?? null,
        lengthCm: row.lengthCm ?? null,
        widthCm: row.widthCm ?? null,
        heightCm: row.heightCm ?? null,
        shippingCategory: row.shippingCategory ?? null,
      })),
    images: imageRows
      .filter((image) => image.productId === product.id)
      .map((image) => ({
        id: image.id,
        image: image.image,
        alt: image.alt,
        colorId: image.colorId,
        sort: image.sort,
      })),
    tags: product.tags ?? [],
    sourceShop: {
      id: owner.id,
      slug: owner.slug,
      name: owner.companyName,
      location: owner.location,
      locationUrl: owner.locationUrl,
      pickupAddress: owner.pickupAddress,
      deliveryEstimateConfig: readDeliveryEstimateConfig(owner.deliveryEstimateConfig, owner.timezone),
    },
  };
  });

  const settings = settingsFromRow(settingsRow, !activeOnly);
  try {
    await ensureStoreContent(settingsRow.id, settings, settings.industry, settings.currency === "GBP" ? "GBP" : "KES");
    if (settingsRow.slug === CUSTOMS_SLUG) await ensureCustomsContent(settingsRow.id);
  } catch (error) {
    logStudioError(
      { scope: "db.readCatalog.ensureContent", slug: settingsRow.slug, storeId: settingsRow.id },
      error,
    );
  }
  const [footer, help] = await Promise.all([loadFooter(settingsRow.id), loadHelp(settingsRow.id)]);
  const methods = shopMethods(methodInput(settingsRow));
  if (settingsRow.plan === "link") {
    methods.mpesa = false;
    methods.stripe = false;
    methods.stripePublishableKey = null;
  }
  const payload: StorefrontPayload = {
    storeId: settingsRow.id,
    settings,
    departments: departmentRows.map((department) => ({
      id: department.id,
      slug: department.slug,
      name: department.name,
      sort: department.sort,
      shared: sharedSlugs.has(department.slug),
      sourceId: department.sourceId,
      sourceKind: department.sourceKind,
    })),
    heroes: heroRows.flatMap((hero) => {
      if (hero.department && !departmentSlugs.has(hero.department)) return [];
      return [
        {
          id: hero.id,
          slot: hero.slot,
          department: hero.department,
          sort: hero.sort,
          eyebrow: hero.eyebrow,
          headline: hero.headline,
          image: hero.image,
          buttonLabel: hero.buttonLabel,
        },
      ];
    }),
    highlights: highlightRows.map((highlight) => ({
      id: highlight.id,
      image: highlight.image,
      sort: highlight.sort,
      productId: highlight.productId,
      productName: highlight.productId ? productRows.find((product) => product.id === highlight.productId)?.name ?? null : null,
      categoryName: highlight.categoryName,
    })),
    categories: categoryRows.flatMap((category) => {
      if (!departmentSlugs.has(category.department)) return [];
      return [
        {
          id: category.id,
          name: category.name,
          department: category.department,
          sort: category.sort,
        },
      ];
    }),
    products: mappedProducts,
    footer,
    help,
    payments: {
      stripe: methods.stripe,
      stripePublishableKey: methods.stripePublishableKey,
      mpesa: methods.mpesa,
    },
    fulfillmentOptions: (() => {
      const usesCatalogue = hasCatalogueProviderConfig(settingsRow.deliveryProviders, settingsRow.country);
      const activeProviders = usesCatalogue
        ? enabledShopProviders(settingsRow.deliveryProviders, settingsRow.country)
        : [];
      const activePoints = activeMtaaniPoints(settingsRow.mtaaniPoints, settingsRow.country, settingsRow.mtaaniEnabled);
      const fastest = fastestDeliveryDuration({
        rateCards: activeRateCards,
        providers: activeProviders,
        deliveryEstimateConfig: readDeliveryEstimateConfig(settingsRow.deliveryEstimateConfig, settingsRow.timezone),
        timezone: settingsRow.timezone,
      });
      const hasRateCards = activeRateCards.some((card) => card.rows.length > 0);
      return {
        pickup: methods.pickup,
        delivery: usesCatalogue
          ? methods.delivery && (activeProviders.length > 0 || hasRateCards)
          : methods.delivery,
        mtaani: methods.mtaani && activePoints.length > 0,
        usesCatalogueProviders: usesCatalogue,
        hasActiveRateCards: hasRateCards,
        fastestDeliveryDays: fastest,
        deliveryProviders: usesCatalogue
          ? activeProviders.map((provider) => ({
              id: provider.id,
              name: provider.name,
              instructions: provider.instructions,
              logoPath: provider.logoPath,
              enabled: provider.enabled,
              feeCents: provider.feeCents,
              minDays: provider.minDays,
              maxDays: provider.maxDays,
              zones: provider.zones,
              displayOrder: provider.displayOrder,
            }))
          : readProviders(settingsRow.deliveryProviders),
        pickupLocations: pickupChoices(settingsRow),
        mtaaniPoints: activePoints,
      };
    })(),
  };

  return payload;
}

export const getStorefront = cache(async function getStorefront(slug: string) {
  const store = await getStoreBySlug(slug);
  if (!store) return null;
  const catalog = await loadCatalog(store.id, true);
  if (!catalog) return null;
  return { store, catalog, available: isPublicSubscription(store.subscriptionStatus, store.trialEndsAt) };
});

export async function getAdminCatalog(storeId: string) {
  const catalog = await loadCatalog(storeId, false);
  if (!catalog) throw new Error("STORE_NOT_SEEDED");
  return catalog;
}

export async function getAdminSettings(storeId: string): Promise<StorefrontPayload> {
  const [settingsRow] = await db.select().from(stores).where(eq(stores.id, storeId)).limit(1);
  if (!settingsRow) throw new Error("STORE_NOT_SEEDED");
  const settings = settingsFromRow(settingsRow, true);
  try {
    await ensureStoreContent(settingsRow.id, settings, settings.industry, settings.currency === "GBP" ? "GBP" : "KES");
  } catch (error) {
    logStudioError({ scope: "db.getAdminSettings.ensureContent", slug: settingsRow.slug, storeId }, error);
  }
  const [footer, help] = await Promise.all([loadFooter(settingsRow.id), loadHelp(settingsRow.id)]);
  const methods = shopMethods(methodInput(settingsRow));
  return {
    storeId: settingsRow.id,
    settings,
    departments: [],
    heroes: [],
    highlights: [],
    categories: [],
    products: [],
    footer,
    help,
    payments: {
      stripe: methods.stripe,
      stripePublishableKey: methods.stripePublishableKey,
      mpesa: methods.mpesa,
    },
    fulfillmentOptions: {
      pickup: methods.pickup,
      delivery: methods.delivery,
      mtaani: methods.mtaani,
      deliveryProviders: readShopProviders(settingsRow.deliveryProviders, settingsRow.country),
      pickupLocations: pickupChoices(settingsRow),
      mtaaniPoints: readMtaaniPoints(settingsRow.mtaaniPoints),
    },
  };
}

export async function listPendingApplications() {
  return db.select().from(storeApplications).where(eq(storeApplications.status, "pending")).orderBy(desc(storeApplications.createdAt));
}

export async function listUnseenStockAlerts(storeId?: string | null) {
  const rows = await db.select().from(stockAlerts).where(isNull(stockAlerts.seenAt)).orderBy(desc(stockAlerts.createdAt));
  return storeId ? rows.filter((row) => row.storeId === storeId) : rows;
}

export async function countPlacedOrders(storeId?: string | null) {
  const incoming = or(eq(orders.status, "placed"), and(eq(orders.status, "received"), eq(orders.paymentMethod, "card")));
  const where = storeId ? and(incoming, eq(orders.storeId, storeId)) : incoming;
  const [row] = await db.select({ value: count() }).from(orders).where(where);
  return Number(row?.value ?? 0);
}

export async function storeOrderStats(storeId: string) {
  const rows = await db
    .select({ status: orders.status, orderKind: orders.orderKind, totalCents: orders.totalCents, createdAt: orders.createdAt })
    .from(orders)
    .where(eq(orders.storeId, storeId));
  const today = nairobiDate();
  let todayCents = 0;
  let placedCents = 0;
  for (const row of rows) {
    if (row.orderKind === "service") continue;
    if (row.status !== "cancelled" && nairobiDate(row.createdAt) === today) todayCents += row.totalCents;
    if (row.status === "placed") placedCents += row.totalCents;
  }
  return { todayCents, placedCents };
}
