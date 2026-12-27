import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/index";
import { loadActiveRateCards, loadActiveZoneCards } from "@/lib/db/delivery-cards";
import { productInventory, products, stores } from "@/lib/db/schema";
import { readDeliveryEstimateConfig } from "@/lib/delivery-estimate";
import {
  quoteDeliveryOptions,
  readPackagingPresets,
  type DeliveryQuoteResult,
  type DeliveryQuoteShopContext,
  type PricedBasketItem,
} from "@/lib/delivery-pricing";
import {
  enabledShopProviders,
  hasCatalogueProviderConfig,
  readShopProviders,
} from "@/lib/delivery-providers";
import { unitPriceCents } from "@/lib/pricing";
import { CUSTOMS_SLUG, isPublicSubscription } from "@/lib/stores";

type DbReader = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

export type QuoteBagLine = {
  productId: string;
  size: string | null;
  color: string | null;
  quantity: number;
};

export async function buildShopQuoteContext(
  settings: typeof stores.$inferSelect,
): Promise<DeliveryQuoteShopContext> {
  const [rateCards, zoneCards] = await Promise.all([
    loadActiveRateCards(settings.id),
    loadActiveZoneCards(settings.id),
  ]);
  const usesCatalogueProviders = hasCatalogueProviderConfig(settings.deliveryProviders, settings.country);
  const allConfigured = usesCatalogueProviders ? readShopProviders(settings.deliveryProviders, settings.country) : [];
  const disabledProviderIds = allConfigured.filter((p) => !p.enabled).map((p) => p.id);
  return {
    country: settings.country,
    currency: settings.currency,
    timezone: settings.timezone,
    deliveryEnabled: settings.deliveryEnabled,
    deliveryFeeCents: settings.deliveryFeeCents,
    freeDeliveryThresholdCents: settings.freeDeliveryThresholdCents,
    handlingFeeCents: settings.handlingFeeCents ?? 0,
    vatRatePct: settings.vatRatePct ?? null,
    defaultPackagingWeightKg: settings.defaultPackagingWeightKg ?? null,
    packagingPresets: readPackagingPresets(settings.packagingPresets),
    deliveryEstimateConfig: readDeliveryEstimateConfig(settings.deliveryEstimateConfig, settings.timezone),
    providers: usesCatalogueProviders ? enabledShopProviders(settings.deliveryProviders, settings.country) : [],
    disabledProviderIds,
    usesCatalogueProviders,
    rateCards,
    zoneCards,
  };
}

export async function loadVariantShipping(
  reader: DbReader,
  productId: string,
  color: string | null,
  size: string | null,
) {
  const colorName = (color ?? "").trim();
  const sizeLabel = (size ?? "").trim();
  const [row] = await reader
    .select({
      weightKg: productInventory.weightKg,
      lengthCm: productInventory.lengthCm,
      widthCm: productInventory.widthCm,
      heightCm: productInventory.heightCm,
      shippingCategory: productInventory.shippingCategory,
    })
    .from(productInventory)
    .where(
      and(
        eq(productInventory.productId, productId),
        eq(productInventory.colorName, colorName),
        eq(productInventory.sizeLabel, sizeLabel),
      ),
    )
    .limit(1);
  return row ?? null;
}

export async function computeStoreCheckoutQuote(input: {
  storeSlug: string;
  items: QuoteBagLine[];
  destination: { area?: string; county?: string; town?: string; postcode?: string; lat?: number | null; lng?: number | null };
  member?: boolean;
  reader?: DbReader;
}): Promise<{ ok: true; quote: DeliveryQuoteResult; subtotalCents: number; currency: "KES" | "GBP" } | { ok: false; error: string; status: number }> {
  const reader = input.reader ?? db;
  const [settings] = await reader.select().from(stores).where(eq(stores.slug, input.storeSlug)).limit(1);
  if (!settings || !isPublicSubscription(settings.subscriptionStatus, settings.trialEndsAt)) {
    return { ok: false, error: "The store is not ready for checkout", status: 503 };
  }
  const aggregator = settings.slug === CUSTOMS_SLUG;
  const basketItems: PricedBasketItem[] = [];
  let subtotalCents = 0;

  for (const item of input.items) {
    const [product] = await reader.select().from(products).where(eq(products.id, item.productId)).limit(1);
    if (!product || !product.active) {
      return { ok: false, error: "A product in your bag is no longer available", status: 400 };
    }
    if (product.listingKind === "service") {
      return { ok: false, error: "Services are booked separately and cannot be quoted for delivery", status: 400 };
    }
    if (!aggregator && product.storeId !== settings.id) {
      return { ok: false, error: "A product in your bag is no longer available", status: 400 };
    }
    if (aggregator && product.storeId === settings.id) {
      return { ok: false, error: "A product in your bag is no longer available", status: 400 };
    }
    subtotalCents += unitPriceCents(product, Boolean(input.member)) * item.quantity;
    const variant = await loadVariantShipping(reader, product.id, item.color, item.size);
    basketItems.push({
      productId: product.id,
      quantity: item.quantity,
      product: {
        weightKg: product.weightKg ?? null,
        lengthCm: product.lengthCm ?? null,
        widthCm: product.widthCm ?? null,
        heightCm: product.heightCm ?? null,
        shippingCategory: product.shippingCategory ?? null,
      },
      variant,
    });
  }

  const shopContext = await buildShopQuoteContext(settings);
  const quote = quoteDeliveryOptions({
    shop: shopContext,
    items: basketItems,
    subtotalCents,
    destination: {
      country: settings.country,
      area: input.destination.area ?? "",
      county: input.destination.county ?? "",
      town: input.destination.town ?? "",
      postcode: input.destination.postcode ?? "",
      lat: input.destination.lat ?? null,
      lng: input.destination.lng ?? null,
    },
  });

  return {
    ok: true,
    quote,
    subtotalCents,
    currency: settings.currency === "GBP" ? "GBP" : "KES",
  };
}
