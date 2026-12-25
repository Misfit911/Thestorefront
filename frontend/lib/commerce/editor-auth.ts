import { cookies } from "next/headers";
import { readStaffContext, type StaffContext } from "@/lib/ai-studio/guard";
import { canGenerate, canSaveGeneratedProduct } from "@/lib/ai-studio/roles";
import { ADMIN_COOKIE, readStoreSession, STORE_ADMIN_COOKIE, verifyPlatformSession } from "@/lib/auth";
import { isDatabaseAvailabilityError, logStudioError } from "@/lib/commerce/errors";
import { getStoreBySlug } from "@/lib/db/queries";
import { CUSTOMS_SLUG } from "@/lib/stores";

type StoreRow = NonNullable<Awaited<ReturnType<typeof getStoreBySlug>>>;

function normalizeSlug(raw: string): { ok: true; slug: string } | { ok: false; status: number; error: string } {
  if (!raw || typeof raw !== "string") {
    return { ok: false, status: 404, error: "Shop was not found" };
  }
  try {
    const trimmed = decodeURIComponent(raw).trim();
    if (!trimmed) return { ok: false, status: 404, error: "Shop was not found" };
    return { ok: true, slug: trimmed };
  } catch {
    return { ok: false, status: 400, error: "Invalid shop link" };
  }
}

export async function authorizeStoreEditor(rawSlug: string, actionLabel = "edit this store") {
  const normalized = normalizeSlug(rawSlug);
  if (!normalized.ok) {
    return normalized;
  }
  const slug = normalized.slug;
  if (slug === CUSTOMS_SLUG) {
    return { ok: false as const, status: 404, error: `This shop cannot ${actionLabel}` };
  }
  try {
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
  } catch (error) {
    logStudioError({ scope: "commerce.editorAuth.storeEditor", slug }, error);
    if (isDatabaseAvailabilityError(error)) {
      return { ok: false as const, status: 503, error: "Studio is temporarily unavailable. Please try again." };
    }
    return { ok: false as const, status: 500, error: "Could not verify shop access right now." };
  }
}

/**
 * Allows commerce staff (with role checks), verified store admins for this store,
 * or verified platform admins to read channels and manage/publish products or services.
 */
export async function authorizeCommerceOrStoreAdmin(
  rawSlug: string,
  options?: { requirePublish?: boolean },
): Promise<
  | { ok: true; store: StoreRow; actorId: string; staff: StaffContext | null }
  | { ok: false; status: number; error: string }
> {
  const normalized = normalizeSlug(rawSlug);
  if (!normalized.ok) {
    return normalized;
  }
  const slug = normalized.slug;
  if (slug === CUSTOMS_SLUG) {
    return { ok: false, status: 404, error: "This shop cannot use NXTgen Studio" };
  }
  try {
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
  } catch (error) {
    logStudioError({ scope: "commerce.editorAuth.commerceOrAdmin", slug }, error);
    if (isDatabaseAvailabilityError(error)) {
      return { ok: false, status: 503, error: "Studio is temporarily unavailable. Please try again." };
    }
    return { ok: false, status: 500, error: "Could not verify shop access right now." };
  }
}
