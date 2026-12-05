import { eq } from "drizzle-orm";
import { readStaffContext, type StaffContext } from "@/lib/ai-studio/guard";
import { canGenerate, canSaveGeneratedProduct } from "@/lib/ai-studio/roles";
import type { StudioContext } from "@/lib/ai-studio/guard";
import { db } from "@/lib/db";
import { products } from "@/lib/db/schema";
import { getStoreById, getStoreBySlug } from "@/lib/db/queries";
import { productSlotMessage, slotsLeft } from "@/lib/commerce/draft";
import { CUSTOMS_SLUG } from "@/lib/stores";

export type CommerceGate = { studio: Extract<StudioContext, { kind: "store" }>; staff: StaffContext; slug: string };

export async function requireCommerce(slug: string): Promise<{ ok: true; gate: CommerceGate; store: NonNullable<Awaited<ReturnType<typeof getStoreBySlug>>> } | { ok: false; status: number; error: string }> {
  if (!slug || slug === CUSTOMS_SLUG) return { ok: false, status: 404, error: "This shop cannot use Commerce Studio" };
  const store = await getStoreBySlug(slug);
  if (!store) return { ok: false, status: 404, error: "Shop was not found" };
  const staff = await readStaffContext();
  if (!staff) return { ok: false, status: 401, error: "Sign in to Commerce Studio" };
  const owns = staff.storeId === store.id || (staff.role === "owner" && staff.storeId === null);
  if (!owns) return { ok: false, status: 403, error: "This account cannot open this shop" };
  if (!canGenerate(staff.role)) return { ok: false, status: 403, error: "This account cannot use Commerce Studio" };
  return { ok: true, gate: { studio: { kind: "store", storeId: store.id }, staff, slug }, store };
}

export async function shopCapacity(storeId: string, plan: string) {
  const rows = await db.select({ active: products.active }).from(products).where(eq(products.storeId, storeId));
  const active = rows.filter((row) => row.active).length;
  return {
    active,
    total: rows.length,
    left: slotsLeft(plan, active),
    message: productSlotMessage(plan, active),
  };
}

export function canPublish(role: StaffContext["role"]) {
  return canSaveGeneratedProduct(role);
}

export async function storeSlugForStaff(staff: StaffContext) {
  if (!staff.storeId) return null;
  const store = await getStoreById(staff.storeId);
  return store?.slug ?? null;
}
