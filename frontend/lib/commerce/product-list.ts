import { unstable_cache } from "next/cache";
import { and, asc, desc, eq, ilike, inArray, or, sql } from "drizzle-orm";
import { db } from "@/lib/db";
import { productImages, productInventory, products } from "@/lib/db/schema";

export type StudioProductRow = {
  id: string;
  name: string;
  subtitle: string;
  description: string;
  priceCents: number;
  active: boolean;
  image: string;
  stock: number;
  sku: string;
};

export async function listStudioProducts(storeId: string, query: { q?: string; status?: string; page?: number; pageSize?: number; sort?: string }) {
  const q = query.q?.trim() ?? "";
  const status = query.status ?? "all";
  const page = Math.max(1, query.page ?? 1);
  const pageSize = Math.min(48, Math.max(1, query.pageSize ?? 20));
  const sort = query.sort ?? "updated";
  return unstable_cache(async () => {
    const filters = [eq(products.storeId, storeId)];
    if (status === "active") filters.push(eq(products.active, true));
    if (status === "draft") filters.push(eq(products.active, false));
    if (q) {
      const like = `%${q}%`;
      filters.push(or(ilike(products.name, like), ilike(products.subtitle, like), ilike(products.sku, like), ilike(products.barcode, like))!);
    }
    const where = and(...filters);
    const [{ count }] = await db.select({ count: sql<number>`count(*)::int` }).from(products).where(where);
    const rows = await db
      .select({ id: products.id, name: products.name, subtitle: products.subtitle, description: products.description, priceCents: products.priceCents, active: products.active, sku: products.sku })
      .from(products)
      .where(where)
      .orderBy(sort === "name" ? asc(products.name) : desc(products.updatedAt))
      .limit(pageSize)
      .offset((page - 1) * pageSize);
    const ids = rows.map((product) => product.id);
    const [photos, stockRows] = ids.length === 0
      ? [[], []]
      : await Promise.all([
          db.select({ productId: productImages.productId, image: productImages.image }).from(productImages).where(inArray(productImages.productId, ids)).orderBy(asc(productImages.sort)),
          db.select({ productId: productInventory.productId, quantity: productInventory.quantity }).from(productInventory).where(inArray(productInventory.productId, ids)),
        ]);
    const catalogue: StudioProductRow[] = rows.map((product) => ({
      id: product.id,
      name: product.name,
      subtitle: product.subtitle,
      description: product.description,
      priceCents: product.priceCents,
      active: product.active,
      image: photos.find((photo) => photo.productId === product.id)?.image ?? "",
      stock: stockRows.filter((row) => row.productId === product.id).reduce((sum, row) => sum + row.quantity, 0),
      sku: product.sku,
    }));
    return { products: catalogue, total: count ?? 0, page, pageSize };
  }, ["studio-products", storeId, q, status, String(page), String(pageSize), sort], { revalidate: 20, tags: [`studio:${storeId}`] })();
}
