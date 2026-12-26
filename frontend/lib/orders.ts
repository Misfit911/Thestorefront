import { and, eq } from "drizzle-orm";
import { db } from "@/lib/db/index";
import { orderItems, orders, products, productColors, productImages, productSizes, stores } from "@/lib/db/schema";
import { ensureStock, releaseStock, takeStock } from "@/lib/inventory";
import { recordNewOrder, recordSoldOut } from "@/lib/alerts";
import { sendOrderPush } from "@/lib/alerts";
import { sendBookingStatusEmail, sendOrderReceipt, sendOrderStatusEmail, sendPlacedOrderNotification } from "@/lib/email";
import { deliveryFeeFor, shillingsFromCents } from "@/lib/money";
import { combineDeliveryEstimates, estimateDelivery, readDeliveryEstimateConfig, type DeliveryZone } from "@/lib/delivery-estimate";
import { pickupLines, shopLocationText } from "@/lib/place";
import { unitPriceCents } from "@/lib/pricing";
import { mpesaOutcome, stkQuery } from "@/lib/mpesa";
import { nextStatuses } from "@/lib/order-status";
import { normalizeShopPhone } from "@/lib/phone";
import { decideMpesa, decideStripe, type StripeView } from "@/lib/reconcile";
import { getStripe } from "@/lib/stripe";
import { pickupChoices, readProviders } from "@/lib/commerce/fulfilment";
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

async function settingsRow(slug: string) {
  const [row] = await db.select().from(stores).where(eq(stores.slug, slug)).limit(1);
  if (!row || !isPublicSubscription(row.subscriptionStatus, row.trialEndsAt)) throw new OrderError("The store is not ready for checkout", 503);
  return row;
}

export async function priceCheckout(input: CheckoutInput, member = false) {
  const settings = await settingsRow(input.storeSlug);
  const phone = normalizeShopPhone(input.phone, settings.country);
  if (!phone) throw new OrderError(settings.country === "GB" ? "Enter a valid UK phone number" : "Enter a valid Kenyan phone number");
  if (input.fulfillment === "delivery") {
    const providers = readProviders(settings.deliveryProviders);
    if (providers.length > 0 && !providers.some((provider) => provider.id === input.deliveryProvider)) throw new OrderError("Choose a delivery provider");
  }
  if (input.fulfillment === "pickup") {
    const locations = pickupChoices(settings);
    if (locations.length > 0 && !locations.some((location) => location.id === input.pickupLocationId)) throw new OrderError("Choose a pickup location");
  }
  const aggregator = settings.slug === CUSTOMS_SLUG;
  const lines = [];
  const stops: { name: string; location: string; email: string }[] = [];
  const ownerMap = new Map<string, typeof settings>();
  for (const item of input.items) {
    const [product] = await db.select().from(products).where(eq(products.id, item.productId));
    if (!product || !product.active) throw new OrderError("A product in your bag is no longer available");
    if (product.listingKind === "service") {
      throw new OrderError("Services are booked separately and cannot be checked out");
    }
    let owner = settings;
    if (aggregator) {
      if (product.storeId === settings.id) throw new OrderError("A product in your bag is no longer available");
      const [shop] = await db.select().from(stores).where(eq(stores.id, product.storeId)).limit(1);
      if (!shop || !isPublicSubscription(shop.subscriptionStatus, shop.trialEndsAt)) throw new OrderError("A product in your bag is no longer available");
      owner = shop;
    } else if (product.storeId !== settings.id) {
      throw new OrderError("A product in your bag is no longer available");
    }
    ownerMap.set(owner.id, owner);
    stops.push({ name: owner.companyName, location: shopLocationText(owner), email: owner.email });
    const sizes = await db.select().from(productSizes).where(eq(productSizes.productId, product.id));
    const colors = await db.select().from(productColors).where(eq(productColors.productId, product.id));
    if (sizes.length > 0) {
      const size = sizes.find((entry) => entry.label === item.size);
      if (!size) throw new OrderError(`Choose a size for ${product.name}`);
    }
    if (colors.length > 0 && !colors.some((entry) => entry.name === item.color)) {
      throw new OrderError(`Choose a colour for ${product.name}`);
    }
    const images = await db.select().from(productImages).where(eq(productImages.productId, product.id));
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
  }
  const subtotalCents = lines.reduce((sum, line) => sum + line.unitPriceCents * line.quantity, 0);
  const deliveryFeeCents = deliveryFeeFor(subtotalCents, input.fulfillment, settings);
  const destination = input.fulfillment === "pickup" ? null : input.area.trim() || null;
  const estimate =
    input.fulfillment === "pickup"
      ? null
      : combineDeliveryEstimates(
          [...ownerMap.values()].map((owner) =>
            estimateDelivery(readDeliveryEstimateConfig(owner.deliveryEstimateConfig, owner.timezone), destination, new Date(), owner.timezone),
          ),
        );
  const deliveryEstimate =
    estimate && estimate.configured
      ? {
          destination: estimate.destination ?? destination,
          zone: estimate.zone,
          minDate: estimate.minDate,
          maxDate: estimate.maxDate,
          minDays: estimate.minDays,
          maxDays: estimate.maxDays,
        }
      : {
          destination,
          zone: null as DeliveryZone | null,
          minDate: null as string | null,
          maxDate: null as string | null,
          minDays: null as number | null,
          maxDays: null as number | null,
        };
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
    phone,
    pickupText: pickupLines(stops, aggregator).join("\n"),
    notifyEmails,
    deliveryEstimate,
  };
}

