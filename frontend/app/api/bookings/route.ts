import { and, eq, sql } from "drizzle-orm";
import { z } from "zod";
import { recordNewOrder } from "@/lib/alerts";
import { db } from "@/lib/db";
import { orderItems, orders, productImages, products, stores } from "@/lib/db/schema";
import { sendBookingNotificationEmail, sendBookingSubmittedEmail } from "@/lib/email";
import { normalizeShopPhone } from "@/lib/phone";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import {
  defaultServiceIntakeFields,
  formatServiceAttributeValue,
  readServiceMeta,
  validateServiceIntakeAnswers,
  type BookingIntakeAnswer,
  type BookingMeta,
} from "@/lib/services";
import { CUSTOMS_SLUG, isPublicSubscription } from "@/lib/stores";

export const runtime = "nodejs";

const bookingSchema = z.object({
  storeSlug: z.string().trim().min(2).max(40),
  serviceId: z.string().trim().min(1).max(80),
  preferredDate: z.string().trim().regex(/^\d{4}-\d{2}-\d{2}$/, "Choose a preferred date"),
  preferredTime: z.string().trim().regex(/^\d{2}:\d{2}$/, "Choose a preferred time"),
  fullName: z.string().trim().min(2, "Enter your full name").max(120),
  phone: z.string().trim().min(6, "Enter a valid phone number").max(40),
  email: z.string().trim().email("Enter a valid email address").max(200),
  specialRequests: z.string().trim().max(2000).optional().default(""),
  intakeAnswers: z
    .record(
      z.union([
        z.string().max(2000),
        z.number().finite(),
        z.boolean(),
        z.array(z.string().max(160)).max(30),
      ]),
    )
    .optional()
    .default({}),
  idempotencyKey: z.string().trim().min(8).max(120).optional(),
});

function bookingNumber() {
  const ymd = new Date().toISOString().slice(0, 10).replace(/-/g, "");
  const suffix = Math.random().toString(36).slice(2, 6).toUpperCase();
  return `BK-${ymd}-${suffix}`;
}

