import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/index";
import { orderItems, orders, products, productColors, productImages, productSizes, stores } from "@/lib/db/schema";
import { ensureStock, releaseStock, takeStock } from "@/lib/inventory";
import { recordLowStock, recordNewOrder } from "@/lib/alerts";
import { sendOrderPush } from "@/lib/alerts";
import { sendBookingStatusEmail, sendOrderReceipt, sendOrderStatusEmail, sendPlacedOrderNotification } from "@/lib/email";
import { shillingsFromCents } from "@/lib/money";
import { buildShopQuoteContext, loadVariantShipping } from "@/lib/delivery-quote-server";
import {
  quoteDeliveryOptions,
  type DeliveryPriceBreakdown,
  type PricedBasketItem,
  type ShippingDimensions,
} from "@/lib/delivery-pricing";
import { resolveOrderFulfillment } from "@/lib/delivery-providers";
import { pickupLines, shopLocationText } from "@/lib/place";
import { unitPriceCents } from "@/lib/pricing";
import { mpesaOutcome, stkQuery } from "@/lib/mpesa";
import { nextStatuses } from "@/lib/order-status";
import { normalizeShopPhone } from "@/lib/phone";
import { decideMpesa, decideStripe, type StripeView } from "@/lib/reconcile";
import { getStripe } from "@/lib/stripe";
import { mpesaAccount } from "@/lib/shop-methods";
import {
  bookingStatusLabel,
  mapBookingActionToOrderStatus,
  nextBookingActions,
  readBookingMeta,
  type BookingStatus,
} from "@/lib/services";
import { CUSTOMS_SLUG, isPublicSubscription } from "@/lib/stores";
import type { CheckoutInput } from "@/lib/validators";
import type { OrderReceipt } from "@/lib/types";

export class OrderError extends Error {
  status: number;
  constructor(message: string, status = 400) {
    super(message);
    this.status = status;
  }
}

function orderNumber() {
  const date = new Date();
  const ymd = date.toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `CK-${ymd}-${suffix}`;
}

type DbReader = typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0];

async function settingsRow(slug: string, reader: DbReader = db) {
  const [row] = await reader.select().from(stores).where(eq(stores.slug, slug)).limit(1);
  if (!row || !isPublicSubscription(row.subscriptionStatus, row.trialEndsAt)) throw new OrderError("The store is not ready for checkout", 503);
  return row;
}

