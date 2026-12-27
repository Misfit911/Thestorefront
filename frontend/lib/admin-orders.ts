import { desc, eq } from "drizzle-orm";
import { db } from "@/lib/db/index";
import { orderItems, orders, stores } from "@/lib/db/schema";
import { readPaymentReadiness } from "@/lib/reconcile";
import { readBookingMeta, type BookingMeta } from "@/lib/services";
import type { DeliveryPriceBreakdown, ShippingDimensions } from "@/lib/delivery-pricing";

export type AdminOrderItem = {
  name: string;
  size: string | null;
  color: string | null;
  quantity: number;
  unitPriceCents: number;
};

export type AdminOrder = {
  id: string;
  orderNumber: string;
  status: string;
  statusDetail: string | null;
  paymentMethod: string;
  fullName: string;
  email: string;
  phone: string;
  fulfillment: string;
  area: string | null;
  street: string | null;
  note: string | null;
  pickupAddress: string | null;
  deliveryProvider: string | null;
  deliveryProviderName: string | null;
  pickupLocationId: string | null;
  pickupPointId: string | null;
  pickupPointName: string | null;
  pickupPointAddress: string | null;
  deliveryDestination: string | null;
  deliveryZone: string | null;
  deliveryEstimateLabel: string | null;
  deliveryEstimateMinDate: string | null;
  deliveryEstimateMaxDate: string | null;
  deliveryEstimateMinDays: number | null;
  deliveryEstimateMaxDays: number | null;
  deliveryLat: number | null;
  deliveryLng: number | null;
  deliveryBuilding: string | null;
  deliveryInstructions: string | null;
  vatInclusiveLabel: boolean;
  deliveryService: string | null;
  deliveryRateCardId: string | null;
  deliveryRateCardVersion: number | null;
  deliveryZoneIsRemote: boolean | null;
  deliveryActualWeightKg: number | null;
  deliveryVolumetricWeightKg: number | null;
  deliveryChargeableWeightKg: number | null;
  deliveryDimensions: ShippingDimensions | null;
  deliveryPackagingPreset: string | null;
  deliveryIsEstimated: boolean;
  deliveryPriceBreakdown: DeliveryPriceBreakdown | null;
  parcelActualWeightKg: number | null;
  parcelLengthCm: number | null;
  parcelWidthCm: number | null;
  parcelHeightCm: number | null;
  parcelPackagingPreset: string | null;
  parcelCourier: string | null;
  parcelRecalculatedFeeCents: number | null;
  parcelFeeDiffCents: number | null;
  parcelUpdatedAt: string | null;
  subtotalCents: number;
  deliveryFeeCents: number;
  totalCents: number;
  stripePaymentIntentId: string | null;
  mpesaCheckoutRequestId: string | null;
  mpesaReceipt: string | null;
  createdAt: string;
  storeName: string;
  currency: "KES" | "GBP";
  orderKind: "product" | "service";
  bookingMeta: BookingMeta | null;
  items: AdminOrderItem[];
};

export async function listAdminOrders(storeId?: string | null): Promise<AdminOrder[]> {
  const [orderRows, itemRows, storeRows] = await Promise.all([
    storeId ? db.select().from(orders).where(eq(orders.storeId, storeId)).orderBy(desc(orders.createdAt)) : db.select().from(orders).orderBy(desc(orders.createdAt)),
    db.select().from(orderItems),
    db.select({ id: stores.id, companyName: stores.companyName, currency: stores.currency }).from(stores),
  ]);
  const names = new Map(storeRows.map((store) => [store.id, store.companyName]));
  const currencies = new Map(storeRows.map((store) => [store.id, store.currency === "GBP" ? "GBP" as const : "KES" as const]));
  return orderRows.map((order) => ({
    id: order.id,
    orderNumber: order.orderNumber,
    status: order.status,
    statusDetail: order.statusDetail,
    paymentMethod: order.paymentMethod,
    fullName: order.fullName,
    email: order.email,
    phone: order.phone,
    fulfillment: order.fulfillment,
    area: order.area,
    street: order.street,
    note: order.note,
    pickupAddress: order.pickupAddress,
    deliveryProvider: order.deliveryProvider,
    deliveryProviderName: order.deliveryProviderName,
    pickupLocationId: order.pickupLocationId,
    pickupPointId: order.pickupPointId,
    pickupPointName: order.pickupPointName,
    pickupPointAddress: order.pickupPointAddress,
    deliveryDestination: order.deliveryDestination,
    deliveryZone: order.deliveryZone,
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
    deliveryRateCardId: order.deliveryRateCardId ?? null,
    deliveryRateCardVersion: order.deliveryRateCardVersion ?? null,
    deliveryZoneIsRemote: order.deliveryZoneIsRemote ?? null,
    deliveryActualWeightKg: order.deliveryActualWeightKg ?? null,
    deliveryVolumetricWeightKg: order.deliveryVolumetricWeightKg ?? null,
    deliveryChargeableWeightKg: order.deliveryChargeableWeightKg ?? null,
    deliveryDimensions: (order.deliveryDimensions as ShippingDimensions | null) ?? null,
    deliveryPackagingPreset: order.deliveryPackagingPreset ?? null,
    deliveryIsEstimated: Boolean(order.deliveryIsEstimated),
    deliveryPriceBreakdown: (order.deliveryPriceBreakdown as DeliveryPriceBreakdown | null) ?? null,
    parcelActualWeightKg: order.parcelActualWeightKg ?? null,
    parcelLengthCm: order.parcelLengthCm ?? null,
    parcelWidthCm: order.parcelWidthCm ?? null,
    parcelHeightCm: order.parcelHeightCm ?? null,
    parcelPackagingPreset: order.parcelPackagingPreset ?? null,
    parcelCourier: order.parcelCourier ?? null,
    parcelRecalculatedFeeCents: order.parcelRecalculatedFeeCents ?? null,
    parcelFeeDiffCents: order.parcelFeeDiffCents ?? null,
    parcelUpdatedAt: order.parcelUpdatedAt ? order.parcelUpdatedAt.toISOString() : null,
    subtotalCents: order.subtotalCents,
    deliveryFeeCents: order.deliveryFeeCents,
    totalCents: order.totalCents,
    stripePaymentIntentId: order.stripePaymentIntentId,
    mpesaCheckoutRequestId: order.mpesaCheckoutRequestId,
    mpesaReceipt: order.mpesaReceipt,
    createdAt: order.createdAt.toISOString(),
    storeName: names.get(order.storeId) ?? "Store",
    currency: currencies.get(order.storeId) ?? "KES",
    orderKind: order.orderKind === "service" ? "service" : "product",
    bookingMeta: order.orderKind === "service" ? readBookingMeta(order.bookingMeta) : null,
    items: itemRows
      .filter((item) => item.orderId === order.id)
      .map((item) => ({
        name: item.name,
        size: item.size,
        color: item.color,
        quantity: item.quantity,
        unitPriceCents: item.unitPriceCents,
      })),
  }));
}

export function paymentReadiness() {
  return readPaymentReadiness(process.env as Record<string, string | undefined>);
}
