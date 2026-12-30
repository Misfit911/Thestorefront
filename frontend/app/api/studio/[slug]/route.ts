import { unstable_cache } from "next/cache";
import { and, count, eq, isNull, ne, notExists, sql } from "drizzle-orm";
import { requireCommerce, shopCapacity } from "@/lib/commerce/access";
import { activeBatch } from "@/lib/commerce/batches";
import { listActivity, type ActivityRow } from "@/lib/commerce/activity";
import { productSlotMessage, slotsLeft } from "@/lib/commerce/draft";
import { logStudioError, safeStudioErrorResponse } from "@/lib/commerce/errors";
import { readInventory } from "@/lib/commerce/inventory";
import { countPlacedOrders } from "@/lib/db/queries";
import { db } from "@/lib/db";
import { channelPosts, platformNotices, products, stockAlerts, storeNoticeReads } from "@/lib/db/schema";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type SummaryPayload = {
  counts: {
    total: number;
    active: number;
    drafts: number;
    low: number;
    publishedThisMonth: number;
    inventoryValue: number;
    instagramPosts: number;
    facebookPosts: number;
  };
  capacity: {
    active: number;
    total: number;
    left: number | null;
    message: string;
  };
  activity: ActivityRow[];
  degraded: boolean;
};

async function computeStudioSummary(storeId: string, plan: string): Promise<SummaryPayload> {
  const start = new Date();
  start.setDate(1);
  start.setHours(0, 0, 0, 0);

  // Fetch products once per store to avoid duplicate queries and pool saturation.
  const productRows = await db
    .select({
      id: products.id,
      name: products.name,
      active: products.active,
      priceCents: products.priceCents,
      sku: products.sku,
      barcode: products.barcode,
      createdAt: products.createdAt,
      updatedAt: products.updatedAt,
    })
    .from(products)
    .where(eq(products.storeId, storeId));

  const [stockResult, activityResult, igResult, fbResult] = await Promise.allSettled([
    readInventory(storeId, productRows),
    listActivity(storeId, { page: 1, pageSize: 8 }),
    db
      .select({ value: count() })
      .from(channelPosts)
      .where(and(eq(channelPosts.storeId, storeId), eq(channelPosts.provider, "instagram"), eq(channelPosts.status, "published"))),
    db
      .select({ value: count() })
      .from(channelPosts)
      .where(and(eq(channelPosts.storeId, storeId), eq(channelPosts.provider, "facebook"), eq(channelPosts.status, "published"))),
  ]);

  let degraded = false;
  if (stockResult.status === "rejected") {
    degraded = true;
    logStudioError({ scope: "api.studio.summary.inventory", storeId }, stockResult.reason);
  }
  if (activityResult.status === "rejected") {
    degraded = true;
    logStudioError({ scope: "api.studio.summary.activity", storeId }, activityResult.reason);
  }
  if (igResult.status === "rejected") {
    degraded = true;
    logStudioError({ scope: "api.studio.summary.instagramPosts", storeId }, igResult.reason);
  }
  if (fbResult.status === "rejected") {
    degraded = true;
    logStudioError({ scope: "api.studio.summary.facebookPosts", storeId }, fbResult.reason);
  }

  const stock = stockResult.status === "fulfilled" ? stockResult.value : { rows: [], low: 0 };
  const activity = activityResult.status === "fulfilled" ? activityResult.value.rows : [];
  const price = new Map(productRows.map((row) => [row.id, row.priceCents]));
  const active = productRows.filter((row) => row.active).length;

  return {
    counts: {
      total: productRows.length,
      active,
      drafts: productRows.length - active,
      low: stock.low,
      publishedThisMonth: productRows.filter((row) => {
        if (!row.active) return false;
        const created = row.createdAt instanceof Date ? row.createdAt : new Date(row.createdAt);
        return !Number.isNaN(created.getTime()) && created >= start;
      }).length,
      inventoryValue: stock.rows.reduce((sum, row) => sum + row.available * (price.get(row.productId) ?? 0), 0),
      instagramPosts: igResult.status === "fulfilled" ? Number(igResult.value[0]?.value ?? 0) : 0,
      facebookPosts: fbResult.status === "fulfilled" ? Number(fbResult.value[0]?.value ?? 0) : 0,
    },
    capacity: {
      active,
      total: productRows.length,
      left: slotsLeft(plan, active),
      message: productSlotMessage(plan, active),
    },
    activity,
    degraded,
  };
}

