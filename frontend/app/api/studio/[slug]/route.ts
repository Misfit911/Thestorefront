import { unstable_cache } from "next/cache";
import { and, count, eq, isNull, ne, notExists } from "drizzle-orm";
import { requireCommerce, shopCapacity } from "@/lib/commerce/access";
import { activeBatch } from "@/lib/commerce/batches";
import { listActivity } from "@/lib/commerce/activity";
import { inventorySnapshot } from "@/lib/commerce/inventory";
import { countPlacedOrders } from "@/lib/db/queries";
import { db } from "@/lib/db";
import { channelPosts, platformNotices, products, stockAlerts, storeNoticeReads } from "@/lib/db/schema";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);
  const [summary, batch, placedOrders, unseenAlerts, unreadNotices] = await Promise.all([
    unstable_cache(async () => {
      const [rows, stock, capacity, activity, instagramPosts, facebookPosts] = await Promise.all([
        db.select({ active: products.active, priceCents: products.priceCents, createdAt: products.createdAt, id: products.id }).from(products).where(eq(products.storeId, access.store.id)),
        inventorySnapshot(access.store.id),
        shopCapacity(access.store.id, access.store.plan),
        listActivity(access.store.id, { page: 1, pageSize: 8 }),
        db.select({ value: count() }).from(channelPosts).where(and(eq(channelPosts.storeId, access.store.id), eq(channelPosts.provider, "instagram"), eq(channelPosts.status, "published"))),
        db.select({ value: count() }).from(channelPosts).where(and(eq(channelPosts.storeId, access.store.id), eq(channelPosts.provider, "facebook"), eq(channelPosts.status, "published"))),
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
          instagramPosts: Number(instagramPosts[0]?.value ?? 0),
          facebookPosts: Number(facebookPosts[0]?.value ?? 0),
        },
        capacity,
        activity: activity.rows,
      };
    }, ["studio-home", access.store.id], { revalidate: 15, tags: [`studio:${access.store.id}`] })(),
    activeBatch(access.gate),
    countPlacedOrders(access.store.id),
    db.select({ value: count() }).from(stockAlerts).where(and(eq(stockAlerts.storeId, access.store.id), isNull(stockAlerts.seenAt))),
    db.select({ value: count() }).from(platformNotices).where(and(eq(platformNotices.storeId, access.store.id), ne(platformNotices.target, "instagram"), ne(platformNotices.target, "connection_request"), notExists(db.select({ one: count() }).from(storeNoticeReads).where(and(eq(storeNoticeReads.storeId, access.store.id), eq(storeNoticeReads.noticeId, platformNotices.id)))))),
  ]);
  const { counts, capacity, activity } = summary;
  return Response.json({
    shop: { id: access.store.id, name: access.store.companyName, plan: access.store.plan, slug: access.store.slug, logo: access.store.logo, currency: access.store.currency, timezone: access.store.timezone, industry: access.store.industry, catalogueReady: access.store.catalogueReady },
    staff: { fullName: access.gate.staff.fullName, role: access.gate.staff.role },
    counts,
    capacity,
    activity,
    badges: {
      orders: placedOrders,
      alerts: Number(unseenAlerts[0]?.value ?? 0) + Number(unreadNotices[0]?.value ?? 0),
    },
    batch: batch ? { id: batch.id, status: batch.status, done: batch.done, total: batch.total } : null,
  });
}
