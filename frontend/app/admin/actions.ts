"use server";

import { revalidatePath, revalidateTag } from "next/cache";
import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { readStaffContext } from "@/lib/ai-studio/guard";
import { ADMIN_COOKIE, readStoreSession, safeEqual, signPlatformSession, signStoreSession, STORE_ADMIN_COOKIE, verifyPlatformSession } from "@/lib/auth";
import { listAdminOrders, paymentReadiness } from "@/lib/admin-orders";
import {
  addCategory,
  addDepartment,
  chooseCatalogueEntry,
  addHero,
  addHighlight,
  createStore,
  deleteStore,
  deleteCategory,
  deleteDepartment,
  renameDepartment,
  reorderCategories,
  reorderDepartments,
  deleteHero,
  deleteHighlight,
  deleteProduct,
  reorderHighlights,
  saveHero,
  savePlatformSettings,
  saveAnnouncement,
  saveDeliveryCollectionSettings,
  saveDeliveryEstimateSettings,
  savePaymentSettings,
  saveProfileSettings,
  saveSettings,
  saveStorePrompt,
  changeShopPlan,
  setProductActive,
  setVariantQuantity,
  StoreEditError,
  updateStoreRegistry,
  upsertProduct,
} from "@/lib/db/mutations";
import { createStoreFromApplication } from "@/lib/db/applications";
import { getStoreById, getStoreBySlug } from "@/lib/db/queries";
import { replaceFooter, replaceHelp } from "@/lib/db/store-content";
import { OrderError, updateOrderStatus } from "@/lib/orders";
import { verifyPassword } from "@/lib/passwords";
import { reconcilePendingPayments } from "@/lib/reconcile-run";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { CUSTOMS_SLUG } from "@/lib/stores";
import { db } from "@/lib/db";
import { platformNotices, storeConnectionRequests, stores } from "@/lib/db/schema";
import { sendPush } from "@/lib/alerts";
import { eq, inArray } from "drizzle-orm";
// import { platformNotices, stores } from "@/lib/db/schema";
// import { eq } from "drizzle-orm";
import {
  categoryInputSchema,
  departmentInputSchema,
  heroCreateSchema,
  heroInputSchema,
  platformInputSchema,
  productInputSchema,
  deliveryCollectionSettingsSchema,
  deliveryEstimateSettingsSchema,
  paymentSettingsSchema,
  profileSettingsSchema,
  settingsInputSchema,
  storeCreateSchema,
  storeUpdateSchema,
} from "@/lib/validators";

async function requirePlatform() {
  const jar = await cookies();
  if (!(await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value))) redirect("/admin/login");
}

async function requireStoreEditor(storeId: string) {
  const jar = await cookies();
  if (await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value)) return;
  const staff = await readStaffContext("either");
  if (staff?.storeId === storeId) return;
  const session = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  const store = await getStoreById(storeId);
  const slug = store?.slug ?? session?.slug ?? "";
  if (!session || session.storeId !== storeId || !store?.adminAccessEnabled) {
    redirect(slug ? `/${slug}/admin/login` : "/admin/login");
  }
}

function refresh(slug?: string) {
  revalidatePath("/");
  revalidatePath("/admin");
  revalidatePath("/shops");
  if (slug) {
    revalidateTag(`storefront:${slug}`, "max");
    revalidatePath(`/${slug}`);
    revalidatePath(`/${slug}/admin`);
    revalidatePath(`/${slug}/studio`);
  }
  revalidateTag(`storefront:${CUSTOMS_SLUG}`, "max");
  revalidatePath(`/${CUSTOMS_SLUG}`);
}

function editError(error: unknown, fallback: string, field?: string) {
  if (error instanceof StoreEditError) {
    const message = error.message;
    const named = message.startsWith("Pickup address") ? "pickupAddress" : message.toLowerCase().includes("announcement") ? "announcement" : field;
    return { error: message, ...(named ? { field: named } : {}) };
  }
  console.error(error);
  return { error: fallback, ...(field ? { field } : {}) };
}

function zodResult(error: { issues: { path: PropertyKey[]; message: string }[] }, fallback: string) {
  const issue = error.issues[0];
  const field = typeof issue?.path[0] === "string" ? issue.path[0] : undefined;
  return { error: issue?.message ?? fallback, ...(field ? { field } : {}) };
}