export async function priceCheckout(input: CheckoutInput, member = false, reader: DbReader = db) {
  const settings = await settingsRow(input.storeSlug, reader);
  const phone = normalizeShopPhone(input.phone, settings.country);
  if (!phone) throw new OrderError(settings.country === "GB" ? "Enter a valid UK phone number" : "Enter a valid Kenyan phone number");
  const aggregator = settings.slug === CUSTOMS_SLUG;
  const lines = [];
  const basketShipping: PricedBasketItem[] = [];
  const stops: { name: string; location: string; email: string }[] = [];
  const ownerMap = new Map<string, typeof settings>();
  for (const item of input.items) {
    const [product] = await reader.select().from(products).where(eq(products.id, item.productId));
    if (!product || !product.active) throw new OrderError("A product in your bag is no longer available");
    if (product.listingKind === "service") {
      throw new OrderError("Services are booked separately and cannot be checked out");
    }
    let owner = settings;
    if (aggregator) {
      if (product.storeId === settings.id) throw new OrderError("A product in your bag is no longer available");
      const [shop] = await reader.select().from(stores).where(eq(stores.id, product.storeId)).limit(1);
      if (!shop || !isPublicSubscription(shop.subscriptionStatus, shop.trialEndsAt)) throw new OrderError("A product in your bag is no longer available");
      owner = shop;
    } else if (product.storeId !== settings.id) {
      throw new OrderError("A product in your bag is no longer available");
    }
    ownerMap.set(owner.id, owner);
    stops.push({ name: owner.companyName, location: shopLocationText(owner), email: owner.email });
    const sizes = await reader.select().from(productSizes).where(eq(productSizes.productId, product.id));
    const colors = await reader.select().from(productColors).where(eq(productColors.productId, product.id));
    if (sizes.length > 0) {
      const size = sizes.find((entry) => entry.label === item.size);
      if (!size) throw new OrderError(`Choose a size for ${product.name}`);
    }
    if (colors.length > 0 && !colors.some((entry) => entry.name === item.color)) {
      throw new OrderError(`Choose a colour for ${product.name}`);
    }
    const images = await reader.select().from(productImages).where(eq(productImages.productId, product.id));
    const color = colors.find((entry) => entry.name === item.color);
    const image = images.find((entry) => color && entry.colorId === color.id)?.image ?? images[0]?.image ?? "";
    lines.push({
      productId: product.id,
      name: product.name,
      subtitle: product.subtitle,
      size: item.size,
      color: item.color,
      unitPriceCents: unitPriceCents(product, member),
      quantity: item.quantity,
      image,
    });
    const variant = await loadVariantShipping(reader, product.id, item.color, item.size);
    basketShipping.push({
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
  const subtotalCents = lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
  const legacyPickupText = pickupLines(stops, aggregator).join("\n");
  const shopQuoteCtx = input.fulfillment === "delivery" ? await buildShopQuoteContext(settings) : null;
  const requestedDeliveryProvider = (input.deliveryProvider ?? "").trim();
  const hasManualCatalogue = Boolean(shopQuoteCtx?.usesCatalogueProviders);
  const autoCardMatchesRequested =
    Boolean(shopQuoteCtx) &&
    requestedDeliveryProvider.length > 0 &&
    (shopQuoteCtx?.rateCards ?? []).some(
      (card) => card.providerId.trim().toLowerCase() === requestedDeliveryProvider.toLowerCase(),
    );

  const resolved = resolveOrderFulfillment({
    store: {
      country: settings.country,
      timezone: settings.timezone,
      location: settings.location,
      pickupAddress: settings.pickupAddress,
      deliveryEnabled: settings.deliveryEnabled,
      pickupEnabled: settings.pickupEnabled,
      mtaaniEnabled: settings.mtaaniEnabled,
      deliveryFeeCents: settings.deliveryFeeCents,
      freeDeliveryThresholdCents: settings.freeDeliveryThresholdCents,
      deliveryProviders: settings.deliveryProviders,
      pickupLocations: settings.pickupLocations,
      mtaaniPoints: settings.mtaaniPoints,
      deliveryEstimateConfig: settings.deliveryEstimateConfig,
      vatInclusiveLabel: settings.vatInclusiveLabel,
    },
    ownerEstimateConfigs: [...ownerMap.values()].map((owner) => ({
      config: owner.deliveryEstimateConfig,
      timezone: owner.timezone,
    })),
    subtotalCents,
    request: {
      fulfillment: input.fulfillment,
      deliveryProvider: !hasManualCatalogue && autoCardMatchesRequested ? "" : input.deliveryProvider,
      pickupLocationId: input.pickupLocationId,
      pickupPointId: input.pickupPointId,
      area: input.area,
      street: input.street,
      building: input.building,
      instructions: input.instructions,
      lat: input.lat ?? null,
      lng: input.lng ?? null,
    },
    legacyPickupText,
  });
  if (!resolved.ok) {
    throw new OrderError(resolved.message, resolved.status ?? 400);
  }
  const fulfillment = resolved.value;
  let deliveryFeeCents = fulfillment.deliveryFeeCents;
  let deliverySnapshot: {
    deliveryService: string | null;
    deliveryRateCardId: string | null;
    deliveryRateCardVersion: number | null;
    deliveryZoneCardId: string | null;
    deliveryZoneIsRemote: boolean | null;
    deliveryActualWeightKg: number | null;
    deliveryVolumetricWeightKg: number | null;
    deliveryChargeableWeightKg: number | null;
    deliveryDimensions: ShippingDimensions | null;
    deliveryPackagingPreset: string | null;
    deliveryIsEstimated: boolean;
    deliveryPriceBreakdown: DeliveryPriceBreakdown | null;
    zoneOverride: string | null;
    estimateLabelOverride: string | null;
    minDateOverride: string | null;
    maxDateOverride: string | null;
    minDaysOverride: number | null;
    maxDaysOverride: number | null;
  } = {
    deliveryService: null,
    deliveryRateCardId: null,
    deliveryRateCardVersion: null,
    deliveryZoneCardId: null,
    deliveryZoneIsRemote: null,
    deliveryActualWeightKg: null,
    deliveryVolumetricWeightKg: null,
    deliveryChargeableWeightKg: null,
    deliveryDimensions: null,
    deliveryPackagingPreset: null,
    deliveryIsEstimated: false,
    deliveryPriceBreakdown: null,
    zoneOverride: null,
    estimateLabelOverride: null,
    minDateOverride: null,
    maxDateOverride: null,
    minDaysOverride: null,
    maxDaysOverride: null,
  };

  if (fulfillment.method === "delivery" && shopQuoteCtx) {
    const quote = quoteDeliveryOptions({
      shop: shopQuoteCtx,
      items: basketShipping,
      subtotalCents,
      destination: {
        country: settings.country,
        area: input.area,
        county: input.county,
        town: input.town,
        postcode: input.postcode,
        lat: input.lat ?? null,
        lng: input.lng ?? null,
      },
    });
    if (quote.unavailable || quote.options.length === 0) {
      throw new OrderError(quote.message ?? "Delivery quote unavailable", 400);
    }
    const wantedProvider = (input.deliveryProvider || "").trim().toLowerCase();
    const wantedService = (input.deliveryService || "").trim().toLowerCase();
    const chosen =
      quote.options.find(
        (opt) =>
          (!wantedProvider || opt.providerId.toLowerCase() === wantedProvider) &&
          (!wantedService || opt.service.toLowerCase() === wantedService),
      ) ??
      (wantedProvider
        ? quote.options.find((opt) => opt.providerId.toLowerCase() === wantedProvider)
        : undefined) ??
      (shopQuoteCtx.usesCatalogueProviders ? null : quote.options[0]);
    if (!chosen) {
      throw new OrderError("Selected delivery service is not available for this basket or destination", 400);
    }
    deliveryFeeCents = chosen.feeCents;
    fulfillment.deliveryProviderId = chosen.providerId || fulfillment.deliveryProviderId;
    fulfillment.deliveryProviderName = chosen.providerName || fulfillment.deliveryProviderName;
    deliverySnapshot = {
      deliveryService: chosen.service,
      deliveryRateCardId: chosen.rateCardId,
      deliveryRateCardVersion: chosen.rateCardVersion,
      deliveryZoneCardId: chosen.zoneCardId,
      deliveryZoneIsRemote: chosen.isRemote,
      deliveryActualWeightKg: chosen.actualWeightKg,
      deliveryVolumetricWeightKg: chosen.volumetricWeightKg,
      deliveryChargeableWeightKg: chosen.chargeableWeightKg,
      deliveryDimensions: chosen.dimensions,
      deliveryPackagingPreset: chosen.packagingPreset,
      deliveryIsEstimated: chosen.isEstimated,
      deliveryPriceBreakdown: chosen.breakdown,
      zoneOverride: chosen.zone,
      estimateLabelOverride: chosen.estimateLabel,
      minDateOverride: chosen.minDate,
      maxDateOverride: chosen.maxDate,
      minDaysOverride: chosen.minDays,
      maxDaysOverride: chosen.maxDays,
    };
  }

  const notifyEmails = [
    ...new Set(
      [settings.email, ...(aggregator ? stops.map((stop) => stop.email) : [])]
        .map((email) => email.trim())
        .filter(Boolean),
    ),
  ];
  return {
    settings,
    lines,
    subtotalCents,
    deliveryFeeCents,
    totalCents: subtotalCents + deliveryFeeCents,
    vatInclusiveLabel: Boolean(settings.vatInclusiveLabel),
    phone,
    pickupText: legacyPickupText,
    notifyEmails,
    fulfillment,
    deliverySnapshot,
  };
}

export async function createPendingOrder(input: CheckoutInput, paymentMethod: "card" | "mpesa", member = false) {
  const id = crypto.randomUUID();
  const number = orderNumber();
  const settingsId = await db.transaction(async (tx) => {
    const priced = await priceCheckout(input, member, tx);
    const available = await ensureStock(
      tx,
      priced.lines.map((line) => ({
        productId: line.productId,
        name: line.name,
        color: line.color,
        size: line.size,
        quantity: line.quantity,
      })),
    );
    if (!available.ok) throw new OrderError(available.message);
    const f = priced.fulfillment;
    await tx.insert(orders).values({
      id,
      storeId: priced.settings.id,
      orderNumber: number,
      status: "pending",
      paymentMethod,
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: priced.phone,
      fulfillment: f.method,
      area: f.area,
      street: f.street,
      note: input.note || null,
      pickupAddress: f.pickupAddress,
      deliveryProvider: f.deliveryProviderId,
      deliveryProviderName: f.deliveryProviderName,
      pickupLocationId: f.pickupLocationId,
      pickupPointId: f.pickupPointId,
      pickupPointName: f.pickupPointName,
      pickupPointAddress: f.pickupPointAddress,
      deliveryDestination: f.destination,
      deliveryZone: priced.deliverySnapshot.zoneOverride ?? f.zone,
      deliveryEstimateLabel: priced.deliverySnapshot.estimateLabelOverride ?? f.estimateLabel,
      deliveryEstimateMinDate: priced.deliverySnapshot.minDateOverride ?? f.estimateMinDate,
      deliveryEstimateMaxDate: priced.deliverySnapshot.maxDateOverride ?? f.estimateMaxDate,
      deliveryEstimateMinDays: priced.deliverySnapshot.minDaysOverride ?? f.estimateMinDays,
      deliveryEstimateMaxDays: priced.deliverySnapshot.maxDaysOverride ?? f.estimateMaxDays,
      deliveryLat: f.lat,
      deliveryLng: f.lng,
      deliveryBuilding: f.building,
      deliveryInstructions: f.instructions,
      vatInclusiveLabel: priced.vatInclusiveLabel,
      deliveryService: priced.deliverySnapshot.deliveryService,
      deliveryRateCardId: priced.deliverySnapshot.deliveryRateCardId,
      deliveryRateCardVersion: priced.deliverySnapshot.deliveryRateCardVersion,
      deliveryZoneCardId: priced.deliverySnapshot.deliveryZoneCardId,
      deliveryZoneIsRemote: priced.deliverySnapshot.deliveryZoneIsRemote,
      deliveryActualWeightKg: priced.deliverySnapshot.deliveryActualWeightKg,
      deliveryVolumetricWeightKg: priced.deliverySnapshot.deliveryVolumetricWeightKg,
      deliveryChargeableWeightKg: priced.deliverySnapshot.deliveryChargeableWeightKg,
      deliveryDimensions: priced.deliverySnapshot.deliveryDimensions,
      deliveryPackagingPreset: priced.deliverySnapshot.deliveryPackagingPreset,
      deliveryIsEstimated: priced.deliverySnapshot.deliveryIsEstimated,
      deliveryPriceBreakdown: priced.deliverySnapshot.deliveryPriceBreakdown,
      subtotalCents: priced.subtotalCents,
      deliveryFeeCents: priced.deliveryFeeCents,
      totalCents: priced.totalCents,
      inventoryHeld: false,
    });
    await tx.insert(orderItems).values(
      priced.lines.map((line) => ({
        id: crypto.randomUUID(),
        orderId: id,
        productId: line.productId,
        name: line.name,
        subtitle: line.subtitle,
        size: line.size,
        color: line.color,
        unitPriceCents: line.unitPriceCents,
        quantity: line.quantity,
        image: line.image,
      })),
    );
    return priced.settings.id;
  });
  const order = await getOrder(id);
  if (!order) throw new OrderError("The order could not be created", 500);
  try {
    await recordNewOrder(settingsId, id, number);
  } catch (error) {
    console.error("Order notification failed", error);
  }
  return order;
}

export async function createPlacedOrder(input: CheckoutInput, member = false) {
  const id = crypto.randomUUID();
  const number = orderNumber();
  const meta = await db.transaction(async (tx) => {
    const priced = await priceCheckout(input, member, tx);
    const available = await ensureStock(
      tx,
      priced.lines.map((line) => ({
        productId: line.productId,
        name: line.name,
        color: line.color,
        size: line.size,
        quantity: line.quantity,
      })),
    );
    if (!available.ok) throw new OrderError(available.message);
    const f = priced.fulfillment;
    await tx.insert(orders).values({
      id,
      storeId: priced.settings.id,
      orderNumber: number,
      status: "placed",
      paymentMethod: "unpaid",
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: priced.phone,
      fulfillment: f.method,
      area: f.area,
      street: f.street,
      note: input.note || null,
      pickupAddress: f.pickupAddress,
      deliveryProvider: f.deliveryProviderId,
      deliveryProviderName: f.deliveryProviderName,
      pickupLocationId: f.pickupLocationId,
      pickupPointId: f.pickupPointId,
      pickupPointName: f.pickupPointName,
      pickupPointAddress: f.pickupPointAddress,
      deliveryDestination: f.destination,
      deliveryZone: priced.deliverySnapshot.zoneOverride ?? f.zone,
      deliveryEstimateLabel: priced.deliverySnapshot.estimateLabelOverride ?? f.estimateLabel,
      deliveryEstimateMinDate: priced.deliverySnapshot.minDateOverride ?? f.estimateMinDate,
      deliveryEstimateMaxDate: priced.deliverySnapshot.maxDateOverride ?? f.estimateMaxDate,
      deliveryEstimateMinDays: priced.deliverySnapshot.minDaysOverride ?? f.estimateMinDays,
      deliveryEstimateMaxDays: priced.deliverySnapshot.maxDaysOverride ?? f.estimateMaxDays,
      deliveryLat: f.lat,
      deliveryLng: f.lng,
      deliveryBuilding: f.building,
      deliveryInstructions: f.instructions,
      vatInclusiveLabel: priced.vatInclusiveLabel,
      deliveryService: priced.deliverySnapshot.deliveryService,
      deliveryRateCardId: priced.deliverySnapshot.deliveryRateCardId,
      deliveryRateCardVersion: priced.deliverySnapshot.deliveryRateCardVersion,
      deliveryZoneCardId: priced.deliverySnapshot.deliveryZoneCardId,
      deliveryZoneIsRemote: priced.deliverySnapshot.deliveryZoneIsRemote,
      deliveryActualWeightKg: priced.deliverySnapshot.deliveryActualWeightKg,
      deliveryVolumetricWeightKg: priced.deliverySnapshot.deliveryVolumetricWeightKg,
      deliveryChargeableWeightKg: priced.deliverySnapshot.deliveryChargeableWeightKg,
      deliveryDimensions: priced.deliverySnapshot.deliveryDimensions,
      deliveryPackagingPreset: priced.deliverySnapshot.deliveryPackagingPreset,
      deliveryIsEstimated: priced.deliverySnapshot.deliveryIsEstimated,
      deliveryPriceBreakdown: priced.deliverySnapshot.deliveryPriceBreakdown,
      subtotalCents: priced.subtotalCents,
      deliveryFeeCents: priced.deliveryFeeCents,
      totalCents: priced.totalCents,
      inventoryHeld: false,
    });
    await tx.insert(orderItems).values(
      priced.lines.map((line) => ({
        id: crypto.randomUUID(),
        orderId: id,
        productId: line.productId,
        name: line.name,
        subtitle: line.subtitle,
        size: line.size,
        color: line.color,
        unitPriceCents: line.unitPriceCents,
        quantity: line.quantity,
        image: line.image,
      })),
    );
    return { storeId: priced.settings.id, notifyEmails: priced.notifyEmails };
  });
  const order = await getOrder(id);
  if (!order) throw new OrderError("The order could not be created", 500);
  try {
    await notifyOrderShops(id, meta.notifyEmails);
    await recordNewOrder(meta.storeId, id, number);
  } catch (error) {
    console.error("Order notification failed", error);
  }
  return order;
}

async function notifyOrderShops(orderId: string, emails: string[]) {
  const order = await getOrder(orderId);
  if (!order) return;
  const [store] = await db.select().from(stores).where(eq(stores.id, order.storeId)).limit(1);
  if (!store) return;
  const receipt = await toReceipt(orderId);
  if (!receipt) return;
  const pickup = order.fulfillment === "pickup" ? order.pickupAddress ?? shopLocationText(store) : store.pickupAddress;
  for (const to of [...new Set(emails.map((email) => email.trim()).filter(Boolean))]) {
    await sendPlacedOrderNotification({ to, storeName: store.companyName, pickupAddress: pickup, receipt });
  }
}

async function paidNotifyEmails(orderId: string) {
  const order = await getOrder(orderId);
  if (!order) return [];
  const [store] = await db.select().from(stores).where(eq(stores.id, order.storeId)).limit(1);
  if (!store) return [];
  const emails = new Set<string>();
  if (store.email.trim()) emails.add(store.email.trim());
  if (store.slug !== CUSTOMS_SLUG) return [...emails];
  const items = await db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
  for (const item of items) {
    if (!item.productId) continue;
    const [product] = await db.select().from(products).where(eq(products.id, item.productId)).limit(1);
    if (!product) continue;
    const [owner] = await db.select().from(stores).where(eq(stores.id, product.storeId)).limit(1);
    if (owner?.email.trim()) emails.add(owner.email.trim());
  }
  return [...emails];
}

export async function getOrder(id: string) {
  const [order] = await db.select().from(orders).where(eq(orders.id, id));
  return order ?? null;
}

export async function getOrderByNumber(orderNumberValue: string) {
  const [order] = await db.select().from(orders).where(eq(orders.orderNumber, orderNumberValue));
  return order ?? null;
}

export async function getOrderByPaymentIntent(paymentIntentId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.stripePaymentIntentId, paymentIntentId));
  return order ?? null;
}

export async function getOrderByCheckoutRequest(checkoutRequestId: string) {
  const [order] = await db.select().from(orders).where(eq(orders.mpesaCheckoutRequestId, checkoutRequestId));
  return order ?? null;
}

async function itemsFor(orderId: string) {
  return db.select().from(orderItems).where(eq(orderItems.orderId, orderId));
}

export async function toReceipt(orderId: string): Promise<OrderReceipt | null> {
  const order = await getOrder(orderId);
  if (!order) return null;
  const items = await itemsFor(order.id);
  const [shop] = await db.select({ currency: stores.currency }).from(stores).where(eq(stores.id, order.storeId)).limit(1);
  return {
    orderId: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    statusDetail: order.statusDetail,
    email: order.email,
    fullName: order.fullName,
    phone: order.phone,
    fulfillment:
      order.fulfillment === "pickup"
        ? "pickup"
        : order.fulfillment === "mtaani"
          ? "mtaani"
          : order.fulfillment === "details"
            ? "details"
            : "delivery",
    area: order.area,
    street: order.street,
    note: order.note,
    pickupAddress: order.pickupAddress,
    deliveryProvider: order.deliveryProvider,
    deliveryProviderName: order.deliveryProviderName,
    pickupPointId: order.pickupPointId,
    pickupPointName: order.pickupPointName,
    pickupPointAddress: order.pickupPointAddress,
    deliveryDestination: order.deliveryDestination,
    deliveryZone: order.deliveryZone === "local" || order.deliveryZone === "major" || order.deliveryZone === "remote" ? order.deliveryZone : null,
    deliveryEstimateLabel: order.deliveryEstimateLabel,
    deliveryEstimateMinDate: order.deliveryEstimateMinDate,
    deliveryEstimateMaxDate: order.deliveryEstimateMaxDate,
    deliveryEstimateMinDays: order.deliveryEstimateMinDays,
    deliveryEstimateMaxDays: order.deliveryEstimateMaxDays,
    deliveryLat: order.deliveryLat,
    deliveryLng: order.deliveryLng,
    deliveryBuilding: order.deliveryBuilding,
    deliveryInstructions: order.deliveryInstructions,
    vatInclusiveLabel: Boolean(order.vatInclusiveLabel),
    deliveryService: order.deliveryService ?? null,
    deliveryRateCardVersion: order.deliveryRateCardVersion ?? null,
    deliveryZoneIsRemote: order.deliveryZoneIsRemote ?? null,
    deliveryActualWeightKg: order.deliveryActualWeightKg ?? null,
    deliveryVolumetricWeightKg: order.deliveryVolumetricWeightKg ?? null,
    deliveryChargeableWeightKg: order.deliveryChargeableWeightKg ?? null,
    deliveryDimensions: (order.deliveryDimensions as ShippingDimensions | null) ?? null,
    deliveryPackagingPreset: order.deliveryPackagingPreset ?? null,
    deliveryIsEstimated: Boolean(order.deliveryIsEstimated),
    deliveryPriceBreakdown: (order.deliveryPriceBreakdown as DeliveryPriceBreakdown | null) ?? null,
    subtotalCents: order.subtotalCents,
    deliveryFeeCents: order.deliveryFeeCents,
    totalCents: order.totalCents,
    paymentMethod: order.paymentMethod,
    mpesaReceipt: order.mpesaReceipt,
    currency: shop?.currency === "GBP" ? "GBP" : "KES",
    orderKind: order.orderKind === "service" ? "service" : "product",
    bookingMeta: order.orderKind === "service" ? readBookingMeta(order.bookingMeta) : null,
    createdAt: order.createdAt.toISOString(),
    items: items.map((item) => ({
      name: item.name,
      subtitle: item.subtitle,
      size: item.size,
      color: item.color,
      quantity: item.quantity,
      unitPriceCents: item.unitPriceCents,
      image: item.image,
    })),
  };
}

export function emailMatches(orderEmail: string, email: string) {
  return orderEmail.toLowerCase() === email.trim().toLowerCase();
}

export async function markPaid(orderId: string, extra: { mpesaReceipt?: string | null; stripePaymentIntentId?: string }) {
  let held: { storeId: string; items: { productId: string | null; name: string }[]; zeroed: { productId: string; colorName: string; sizeLabel: string; quantity: number }[] } | null;
  try {
    held = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!current || current.status !== "pending") return null;
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    const demand = items.flatMap((item) =>
      item.productId
        ? [{ productId: item.productId, name: item.name, color: item.color, size: item.size, quantity: item.quantity }]
        : [],
    );
    let inventoryHeld = current.inventoryHeld;
    let zeroed: { productId: string; colorName: string; sizeLabel: string; quantity: number }[] = [];
    if (!current.inventoryHeld) {
      const available = await ensureStock(tx, demand);
      if (!available.ok) throw new OrderError(available.message);
      const reserved = await takeStock(tx, demand);
      if (!reserved.ok) throw new OrderError(reserved.message);
      inventoryHeld = true;
      zeroed = reserved.zeroed;
    }
    await tx
      .update(orders)
      .set({
        status: current.paymentMethod === "card" ? "received" : "paid",
        statusDetail: null,
        inventoryHeld,
        ...(extra.mpesaReceipt ? { mpesaReceipt: extra.mpesaReceipt } : {}),
        ...(extra.stripePaymentIntentId ? { stripePaymentIntentId: extra.stripePaymentIntentId } : {}),
      })
      .where(eq(orders.id, orderId));
    return { storeId: current.storeId, items, zeroed };
  });
  } catch (error) {
    if (error instanceof OrderError) {
      await markPaidWithoutStock(orderId, error.message, extra);
      return;
    }
    throw error;
  }
  if (!held) return;
  try {
    const receipt = await toReceipt(orderId);
    if (receipt) await sendOrderReceipt(receipt);
    await notifyOrderShops(orderId, await paidNotifyEmails(orderId));
    for (const row of held.zeroed) {
      const line = held.items.find((item) => item.productId === row.productId);
      await recordLowStock(held.storeId, row.productId, row.colorName, row.sizeLabel, line?.name ?? "A product", row.quantity);
    }
  } catch (error) {
    console.error("Receipt email failed", error);
  }
}