export async function createPendingOrder(input: CheckoutInput, paymentMethod: "card" | "mpesa", member = false) {
  const priced = await priceCheckout(input, member);
  const id = crypto.randomUUID();
  const number = orderNumber();
  await db.transaction(async (tx) => {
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
    await tx.insert(orders).values({
      id,
      storeId: priced.settings.id,
      orderNumber: number,
      status: "pending",
      paymentMethod,
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: priced.phone,
      fulfillment: input.fulfillment,
      area: input.fulfillment === "pickup" ? null : input.area,
      street: input.fulfillment === "pickup" ? null : input.street,
      note: input.note || null,
      pickupAddress: input.fulfillment === "pickup" ? input.pickupLocationId || priced.pickupText : null,
      deliveryProvider: input.fulfillment === "delivery" ? input.deliveryProvider || null : null,
      pickupLocationId: input.fulfillment === "pickup" ? input.pickupLocationId || null : null,
      deliveryDestination: priced.deliveryEstimate.destination,
      deliveryZone: priced.deliveryEstimate.zone,
      deliveryEstimateMinDate: priced.deliveryEstimate.minDate,
      deliveryEstimateMaxDate: priced.deliveryEstimate.maxDate,
      deliveryEstimateMinDays: priced.deliveryEstimate.minDays,
      deliveryEstimateMaxDays: priced.deliveryEstimate.maxDays,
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
  });
  const order = await getOrder(id);
  if (!order) throw new OrderError("The order could not be created", 500);
  try {
    await recordNewOrder(priced.settings.id, id, number);
  } catch (error) {
    console.error("Order notification failed", error);
  }
  return order;
}

export async function createPlacedOrder(input: CheckoutInput, member = false) {
  const priced = await priceCheckout(input, member);
  const id = crypto.randomUUID();
  const number = orderNumber();
  await db.transaction(async (tx) => {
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
    await tx.insert(orders).values({
      id,
      storeId: priced.settings.id,
      orderNumber: number,
      status: "placed",
      paymentMethod: "unpaid",
      fullName: input.fullName,
      email: input.email.toLowerCase(),
      phone: priced.phone,
      fulfillment: input.fulfillment,
      area: input.fulfillment === "pickup" ? null : input.area,
      street: input.fulfillment === "pickup" ? null : input.street,
      note: input.note || null,
      pickupAddress: input.fulfillment === "pickup" ? input.pickupLocationId || priced.pickupText : priced.settings.pickupAddress,
      deliveryProvider: input.fulfillment === "delivery" ? input.deliveryProvider || null : null,
      pickupLocationId: input.fulfillment === "pickup" ? input.pickupLocationId || null : null,
      deliveryDestination: priced.deliveryEstimate.destination,
      deliveryZone: priced.deliveryEstimate.zone,
      deliveryEstimateMinDate: priced.deliveryEstimate.minDate,
      deliveryEstimateMaxDate: priced.deliveryEstimate.maxDate,
      deliveryEstimateMinDays: priced.deliveryEstimate.minDays,
      deliveryEstimateMaxDays: priced.deliveryEstimate.maxDays,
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
  });
  const order = await getOrder(id);
  if (!order) throw new OrderError("The order could not be created", 500);
  try {
    await notifyOrderShops(id, priced.notifyEmails);
    await recordNewOrder(priced.settings.id, id, number);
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

async function customsNotifyEmails(orderId: string) {
  const order = await getOrder(orderId);
  if (!order) return [];
  const [store] = await db.select().from(stores).where(eq(stores.id, order.storeId)).limit(1);
  if (!store || store.slug !== CUSTOMS_SLUG) return [];
  const emails = new Set<string>();
  if (store.email.trim()) emails.add(store.email.trim());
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
    fulfillment: order.fulfillment === "pickup" ? "pickup" : "delivery",
    area: order.area,
    street: order.street,
    note: order.note,
    pickupAddress: order.pickupAddress,
    deliveryDestination: order.deliveryDestination,
    deliveryZone: order.deliveryZone === "local" || order.deliveryZone === "major" || order.deliveryZone === "remote" ? order.deliveryZone : null,
    deliveryEstimateMinDate: order.deliveryEstimateMinDate,
    deliveryEstimateMaxDate: order.deliveryEstimateMaxDate,
    deliveryEstimateMinDays: order.deliveryEstimateMinDays,
    deliveryEstimateMaxDays: order.deliveryEstimateMaxDays,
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
  let held: { storeId: string; items: { productId: string | null; name: string }[]; zeroed: { productId: string; colorName: string; sizeLabel: string }[] } | null;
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
    let zeroed: { productId: string; colorName: string; sizeLabel: string }[] = [];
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
        status: "paid",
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
    await notifyOrderShops(orderId, await customsNotifyEmails(orderId));
    for (const row of held.zeroed) {
      const line = held.items.find((item) => item.productId === row.productId);
      await recordSoldOut(held.storeId, row.productId, row.colorName, row.sizeLabel, line?.name ?? "A product");
    }
  } catch (error) {
    console.error("Receipt email failed", error);
  }
}

async function markPaidWithoutStock(orderId: string, detail: string, extra: { mpesaReceipt?: string | null; stripePaymentIntentId?: string }) {
  const updated = await db
    .update(orders)
    .set({
      status: "paid",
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
  const stripe = getStripe(shop?.stripeSecretKey || undefined);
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
    let zeroed: { productId: string; colorName: string; sizeLabel: string }[] = [];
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
      await recordSoldOut(notice.storeId, row.productId, row.colorName, row.sizeLabel, line?.name ?? "A product");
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