function getCachedStudioSummary(storeId: string, plan: string) {
  return unstable_cache(
    () => computeStudioSummary(storeId, plan),
    ["studio-home", storeId, plan],
    { revalidate: 15, tags: [`studio:${storeId}`] },
  )();
}

function shopPayload(store: { id: string; companyName: string; plan: string; slug: string; logo: string; currency: string; timezone: string; industry: string; catalogueReady: boolean }) {
  return {
    id: store.id,
    name: store.companyName,
    plan: store.plan,
    slug: store.slug,
    logo: store.logo,
    currency: store.currency,
    timezone: store.timezone,
    industry: store.industry,
    catalogueReady: store.catalogueReady,
  };
}

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    ({ slug } = await context.params);
  } catch (error) {
    return safeStudioErrorResponse(error, "api.studio.params");
  }
  const light = new URL(request.url).searchParams.get("scope") === "status";

  const access = await requireCommerce(slug);
  if (!access.ok) {
    return Response.json(
      { error: access.error },
      {
        status: access.status,
        headers: {
          "Cache-Control": "no-store",
          ...(access.status === 503 ? { "Retry-After": "10" } : {}),
        },
      },
    );
  }

  const storeId = access.store.id;

  try {
    const badgeQueries = [
      countPlacedOrders(storeId).catch((error) => {
        logStudioError({ scope: "api.studio.placedOrders", slug, storeId }, error);
        return 0;
      }),
      db
        .select({ value: count() })
        .from(stockAlerts)
        .where(and(eq(stockAlerts.storeId, storeId), isNull(stockAlerts.seenAt)))
        .catch((error) => {
          logStudioError({ scope: "api.studio.stockAlerts", slug, storeId }, error);
          return [{ value: 0 }];
        }),
      db
        .select({ value: count() })
        .from(platformNotices)
        .where(
          and(
            eq(platformNotices.storeId, storeId),
            ne(platformNotices.target, "instagram"),
            ne(platformNotices.target, "connection_request"),
            notExists(
              db
                .select({ one: sql`1` })
                .from(storeNoticeReads)
                .where(and(eq(storeNoticeReads.storeId, storeId), eq(storeNoticeReads.noticeId, platformNotices.id))),
            ),
          ),
        )
        .catch((error) => {
          logStudioError({ scope: "api.studio.unreadNotices", slug, storeId }, error);
          return [{ value: 0 }];
        }),
      activeBatch(access.gate).catch((error) => {
        logStudioError({ scope: "api.studio.activeBatch", slug, storeId }, error);
        return null;
      }),
    ] as const;

    if (light) {
      const [capacity, batchResult, ordersResult, alertsResult, noticesResult] = await Promise.all([
        shopCapacity(storeId, access.store.plan).catch((error) => {
          logStudioError({ scope: "api.studio.status.capacity", slug, storeId }, error);
          return { active: 0, total: 0, left: null, message: "Checking your plan…" };
        }),
        badgeQueries[3],
        badgeQueries[0],
        badgeQueries[1],
        badgeQueries[2],
      ]);
      return Response.json(
        {
          shop: shopPayload(access.store),
          staff: { fullName: access.gate.staff.fullName, role: access.gate.staff.role },
          capacity,
          badges: {
            orders: ordersResult,
            alerts: Number(alertsResult[0]?.value ?? 0),
          },
          batch: batchResult ? { id: batchResult.id, status: batchResult.status, done: batchResult.done, total: batchResult.total } : null,
        },
        { headers: { "Cache-Control": "no-store" } },
      );
    }

    const [summary, batchResult, ordersResult, alertsResult, noticesResult] = await Promise.all([
      getCachedStudioSummary(storeId, access.store.plan),
      badgeQueries[3],
      badgeQueries[0],
      badgeQueries[1],
      badgeQueries[2],
    ]);

    return Response.json(
      {
        shop: shopPayload(access.store),
        staff: { fullName: access.gate.staff.fullName, role: access.gate.staff.role },
        counts: summary.counts,
        capacity: summary.capacity,
        activity: summary.activity,
        badges: {
          orders: ordersResult,
          alerts: Number(alertsResult[0]?.value ?? 0),
        },
        batch: batchResult ? { id: batchResult.id, status: batchResult.status, done: batchResult.done, total: batchResult.total } : null,
        ...(summary.degraded ? { degraded: true } : {}),
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return safeStudioErrorResponse(error, "api.studio.get", { slug, storeId });
  }
}