async function markPaidWithoutStock(orderId: string, detail: string, extra: { mpesaReceipt?: string | null; stripePaymentIntentId?: string }) {
  const current = await getOrder(orderId);
  const updated = await db
    .update(orders)
    .set({
      status: current?.paymentMethod === "card" ? "received" : "paid",
      statusDetail: detail.slice(0, 300),
      inventoryHeld: false,
      ...(extra.mpesaReceipt ? { mpesaReceipt: extra.mpesaReceipt } : {}),
      ...(extra.stripePaymentIntentId ? { stripePaymentIntentId: extra.stripePaymentIntentId } : {}),
    })
    .where(and(eq(orders.id, orderId), eq(orders.status, "pending")))
    .returning({ id: orders.id });
  if (updated.length === 0) return;
  try {
    const receipt = await toReceipt(orderId);
    if (receipt) await sendOrderReceipt(receipt);
    await notifyOrderShops(orderId, await paidNotifyEmails(orderId));
  } catch (error) {
    console.error("Receipt email failed", error);
  }
}

export async function markFailed(orderId: string, detail: string) {
  await db.transaction(async (tx) => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!current || current.status !== "pending") return;
    if (current.inventoryHeld) {
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
      await releaseStock(tx, items);
    }
    await tx
      .update(orders)
      .set({ status: "failed", statusDetail: detail.slice(0, 300), inventoryHeld: false })
      .where(eq(orders.id, orderId));
  });
}