export async function POST(request: Request) {
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!rateLimit(`booking:${ip}`, 10, 10 * 60 * 1000)) {
    return Response.json({ error: "Too many booking requests. Please try again shortly." }, { status: 429 });
  }

  const parsed = bookingSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Check your booking details" }, { status: 400 });
  }

  const data = parsed.data;
  const [store] = await db.select().from(stores).where(eq(stores.slug, data.storeSlug)).limit(1);
  if (!store || !isPublicSubscription(store.subscriptionStatus, store.trialEndsAt)) {
    return Response.json({ error: "This store is not accepting bookings right now." }, { status: 503 });
  }

  const [service] = await db.select().from(products).where(eq(products.id, data.serviceId)).limit(1);
  if (!service || !service.active || service.listingKind !== "service") {
    return Response.json({ error: "This service is no longer available." }, { status: 404 });
  }

  let owner = store;
  if (store.slug === CUSTOMS_SLUG) {
    if (service.storeId === store.id) {
      return Response.json({ error: "This service is no longer available." }, { status: 404 });
    }
    const [shop] = await db.select().from(stores).where(eq(stores.id, service.storeId)).limit(1);
    if (!shop || !isPublicSubscription(shop.subscriptionStatus, shop.trialEndsAt)) {
      return Response.json({ error: "This service is no longer available." }, { status: 404 });
    }
    owner = shop;
  } else if (service.storeId !== store.id) {
    return Response.json({ error: "This service is no longer available." }, { status: 404 });
  }

  const targetStoreId = owner.id;
  if (data.idempotencyKey) {
    const [existing] = await db
      .select({ id: orders.id, orderNumber: orders.orderNumber, status: orders.status })
      .from(orders)
      .where(
        and(
          eq(orders.storeId, targetStoreId),
          eq(orders.orderKind, "service"),
          sql`${orders.bookingMeta}->>'idempotencyKey' = ${data.idempotencyKey}`,
        ),
      )
      .limit(1);
    if (existing) {
      return Response.json({
        ok: true,
        orderId: existing.id,
        orderNumber: existing.orderNumber,
        status: existing.status,
        bookingStatus: "pending",
        duplicate: true,
      });
    }
  }

  const serviceMeta = readServiceMeta(service.serviceMeta);
  const intakeDefs =
    serviceMeta.intakeFields && serviceMeta.intakeFields.length > 0
      ? serviceMeta.intakeFields
      : defaultServiceIntakeFields(owner.industry);
  const intakeError = validateServiceIntakeAnswers(intakeDefs, data.intakeAnswers);
  if (intakeError) {
    return Response.json({ error: intakeError }, { status: 400 });
  }

  const normalizedPhone = normalizeShopPhone(data.phone, owner.country);
  if (!normalizedPhone) {
    return Response.json(
      { error: owner.country === "GB" ? "Enter a valid UK phone number" : "Enter a valid phone number" },
      { status: 400 },
    );
  }

  const formattedAnswers: BookingIntakeAnswer[] = [...intakeDefs]
    .sort((a, b) => a.order - b.order)
    .map((field) => ({
      key: field.key,
      label: field.label,
      value: formatServiceAttributeValue(field.type, data.intakeAnswers[field.key]),
    }))
    .filter((entry) => entry.value.length > 0);

  const [firstImage] = await db
    .select({ image: productImages.image })
    .from(productImages)
    .where(eq(productImages.productId, service.id))
    .limit(1);

  const currency: "KES" | "GBP" = owner.currency === "GBP" ? "GBP" : "KES";
  const bookingMeta: BookingMeta = {
    serviceId: service.id,
    serviceName: service.name,
    preferredDate: data.preferredDate,
    preferredTime: data.preferredTime,
    specialRequests: data.specialRequests,
    intakeAnswers: formattedAnswers,
    bookingStatus: "pending",
    estimateCents: service.priceCents > 0 ? service.priceCents : null,
    currency,
    ...(data.idempotencyKey ? { idempotencyKey: data.idempotencyKey } : {}),
  };

  const orderId = crypto.randomUUID();
  const number = bookingNumber();

  await db.transaction(async (tx) => {
    await tx.insert(orders).values({
      id: orderId,
      storeId: targetStoreId,
      orderNumber: number,
      orderKind: "service",
      status: "pending",
      statusDetail: "Awaiting confirmation",
      paymentMethod: "unpaid",
      fullName: data.fullName,
      email: data.email.toLowerCase(),
      phone: normalizedPhone,
      fulfillment: "pickup",
      area: null,
      street: null,
      note: data.specialRequests || null,
      pickupAddress: owner.pickupAddress || null,
      subtotalCents: 0,
      deliveryFeeCents: 0,
      totalCents: 0,
      inventoryHeld: false,
      bookingMeta,
    });
    await tx.insert(orderItems).values({
      id: crypto.randomUUID(),
      orderId,
      productId: service.id,
      name: service.name,
      subtitle: "Service booking",
      size: "",
      color: "",
      unitPriceCents: 0,
      quantity: 1,
      image: firstImage?.image ?? "",
    });
  });

  try {
    await recordNewOrder(targetStoreId, orderId, number);
  } catch (error) {
    console.error("Booking alert failed", error);
  }

  const notifyEmails = [
    ...new Set([owner.email, store.email].map((email) => email.trim()).filter(Boolean)),
  ];
  await Promise.all([
    sendBookingSubmittedEmail({
      to: data.email.toLowerCase(),
      bookingNumber: number,
      storeName: owner.companyName,
      fullName: data.fullName,
      serviceName: service.name,
      preferredDate: data.preferredDate,
      preferredTime: data.preferredTime,
      intakeAnswers: formattedAnswers,
      specialRequests: data.specialRequests,
    }),
    ...notifyEmails.map((to) =>
      sendBookingNotificationEmail({
        to,
        bookingNumber: number,
        storeName: owner.companyName,
        fullName: data.fullName,
        phone: normalizedPhone,
        email: data.email.toLowerCase(),
        serviceName: service.name,
        preferredDate: data.preferredDate,
        preferredTime: data.preferredTime,
        intakeAnswers: formattedAnswers,
        specialRequests: data.specialRequests,
      }),
    ),
  ]).catch((error) => console.error("Booking email failed", error));

  return Response.json({
    ok: true,
    orderId,
    orderNumber: number,
    status: "pending",
    bookingStatus: "pending",
  });
}
