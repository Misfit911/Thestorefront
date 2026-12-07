import { unstable_cache } from "next/cache";
import { eq } from "drizzle-orm";
import { requireCommerce, shopCapacity } from "@/lib/commerce/access";
import { activeBatch } from "@/lib/commerce/batches";
import { listActivity } from "@/lib/commerce/activity";
import { inventorySnapshot } from "@/lib/commerce/inventory";
import { db } from "@/lib/db";
import { products } from "@/lib/db/schema";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const [summary, batch] = await Promise.all([
    unstable_cache(async () => {
      const [rows, stock, capacity, activity] = await Promise.all([
        db.select({ active: products.active, priceCents: products.priceCents, createdAt: products.createdAt, id: products.id }).from(products).where(eq(products.storeId, access.store.id)),
        inventorySnapshot(access.store.id),
        shopCapacity(access.store.id, access.store.plan),
        listActivity(access.store.id, { page: 1, pageSize: 8 }),
      ]);
      const price = new Map(rows.map((row) => [row.id, row.priceCents]));
      const active = rows.filter((row) => row.active).length;
      return {
        counts: {
          total: rows.length,
          active,
          drafts: rows.length - active,
          low: stock.low,
          publishedThisMonth: rows.filter((row) => row.active && row.createdAt >= start).length,
          inventoryValue: stock.rows.reduce((sum, row) => sum + row.available * (price.get(row.productId) ?? 0), 0),
        },
        capacity,
        activity: activity.rows,
      };
    }, ["studio-home", access.store.id], { revalidate: 15, tags: [`studio:${access.store.id}`] })(),
    activeBatch(access.gate),
  ]);
  const { counts, capacity, activity } = summary;
  return Response.json({
    shop: { id: access.store.id, name: access.store.companyName, plan: access.store.plan, slug: access.store.slug, logo: access.store.logo },
    staff: { fullName: access.gate.staff.fullName, role: access.gate.staff.role },
    counts,
    capacity,
    activity,
    batch: batch ? { id: batch.id, status: batch.status, done: batch.done, total: batch.total } : null,
  });
}