export async function loginAction(_state: { error: string } | null, formData: FormData) {
  const ip = clientIp((await headers()).get("x-forwarded-for"));
  if (!rateLimit(`login:${ip}`, 8, 15 * 60 * 1000)) return { error: "Too many attempts. Wait a few minutes." };
  const password = String(formData.get("password") ?? "");
  const remember = formData.get("remember") === "on";
  const expected = process.env.ADMIN_PASSWORD;
  const secret = process.env.SESSION_SECRET;
  if (!expected || !secret) return { error: "Admin sign-in is not configured" };
  if (!safeEqual(password, expected)) return { error: "Incorrect password" };
  const jar = await cookies();
  jar.set(ADMIN_COOKIE, await signPlatformSession(secret, remember), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * (remember ? 30 : 1),
  });
  redirect("/admin");
}

export async function logoutAction() {
  const jar = await cookies();
  jar.delete(ADMIN_COOKIE);
  redirect("/admin/login");
}

export async function storeLoginAction(slug: string, _state: { error: string } | null, formData: FormData) {
  const ip = clientIp((await headers()).get("x-forwarded-for"));
  if (!rateLimit(`store-login:${slug}:${ip}`, 8, 15 * 60 * 1000)) return { error: "Too many attempts. Wait a few minutes." };
  const secret = process.env.SESSION_SECRET;
  if (!secret) return { error: "Admin sign-in is not configured" };
  const store = await getStoreBySlug(slug);
  if (!store) return { error: "This store studio was not found" };
  if (!store.adminAccessEnabled) return { error: "Admin access for this store is turned off" };
  const [row] = await db.select({ passwordHash: stores.passwordHash }).from(stores).where(eq(stores.id, store.id)).limit(1);
  const password = String(formData.get("password") ?? "");
  const remember = formData.get("remember") === "on";
  if (!row?.passwordHash || !(await verifyPassword(password, row.passwordHash))) return { error: "Incorrect password" };
  const jar = await cookies();
  jar.set(STORE_ADMIN_COOKIE, await signStoreSession(secret, store.id, store.slug, remember), {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 24 * (remember ? 30 : 1),
  });
  redirect(`/${store.slug}/admin`);
}

export async function storeLogoutAction(slug: string) {
  const jar = await cookies();
  jar.delete(STORE_ADMIN_COOKIE);
  redirect(`/${slug}/admin/login`);
}

export async function savePlatformAction(input: unknown) {
  await requirePlatform();
  const parsed = platformInputSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the company details" };
  await savePlatformSettings(parsed.data);
  refresh();
  return { ok: true as const };
}

