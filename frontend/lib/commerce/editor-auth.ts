import { cookies } from "next/headers";
import { readStaffContext, type StaffContext } from "@/lib/ai-studio/guard";
import { canGenerate, canSaveGeneratedProduct } from "@/lib/ai-studio/roles";
import { ADMIN_COOKIE, readStoreSession, STORE_ADMIN_COOKIE, verifyPlatformSession } from "@/lib/auth";
import { getStoreBySlug } from "@/lib/db/queries";
import { CUSTOMS_SLUG } from "@/lib/stores";

type StoreRow = NonNullable<Awaited<ReturnType<typeof getStoreBySlug>>>;

export async function authorizeStoreEditor(slug: string, actionLabel = "edit this store") {
  if (!slug || slug === CUSTOMS_SLUG) {
    return { ok: false as const, status: 404, error: `This shop cannot ${actionLabel}` };
  }
  const store = await getStoreBySlug(slug);
  if (!store) return { ok: false as const, status: 404, error: "Shop was not found" };

  const jar = await cookies();
  if (await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value)) {
    return { ok: true as const, store };
  }
  const staff = await readStaffContext("either");
  if (staff?.storeId === store.id && canGenerate(staff.role)) {
    return { ok: true as const, store };
  }
  const session = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  if (session && session.storeId === store.id && store.adminAccessEnabled && store.slug === session.slug) {
    return { ok: true as const, store };
  }
  return { ok: false as const, status: 401, error: `Sign in to this store to ${actionLabel}` };
}

/**
 * Allows commerce staff (with role checks), verified store admins for this store,
 * or verified platform admins to read channels and manage/publish products or services.
 */
export async function authorizeCommerceOrStoreAdmin(
  slug: string,
  options?: { requirePublish?: boolean },
): Promise<
  | { ok: true; store: StoreRow; actorId: string; staff: StaffContext | null }
  | { ok: false; status: number; error: string }
> {
  if (!slug || slug === CUSTOMS_SLUG) {
    return { ok: false, status: 404, error: "This shop cannot use NXTgen Studio" };
  }
  const store = await getStoreBySlug(slug);
  if (!store) return { ok: false, status: 404, error: "Shop was not found" };

  const jar = await cookies();
  if (await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value)) {
    return { ok: true, store, actorId: "platform-admin", staff: null };
  }

  const staff = await readStaffContext("commerce");
  if (staff) {
    if (staff.storeId !== store.id) {
      return { ok: false, status: 403, error: "This account cannot open this shop" };
    }
    if (options?.requirePublish ? !canSaveGeneratedProduct(staff.role) : !canGenerate(staff.role)) {
      return {
        ok: false,
        status: 403,
        error: options?.requirePublish
          ? "Only an owner or administrator can change products."
          : "This account cannot use NXTgen Studio",
      };
    }
    return { ok: true, store, actorId: staff.userId, staff };
  }

  const session = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  if (session && session.storeId === store.id && store.adminAccessEnabled && store.slug === session.slug) {
    return { ok: true, store, actorId: `store-admin:${store.id}`, staff: null };
  }

  return { ok: false, status: 401, error: "Sign in to NXTgen Studio" };
}