export async function cancelPending(orderId: string, email: string) {
  const order = await getOrder(orderId);
  if (!order || !emailMatches(order.email, email)) throw new OrderError("Order not found", 404);
  if (order.status !== "pending") return order;
  await db.transaction(async (tx) => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!current || current.status !== "pending") return;
    if (current.inventoryHeld) {
      const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
      await releaseStock(tx, items);
    }
    await tx
      .update(orders)
      .set({ status: "cancelled", statusDetail: "Replaced before payment", inventoryHeld: false })
      .where(eq(orders.id, orderId));
  });
  return getOrder(orderId);
}

async function notePending(orderId: string, detail: string) {
  await db
    .update(orders)
    .set({ statusDetail: detail.slice(0, 300) })
    .where(and(eq(orders.id, orderId), eq(orders.status, "pending")));
}

export function stripeViewOf(intent: {
  id: string;
  status: string;
  amount: number;
  currency: string;
  metadata?: { orderId?: string } | null;
}): StripeView {
  return {
    id: intent.id,
    status: intent.status,
    amount: intent.amount,
    currency: intent.currency,
    metadataOrderId: intent.metadata?.orderId ?? null,
  };
}

export async function applyStripePayment(orderId: string, intent: StripeView) {
  const order = await getOrder(orderId);
  if (!order) return { action: "skip" as const, detail: "Order not found", orderNumber: "" };
  const decision = decideStripe({ id: order.id, totalCents: order.totalCents, status: order.status }, intent);
  if (decision.action === "mark_paid") await markPaid(order.id, { stripePaymentIntentId: intent.id });
  else if (decision.action === "mark_failed") await markFailed(order.id, decision.detail);
  else if (decision.action === "mismatch" || decision.action === "pending") await notePending(order.id, decision.detail);
  return { ...decision, orderNumber: order.orderNumber };
}