export async function createStoreAction(input: unknown) {
  await requirePlatform();
  const parsed = storeCreateSchema.safeParse(input);
  if (!parsed.success) return zodResult(parsed.error, "Check the store details");
  try {
    const storeId = await createStore(parsed.data);
    await db.insert(platformNotices).values({
      id: crypto.randomUUID(),
      storeId,
      title: "Shop created",
      body: `${parsed.data.companyName} was added in Studio.`,
      target: "application",
    });
    refresh(parsed.data.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The store could not be created");
  }
}

export async function updateStoreAction(input: unknown) {
  await requirePlatform();
  const parsed = storeUpdateSchema.safeParse(input);
  if (!parsed.success) return zodResult(parsed.error, "Check the store details");
  try {
    const previous = await updateStoreRegistry({
      ...parsed.data,
      password: parsed.data.password || undefined,
    });
    refresh(previous);
    refresh(parsed.data.slug ?? previous);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The store could not be saved");
  }
}

export async function setStoreDirectoryVisibleAction(storeId: string, visible: boolean) {
  await requirePlatform();
  if (!storeId || typeof visible !== "boolean") return { error: "Check the shop" };
  try {
    const slug = await updateStoreRegistry({ id: storeId, directoryVisible: visible });
    refresh(slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The shop visibility could not be updated");
  }
}

export async function deleteStoreAction(id: string) {
  await requirePlatform();
  try {
    const slug = await deleteStore(id);
    refresh(slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The store could not be deleted");
  }
}

export async function saveSettingsAction(input: unknown) {
  const section = input && typeof input === "object" && "section" in input ? (input as { section?: string }).section : undefined;
  if (section === "profile") {
    const parsed = profileSettingsSchema.safeParse(input);
    if (!parsed.success) return zodResult(parsed.error, "Check the business profile");
    await requireStoreEditor(parsed.data.storeId);
    try {
      await saveProfileSettings(parsed.data.storeId, { ...parsed.data, password: parsed.data.password || undefined });
      refresh((await getStoreById(parsed.data.storeId))?.slug);
      return { ok: true as const };
    } catch (error) {
      return editError(error, "The business profile could not be saved");
    }
  }
  if (section === "payment") {
    const parsed = paymentSettingsSchema.safeParse(input);
    if (!parsed.success) return zodResult(parsed.error, "Check the payment details");
    await requireStoreEditor(parsed.data.storeId);
    try {
      await savePaymentSettings(parsed.data.storeId, parsed.data);
      refresh((await getStoreById(parsed.data.storeId))?.slug);
      return { ok: true as const };
    } catch (error) {
      return editError(error, "The payment details could not be saved");
    }
  }
  if (section === "deliveryEstimate") {
    const parsed = deliveryEstimateSettingsSchema.safeParse(input);
    if (!parsed.success) return zodResult(parsed.error, "Check the delivery estimate settings");
    await requireStoreEditor(parsed.data.storeId);
    try {
      const value = parsed.data;
      const config = value.dispatchTown
        ? {
            dispatchTown: value.dispatchTown,
            dispatchCounty: value.dispatchCounty,
            timezone: value.timezone,
            localDays: { min: value.localMinDays, max: value.localMaxDays },
            majorDays: { min: value.majorMinDays, max: value.majorMaxDays },
            remoteDays: { min: value.remoteMinDays, max: value.remoteMaxDays },
            cutoffTime: value.cutoffTime,
            dispatchDays: value.dispatchDays,
            holidays: value.holidays.filter(Boolean),
            majorTowns: value.majorTowns.filter(Boolean),
          }
        : null;
      await saveDeliveryEstimateSettings(value.storeId, config);
      refresh((await getStoreById(value.storeId))?.slug);
      return { ok: true as const };
    } catch (error) {
      return editError(error, "The delivery estimate settings could not be saved");
    }
  }
  const parsed = settingsInputSchema.safeParse(input);
  if (!parsed.success) return zodResult(parsed.error, "Check the store details");
  await requireStoreEditor(parsed.data.storeId);
  try {
    await saveSettings(parsed.data.storeId, {
      ...parsed.data,
      password: parsed.data.password || undefined,
    });
    const store = await getStoreById(parsed.data.storeId);
    refresh(store?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The store could not be saved");
  }
}

export async function saveDeliveryCollectionAction(input: unknown) {
  const parsed = deliveryCollectionSettingsSchema.safeParse(input);
  if (!parsed.success) return zodResult(parsed.error, "Check the delivery and collection settings");
  await requireStoreEditor(parsed.data.storeId);
  try {
    await saveDeliveryCollectionSettings(parsed.data.storeId, parsed.data);
    refresh((await getStoreById(parsed.data.storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "Delivery and collection settings could not be saved");
  }
}

export async function saveAnnouncementAction(storeId: string, announcement: string) {
  await requireStoreEditor(storeId);
  try {
    await saveAnnouncement(storeId, announcement);
    refresh((await getStoreById(storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The announcement could not be saved", "announcement");
  }
}

export async function saveStorePromptAction(storeId: string, storePrompt: string) {
  await requireStoreEditor(storeId);
  try {
    await saveStorePrompt(storeId, storePrompt);
    refresh((await getStoreById(storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The store prompt could not be saved");
  }
}

export async function saveHeroAction(input: unknown) {
  const parsed = heroInputSchema.safeParse(input);
  if (!parsed.success) return zodResult(parsed.error, "Check the hero");
  await requireStoreEditor(parsed.data.storeId);
  try {
    await saveHero(parsed.data);
    refresh((await getStoreById(parsed.data.storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The hero could not be saved");
  }
}

export async function addHeroAction(input: unknown) {
  const parsed = heroCreateSchema.safeParse(input);
  if (!parsed.success) return zodResult(parsed.error, "Check the hero");
  await requireStoreEditor(parsed.data.storeId);
  try {
    await addHero({ ...parsed.data, department: parsed.data.department || null });
    refresh((await getStoreById(parsed.data.storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The hero could not be added");
  }
}

export async function deleteHeroAction(storeId: string, id: string) {
  await requireStoreEditor(storeId);
  await deleteHero(storeId, id);
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function addHighlightAction(storeId: string, image: string, categoryName: string) {
  await requireStoreEditor(storeId);
  if (!image.trim()) return { error: "Category image: add an image", field: "image" };
  if (!categoryName.trim()) return { error: "Category: choose a category", field: "categoryName" };
  try {
    await addHighlight(storeId, image.trim(), categoryName.trim());
    refresh((await getStoreById(storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The highlight could not be added");
  }
}

export async function deleteHighlightAction(storeId: string, id: string) {
  await requireStoreEditor(storeId);
  await deleteHighlight(storeId, id);
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function moveHighlightAction(storeId: string, ids: string[]) {
  await requireStoreEditor(storeId);
  await reorderHighlights(storeId, ids);
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function addDepartmentAction(input: unknown) {
  const parsed = departmentInputSchema.safeParse(input);
  if (!parsed.success) return zodResult(parsed.error, "Check the category");
  await requireStoreEditor(parsed.data.storeId);
  try {
    const department = await addDepartment(parsed.data.storeId, parsed.data.name, parsed.data.listing === "service" ? { id: "", kind: "service" } : undefined);
    refresh((await getStoreById(parsed.data.storeId))?.slug);
    return { ok: true as const, department };
  } catch (error) {
    return editError(error, "The category could not be added");
  }
}

export async function chooseCatalogueAction(storeId: string, input: { departmentId: string; categoryId?: string; selected: boolean }) {
  await requireStoreEditor(storeId);
  try {
    await chooseCatalogueEntry(storeId, input);
    refresh((await getStoreById(storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The department could not be updated");
  }
}

export async function renameDepartmentAction(storeId: string, id: string, name: string) {
  await requireStoreEditor(storeId);
  try {
    await renameDepartment(storeId, id, name);
    refresh((await getStoreById(storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The department could not be renamed");
  }
}

export async function sendNoticeAction(input: { storeIds: string[]; title: string; body: string }) {
  await requirePlatform();
  const title = input.title.trim();
  const body = input.body.trim();
  const storeIds = [...new Set(input.storeIds.filter(Boolean))];
  if (!title) return { error: "Write a title" };
  if (storeIds.length === 0) return { error: "Choose a shop" };
  await db.insert(platformNotices).values(storeIds.map((storeId) => ({
    id: crypto.randomUUID(),
    storeId,
    title: title.slice(0, 120),
    body: body.slice(0, 2000),
  })));
  const storeRows = await db.select({ id: stores.id, slug: stores.slug }).from(stores).where(inArray(stores.id, storeIds));
  const slugById = new Map(storeRows.map((s) => [s.id, s.slug]));
  await Promise.all(storeIds.map((storeId) => sendPush(storeId, {
    title: title.slice(0, 120),
    body: (body || "You have a new system notice.").slice(0, 240),
    url: slugById.get(storeId) ? `/${slugById.get(storeId)}/studio/alerts` : "/studio",
    storeId,
  }).catch(() => undefined)));
  return { ok: true as const };
}

export async function markConnectionRequestsSeenAction() {
  await requirePlatform();
  await db.update(storeConnectionRequests).set({ seenAt: new Date() }).where(eq(storeConnectionRequests.status, "pending"));
  return { ok: true as const };
}

export async function deleteDepartmentAction(storeId: string, id: string) {
  await requireStoreEditor(storeId);
  try {
    await deleteDepartment(storeId, id);
    refresh((await getStoreById(storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The category could not be deleted");
  }
}

export async function addCategoryAction(input: unknown) {
  const parsed = categoryInputSchema.safeParse(input);
  if (!parsed.success) return zodResult(parsed.error, "Check the category");
  await requireStoreEditor(parsed.data.storeId);
  try {
    const category = await addCategory(parsed.data.storeId, parsed.data.name, parsed.data.department);
    refresh((await getStoreById(parsed.data.storeId))?.slug);
    return { ok: true as const, category };
  } catch (error) {
    return editError(error, "The category could not be added");
  }
}

export async function deleteCategoryAction(storeId: string, id: string) {
  await requireStoreEditor(storeId);
  await deleteCategory(storeId, id);
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function moveDepartmentAction(storeId: string, ids: string[]) {
  await requireStoreEditor(storeId);
  if (!ids.every((id) => typeof id === "string" && id.length > 0)) return { error: "Check the category order" };
  await reorderDepartments(storeId, ids);
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function moveCategoryAction(storeId: string, ids: string[]) {
  await requireStoreEditor(storeId);
  if (!ids.every((id) => typeof id === "string" && id.length > 0)) return { error: "Check the category order" };
  await reorderCategories(storeId, ids);
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function saveProductAction(storeId: string, input: unknown) {
  await requireStoreEditor(storeId);
  const store = await getStoreById(storeId);
  const parsed = productInputSchema.safeParse(input && typeof input === "object" ? { ...input, industry: store?.industry } : input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the product" };
  try {
    const saved = await upsertProduct(storeId, parsed.data);
    refresh((await getStoreById(storeId))?.slug);
    if (saved.storeId !== storeId) refresh((await getStoreById(saved.storeId))?.slug);
    return { ok: true as const, id: saved.id };
  } catch (error) {
    return editError(error, "The product could not be saved");
  }
}

export async function setVariantQuantityAction(storeId: string, productId: string, colorName: string, sizeLabel: string, quantity: number) {
  await requireStoreEditor(storeId);
  if (!productId || !Number.isFinite(quantity)) return { error: "Check the quantity" };
  const updated = await setVariantQuantity(storeId, productId, colorName, sizeLabel, quantity);
  if (!updated) return { error: "That size was not found" };
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function setProductActiveAction(storeId: string, id: string, active: boolean) {
  await requireStoreEditor(storeId);
  if (!id || typeof active !== "boolean") return { error: "Check the product" };
  const updated = await setProductActive(storeId, id, active);
  if (!updated) return { error: "Product was not found" };
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function deleteProductAction(storeId: string, id: string) {
  await requireStoreEditor(storeId);
  await deleteProduct(storeId, id);
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function listOrdersAction(storeId?: string | null) {
  if (storeId) await requireStoreEditor(storeId);
  else await requirePlatform();
  return { orders: await listAdminOrders(storeId), readiness: paymentReadiness() };
}

export async function updateOrderStatusAction(orderId: string, status: string) {
  const { getOrder } = await import("@/lib/orders");
  const order = await getOrder(orderId);
  if (!order) return { error: "Order not found" };
  await requireStoreEditor(order.storeId);
  try {
    await updateOrderStatus(orderId, status);
    refresh((await getStoreById(order.storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    const message = error instanceof OrderError ? error.message : "Could not update the order";
    return { error: message };
  }
}

export async function saveParcelDetailsAction(input: {
  orderId: string;
  actualWeightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  packagingPreset: string;
  courier: string;
}) {
  const { z } = await import("zod");
  const schema = z.object({
    orderId: z.string().min(1),
    actualWeightKg: z.number().finite().positive("Actual weight must be greater than 0 kg").max(1000).nullable(),
    lengthCm: z.number().finite().positive("Length must be greater than 0 cm").max(1000).nullable(),
    widthCm: z.number().finite().positive("Width must be greater than 0 cm").max(1000).nullable(),
    heightCm: z.number().finite().positive("Height must be greater than 0 cm").max(1000).nullable(),
    packagingPreset: z.string().trim().max(120).default(""),
    courier: z.string().trim().max(120).default(""),
  });
  const parsed = schema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the parcel details" };

  const { getOrder } = await import("@/lib/orders");
  const order = await getOrder(parsed.data.orderId);
  if (!order) return { error: "Order not found" };
  await requireStoreEditor(order.storeId);

  const { eq } = await import("drizzle-orm");
  const { orders } = await import("@/lib/db/schema");
  const { loadRateCardByIdForStore } = await import("@/lib/db/delivery-cards");
  const { recalculateParcelOverride } = await import("@/lib/delivery-pricing");

  const hasDims = parsed.data.lengthCm !== null && parsed.data.widthCm !== null && parsed.data.heightCm !== null;
  if ([parsed.data.lengthCm, parsed.data.widthCm, parsed.data.heightCm].some((v) => v !== null) && !hasDims) {
    return { error: "Enter all three dimensions (L, W, H) or leave all blank" };
  }
  const dims = hasDims
    ? { lengthCm: parsed.data.lengthCm!, widthCm: parsed.data.widthCm!, heightCm: parsed.data.heightCm! }
    : null;

  let recalculatedFeeCents: number | null = null;
  let diffCents: number | null = null;
  let note: string | null = null;

  if (parsed.data.actualWeightKg !== null && order.deliveryRateCardId && order.deliveryZone) {
    const store = await getStoreById(order.storeId);
    const rateCard = await loadRateCardByIdForStore(order.storeId, order.deliveryRateCardId);
    if (!rateCard) {
      note = "Original snapshotted rate card was not found; actual parcel details saved without recalculation.";
    } else {
      const recalc = recalculateParcelOverride({
        rateCard,
        service: order.deliveryService,
        destinationZone: order.deliveryZone,
        isRemote: Boolean(order.deliveryZoneIsRemote),
        actualWeightKg: parsed.data.actualWeightKg,
        dimensions: dims,
        vatRatePct: store?.vatRatePct ?? null,
        handlingFeeCents: store?.handlingFeeCents ?? 0,
        chargedFeeCents: order.deliveryFeeCents,
      });
      if (!recalc.ok) {
        return { error: recalc.message };
      }
      recalculatedFeeCents = recalc.recalculatedFeeCents;
      diffCents = recalc.diffCents;
    }
  } else if (parsed.data.actualWeightKg !== null && !order.deliveryRateCardId) {
    note = "Order used a flat/estimated fee (no rate card version). Actual parcel details saved without recalculation.";
  }

  // Never mutate customer order.deliveryFeeCents or order.totalCents.
  await db
    .update(orders)
    .set({
      parcelActualWeightKg: parsed.data.actualWeightKg,
      parcelLengthCm: parsed.data.lengthCm,
      parcelWidthCm: parsed.data.widthCm,
      parcelHeightCm: parsed.data.heightCm,
      parcelPackagingPreset: parsed.data.packagingPreset || null,
      parcelCourier: parsed.data.courier || null,
      parcelRecalculatedFeeCents: recalculatedFeeCents,
      parcelFeeDiffCents: diffCents,
      parcelUpdatedAt: new Date(),
    })
    .where(eq(orders.id, order.id));

  refresh((await getStoreById(order.storeId))?.slug);
  return { ok: true as const, recalculatedFeeCents, diffCents, note };
}

export async function reconcilePaymentsAction() {
  await requirePlatform();
  try {
    const result = await reconcilePendingPayments();
    refresh();
    return { ok: true as const, ...result };
  } catch (error) {
    console.error(error);
    return { error: "Payment check could not be completed" };
  }
}

export async function createStoreFromApplicationAction(applicationId: string, password: string) {
  await requirePlatform();
  try {
    const created = await createStoreFromApplication(applicationId, password);
    refresh(created.slug);
    return { ok: true as const, slug: created.slug };
  } catch (error) {
    return editError(error, "The store could not be created");
  }
}

export async function changePlanAction(storeId: string, plan: "link" | "growth") {
  const staff = await readStaffContext("commerce");
  if (!staff || staff.storeId !== storeId || staff.role !== "owner") return { error: "Only the shop owner can change the plan" };
  try {
    await changeShopPlan(storeId, plan);
    refresh((await getStoreById(storeId))?.slug);
    return { ok: true as const };
  } catch (error) {
    return editError(error, "The plan could not be changed");
  }
}

export async function saveFooterAction(storeId: string, items: { kind: string; title: string; body: string }[]) {
  await requireStoreEditor(storeId);
  await replaceFooter(
    storeId,
    items.filter((item) => item.title.trim()).map((item) => ({ ...item, title: item.title.trim(), body: item.body.trim() })),
  );
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}

export async function saveHelpAction(storeId: string, items: { question: string; answer: string }[]) {
  await requireStoreEditor(storeId);
  const store = await getStoreById(storeId);
  const next = items
    .filter((item) => item.question.trim() && item.answer.trim())
    .map((item) => ({ question: item.question.trim(), answer: item.answer.trim() }));
  await replaceHelp(storeId, store?.slug === CUSTOMS_SLUG ? next.slice(0, 6) : next);
  refresh((await getStoreById(storeId))?.slug);
  return { ok: true as const };
}
