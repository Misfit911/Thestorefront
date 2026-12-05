import { revalidatePath, revalidateTag, unstable_cache } from "next/cache";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { requireCommerce, canPublish } from "@/lib/commerce/access";
import { withIdempotency } from "@/lib/commerce/idempotency";
import { db } from "@/lib/db";
import { deleteProduct, setProductActive, setVariantQuantity, upsertProduct, StoreEditError } from "@/lib/db/mutations";
import { productColors, productDepartments, productImages, productInventory, productSizes, products } from "@/lib/db/schema";
import { CUSTOMS_SLUG } from "@/lib/stores";
import { productInputSchema } from "@/lib/validators";
import { shillingsFromCents } from "@/lib/money";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const url = new URL(request.url);
  const id = url.searchParams.get("id");
  if (id) {
    const [product] = await db.select().from(products).where(and(eq(products.id, id), eq(products.storeId, access.store.id))).limit(1);
    if (!product) return Response.json({ error: "Product was not found" }, { status: 404 });
    const [colors, sizes, stock, images, departments] = await Promise.all([
      db.select().from(productColors).where(eq(productColors.productId, id)).orderBy(asc(productColors.sort)),
      db.select().from(productSizes).where(eq(productSizes.productId, id)).orderBy(asc(productSizes.sort)),
      db.select().from(productInventory).where(eq(productInventory.productId, id)),
      db.select().from(productImages).where(eq(productImages.productId, id)).orderBy(asc(productImages.sort)),
      db.select().from(productDepartments).where(eq(productDepartments.productId, id)),
    ]);
    return Response.json({ product, colors, sizes, stock, images, departments });
  }
  const q = url.searchParams.get("q")?.trim() ?? "";
  const status = url.searchParams.get("status") ?? "all";
  const page = Math.max(1, Number(url.searchParams.get("page") || 1));
  const pageSize = Math.min(48, Math.max(1, Number(url.searchParams.get("pageSize") || 20)));
  const sort = url.searchParams.get("sort") ?? "updated";
  const filters = [eq(products.storeId, access.store.id)];
  if (status === "active") filters.push(eq(products.active, true));
  if (status === "draft") filters.push(eq(products.active, false));
  if (q) {
    const like = `%${q}%`;
    filters.push(or(ilike(products.name, like), ilike(products.subtitle, like), ilike(products.sku, like), ilike(products.barcode, like))!);
  }
  const where = and(...filters);
  const list = await unstable_cache(async () => {
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(products).where(where);
    const rows = await db.select().from(products).where(where).orderBy(sort === "name" ? asc(products.name) : desc(products.updatedAt)).limit(pageSize).offset((page - 1) * pageSize);
    const ids = rows.map((product) => product.id);
    const [photos, stockRows] = ids.length === 0
      ? [[], []]
      : await Promise.all([
          db.select().from(productImages).where(inArray(productImages.productId, ids)).orderBy(asc(productImages.sort)),
          db.select({ productId: productInventory.productId, quantity: productInventory.quantity }).from(productInventory).where(inArray(productInventory.productId, ids)),
        ]);
    const catalogue = rows.map((product) => ({
      id: product.id,
      name: product.name,
      subtitle: product.subtitle,
      priceCents: product.priceCents,
      active: product.active,
      image: photos.find((photo) => photo.productId === product.id)?.image ?? "",
      stock: stockRows.filter((row) => row.productId === product.id).reduce((sum, row) => sum + row.quantity, 0),
      sku: product.sku,
    }));
    return { products: catalogue, total: count ?? 0, page, pageSize };
  }, ["studio-products", access.store.id, q, status, String(page), String(pageSize), sort], { revalidate: 20, tags: [`studio:${access.store.id}`] })();
  return Response.json(list);
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  if (!canPublish(access.gate.staff.role)) return Response.json({ error: "Only an owner or administrator can change products." }, { status: 403 });
  const body = (await request.json().catch(() => null)) as {
    action?: string;
    id?: string;
    active?: boolean;
    colorName?: string;
    sizeLabel?: string;
    quantity?: number;
    expected?: number;
    idempotencyKey?: string;
    product?: unknown;
  } | null;
  if (!body?.action) return Response.json({ error: "Choose an action" }, { status: 400 });
  const key = body.idempotencyKey || request.headers.get("idempotency-key") || "";
  const result = await withIdempotency<{ ok?: boolean; error?: string; priceKes?: number }>({
    key,
    storeId: access.store.id,
    userId: access.gate.staff.userId,
    operation: `product.${body.action}`,
    payload: body,
    run: async () => {
      try {
        if (body.action === "visibility" && body.id && typeof body.active === "boolean") {
          const saved = await setProductActive(access.store.id, body.id, body.active);
          if (!saved) return { status: 404, body: { error: "Product was not found" } };
          return { status: 200, body: { ok: true } };
        }
        if (body.action === "delete" && body.id) {
          await deleteProduct(access.store.id, body.id);
          return { status: 200, body: { ok: true } };
        }
        if (body.action === "stock" && body.id && typeof body.quantity === "number") {
          const saved = await setVariantQuantity(access.store.id, body.id, body.colorName ?? "", body.sizeLabel ?? "", body.quantity, body.expected);
          if (saved === "conflict") return { status: 409, body: { error: "Stock changed while you were editing. Load it again." } };
          if (!saved) return { status: 404, body: { error: "That variation was not found" } };
          return { status: 200, body: { ok: true } };
        }
        if (body.action === "update" && body.product && typeof body.product === "object") {
          const parsed = productInputSchema.safeParse(body.product);
          if (!parsed.success) return { status: 400, body: { error: parsed.error.issues[0]?.message ?? "Check the product" } };
          await upsertProduct(access.store.id, parsed.data);
          return { status: 200, body: { ok: true, priceKes: shillingsFromCents(Math.round(parsed.data.priceKes * 100)) } };
        }
        return { status: 400, body: { error: "Choose an action" } };
      } catch (error) {
        if (error instanceof StoreEditError) return { status: 400, body: { error: error.message } };
        throw error;
      }
    },
  });
  revalidateTag(`studio:${access.store.id}`, "max");
  revalidateTag(`storefront:${slug}`, "max");
  revalidateTag(`storefront:${CUSTOMS_SLUG}`, "max");
  revalidatePath(`/${slug}`);
  revalidatePath(`/${CUSTOMS_SLUG}`);
  return Response.json(result.body, { status: result.status });
}