export async function applyMpesaPayment(orderId: string, outcome: { state: "paid" | "failed" | "pending"; description: string }) {
  const order = await getOrder(orderId);
  if (!order) return { action: "skip" as const, detail: "Order not found", orderNumber: "" };
  const decision = decideMpesa(order.status, outcome);
  if (decision.action === "mark_paid") await markPaid(order.id, { mpesaReceipt: order.mpesaReceipt });
  else if (decision.action === "mark_failed") await markFailed(order.id, decision.detail);
  else if (decision.action === "pending" && outcome.description) await notePending(order.id, decision.detail);
  return { ...decision, orderNumber: order.orderNumber };
}

export async function confirmStripeOrder(orderId: string) {
  const order = await getOrder(orderId);
  if (!order || !order.stripePaymentIntentId) throw new OrderError("Order not found", 404);
  if (order.status !== "pending") return order;
  const [shop] = await db.select().from(stores).where(eq(stores.id, order.storeId)).limit(1);
  const secret = shop?.stripeSecretKey?.trim() || undefined;
  const stripe = getStripe(secret);
  const intent = await stripe.paymentIntents.retrieve(order.stripePaymentIntentId);
  await applyStripePayment(order.id, stripeViewOf(intent));
  return getOrder(order.id);
}

export async function syncMpesaOrder(orderId: string) {
  const order = await getOrder(orderId);
  if (!order) throw new OrderError("Order not found", 404);
  if (order.status !== "pending" || !order.mpesaCheckoutRequestId) return order;
  try {
    const [shop] = await db.select().from(stores).where(eq(stores.id, order.storeId)).limit(1);
    const account = shop ? mpesaAccount(shop) : null;
    const result = await stkQuery(order.mpesaCheckoutRequestId, account);
    await applyMpesaPayment(order.id, mpesaOutcome(result));
  } catch (error) {
    console.error("M-Pesa status check failed", error);
  }
  return getOrder(order.id);
}

