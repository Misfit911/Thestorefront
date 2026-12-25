import { and, eq } from "drizzle-orm";
import { z } from "zod";
import { authorizeStoreEditor } from "@/lib/commerce/editor-auth";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";
import { db } from "@/lib/db";
import { releaseStorageKeys } from "@/lib/db/mutations";
import { aiStorageLedger, productImages, products } from "@/lib/db/schema";
import { isSafeObjectKey } from "@/lib/images";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

const bodySchema = z.object({
  key: z.string().trim().min(1).max(300),
});

export async function DELETE(request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    slug = (await context.params).slug;
    const access = await authorizeStoreEditor(slug, "manage service images");
    if (!access.ok) {
      return Response.json(
        { error: access.error },
        { status: access.status, headers: access.status === 503 ? { ...NO_STORE, "Retry-After": "10" } : NO_STORE },
      );
    }

    const parsed = bodySchema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) {
      return Response.json({ error: "Invalid image key" }, { status: 400, headers: NO_STORE });
    }
    const key = parsed.data.key;
    if (key.startsWith("http") || key.startsWith("/")) {
      return Response.json({ ok: true }, { headers: NO_STORE });
    }
    if (!isSafeObjectKey(key)) {
      return Response.json({ error: "Invalid image key" }, { status: 400, headers: NO_STORE });
    }

    const [ledgerRow] = await db
      .select({ id: aiStorageLedger.id, storeId: aiStorageLedger.storeId })
      .from(aiStorageLedger)
      .where(eq(aiStorageLedger.storageKey, key))
      .limit(1);

    if (ledgerRow && ledgerRow.storeId !== access.store.id) {
      return Response.json({ error: "You cannot delete another store's image" }, { status: 403, headers: NO_STORE });
    }

    const [productImageRow] = await db
      .select({ storeId: products.storeId })
      .from(productImages)
      .innerJoin(products, eq(products.id, productImages.productId))
      .where(and(eq(productImages.image, key), eq(products.storeId, access.store.id)))
      .limit(1);

    if (!ledgerRow && !productImageRow) {
      return Response.json({ error: "Image not found for this store" }, { status: 404, headers: NO_STORE });
    }

    await releaseStorageKeys(access.store.id, [key]);
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.services.image.delete", { slug });
  }
}
