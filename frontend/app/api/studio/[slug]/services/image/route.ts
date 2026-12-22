import { and, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import { z } from "zod";
import { readStaffContext } from "@/lib/ai-studio/guard";
import { ADMIN_COOKIE, readStoreSession, STORE_ADMIN_COOKIE, verifyPlatformSession } from "@/lib/auth";
import { db } from "@/lib/db";
import { releaseStorageKeys } from "@/lib/db/mutations";
import { getStoreBySlug } from "@/lib/db/queries";
import { aiStorageLedger, productImages, products } from "@/lib/db/schema";
import { isSafeObjectKey } from "@/lib/images";
import { CUSTOMS_SLUG } from "@/lib/stores";

export const runtime = "nodejs";

const bodySchema = z.object({
  key: z.string().trim().min(1).max(300),
});

async function authorizeStoreEditor(slug: string) {
  if (!slug || slug === CUSTOMS_SLUG) {
    return { ok: false as const, status: 404, error: "Shop was not found" };
  }
  const store = await getStoreBySlug(slug);
  if (!store) return { ok: false as const, status: 404, error: "Shop was not found" };

  const jar = await cookies();
  if (await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value)) {
    return { ok: true as const, store };
  }
  const staff = await readStaffContext("either");
  if (staff?.storeId === store.id) {
    return { ok: true as const, store };
  }
  const session = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  if (session && session.storeId === store.id && store.adminAccessEnabled && store.slug === session.slug) {
    return { ok: true as const, store };
  }
  return { ok: false as const, status: 401, error: "Sign in to manage service images" };
}

export async function DELETE(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await authorizeStoreEditor(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: "Invalid image key" }, { status: 400 });
  }
  const key = parsed.data.key;
  if (key.startsWith("http") || key.startsWith("/")) {
    return Response.json({ ok: true });
  }
  if (!isSafeObjectKey(key)) {
    return Response.json({ error: "Invalid image key" }, { status: 400 });
  }

  const [ledgerRow] = await db
    .select({ id: aiStorageLedger.id, storeId: aiStorageLedger.storeId })
    .from(aiStorageLedger)
    .where(eq(aiStorageLedger.storageKey, key))
    .limit(1);

  if (ledgerRow && ledgerRow.storeId !== access.store.id) {
    return Response.json({ error: "You cannot delete another store's image" }, { status: 403 });
  }

  const [productImageRow] = await db
    .select({ storeId: products.storeId })
    .from(productImages)
    .innerJoin(products, eq(products.id, productImages.productId))
    .where(and(eq(productImages.image, key), eq(products.storeId, access.store.id)))
    .limit(1);

  if (!ledgerRow && !productImageRow) {
    return Response.json({ error: "Image not found for this store" }, { status: 404 });
  }

  await releaseStorageKeys(access.store.id, [key]);
  return Response.json({ ok: true });
}