export async function updateOrderStatus(orderId: string, next: string) {
  const notice = await db.transaction(async (tx) => {
    const [current] = await tx.select().from(orders).where(eq(orders.id, orderId)).for("update");
    if (!current) throw new OrderError("Order not found", 404);
    if (current.orderKind === "service") {
      const currentBooking = readBookingMeta(current.bookingMeta);
      const allowed = nextBookingActions(current.status, currentBooking?.bookingStatus);
      const normalizedAction: BookingStatus | null =
        next === "accepted" || next === "received"
          ? "accepted"
          : next === "rejected"
            ? "rejected"
            : next === "cancelled"
              ? "cancelled"
              : next === "completed"
                ? "completed"
                : null;
      if (!normalizedAction || !allowed.includes(normalizedAction)) {
        throw new OrderError("That booking status change is not available");
      }
      const mapped = mapBookingActionToOrderStatus(normalizedAction);
      const updatedBooking = {
        ...(currentBooking ?? {
          serviceId: "",
          serviceName: "Service",
          preferredDate: "",
          preferredTime: "",
          specialRequests: "",
          intakeAnswers: [],
          estimateCents: null,
          currency: "GBP" as const,
        }),
        bookingStatus: mapped.bookingStatus,
        decidedAt: new Date().toISOString(),
      };
      await tx
        .update(orders)
        .set({
          status: mapped.orderStatus,
          statusDetail: mapped.statusDetail,
          bookingMeta: updatedBooking,
          inventoryHeld: false,
        })
        .where(eq(orders.id, orderId));
      return {
        isBooking: true as const,
        bookingStatus: mapped.bookingStatus,
        serviceName: updatedBooking.serviceName,
        preferredDate: updatedBooking.preferredDate,
        preferredTime: updatedBooking.preferredTime,
        storeId: current.storeId,
        email: current.email,
        fullName: current.fullName,
        orderNumber: current.orderNumber,
        fulfillment: current.fulfillment,
        totalCents: current.totalCents,
        items: [],
        zeroed: [],
      };
    }
    if (!nextStatuses(current.status, current.fulfillment).includes(next)) {
      throw new OrderError("That status change is not available");
    }
    const items = await tx.select().from(orderItems).where(eq(orderItems.orderId, orderId));
    let inventoryHeld = current.inventoryHeld;
    let zeroed: { productId: string; colorName: string; sizeLabel: string; quantity: number }[] = [];
    if (next === "cancelled" && current.inventoryHeld) {
      await releaseStock(tx, items);
      inventoryHeld = false;
    }
    if (next === "received" && !current.inventoryHeld) {
      const demand = items.flatMap((item) =>
        item.productId
          ? [{ productId: item.productId, name: item.name, color: item.color, size: item.size, quantity: item.quantity }]
          : [],
      );
      const reserved = await takeStock(tx, demand);
      if (!reserved.ok) throw new OrderError(reserved.message);
      inventoryHeld = true;
      zeroed = reserved.zeroed;
    }
    await tx
      .update(orders)
      .set({
        status: next,
        statusDetail: null,
        inventoryHeld,
      })
      .where(eq(orders.id, orderId));
    return {
      isBooking: false as const,
      storeId: current.storeId,
      email: current.email,
      fullName: current.fullName,
      orderNumber: current.orderNumber,
      fulfillment: current.fulfillment,
      totalCents: current.totalCents,
      items,
      zeroed,
    };
  });
  if (notice.isBooking) {
    const [shop] = await db
      .select({ companyName: stores.companyName, plan: stores.plan, slug: stores.slug })
      .from(stores)
      .where(eq(stores.id, notice.storeId))
      .limit(1);
    if (shop?.plan === "link") return;
    await sendBookingStatusEmail({
      to: notice.email,
      fullName: notice.fullName,
      orderNumber: notice.orderNumber,
      bookingStatus: notice.bookingStatus,
      serviceName: notice.serviceName,
      preferredDate: notice.preferredDate,
      preferredTime: notice.preferredTime,
      storeName: shop?.companyName,
    });
    await sendOrderPush(orderId, {
      title: "Booking update",
      body: `${notice.orderNumber} is now ${bookingStatusLabel(notice.bookingStatus).toLowerCase()}`,
      url: shop?.slug ? `/${shop.slug}` : "/",
      storeId: notice.storeId,
    }).catch((error) => console.error("Booking push failed", error));
    return;
  }
  try {
    for (const row of notice.zeroed) {
      const line = notice.items.find((item) => item.productId === row.productId);
      await recordLowStock(notice.storeId, row.productId, row.colorName, row.sizeLabel, line?.name ?? "A product", row.quantity);
    }
  } catch (error) {
    console.error("Sold-out alert failed", error);
  }
  const [shop] = await db.select({ plan: stores.plan, slug: stores.slug, currency: stores.currency }).from(stores).where(eq(stores.id, notice.storeId)).limit(1);
  if (shop?.plan === "link") return;
  await sendOrderStatusEmail({
    to: notice.email,
    fullName: notice.fullName,
    orderNumber: notice.orderNumber,
    status: next,
    fulfillment: notice.fulfillment,
    totalCents: notice.totalCents,
    currency: shop?.currency === "GBP" ? "GBP" : "KES",
  });
  await sendOrderPush(orderId, {
    title: "Order update",
    body: `${notice.orderNumber} is now ${next.replaceAll("_", " ")}`,
    url: shop?.slug ? `/${shop.slug}` : "/",
    storeId: notice.storeId,
  }).catch((error) => console.error("Order push failed", error));
}

export function mpesaAmount(totalCents: number) {
  return shillingsFromCents(totalCents);
}
