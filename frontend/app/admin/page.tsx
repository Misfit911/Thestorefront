import { Studio } from "@/app/admin/studio";
import { ensureLegacyStorePasswords } from "@/lib/db/mutations";
import { runDueAlerts } from "@/lib/alerts";
import { countPlacedOrders, getAdminCatalog, listManageStores, listPendingApplications, listUnseenStockAlerts, loadPlatformSettings, storeOrderStats } from "@/lib/db/queries";
import { db } from "@/lib/db";
import { platformNotices, storeConnectionRequests } from "@/lib/db/schema";
import { and, eq, inArray, isNull } from "drizzle-orm";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function AdminPage({ searchParams }: { searchParams: Promise<{ store?: string; tab?: string }> }) {
  const query = await searchParams;
  let loaded: Awaited<ReturnType<typeof loadStudioData>>;
  try {
    loaded = await loadStudioData(query);
  } catch (error) {
    console.error("Studio load failed", error);
    return (
      <main className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="text-2xl font-medium">Studio could not load</h1>
        <p className="mt-3 text-sm text-muted">The database is temporarily unavailable. Refresh the page to try again.</p>
      </main>
    );
  }
  return <Studio {...loaded} />;
}

async function loadStudioData(query: { store?: string; tab?: string }) {
  // Background maintenance must never take the studio offline.
  await Promise.allSettled([ensureLegacyStorePasswords(), runDueAlerts()]).then((results) => {
    for (const result of results) {
      if (result.status === "rejected") console.error("Studio maintenance failed", result.reason);
    }
  });
  const [platform, stores, applications, alerts, placedCount, legacyRequests, connectionRequests] = await Promise.all([
    loadPlatformSettings(),
    listManageStores(),
    listPendingApplications(),
    listUnseenStockAlerts(null),
    countPlacedOrders(null),
    db.select({ id: platformNotices.id, title: platformNotices.title, body: platformNotices.body }).from(platformNotices).where(inArray(platformNotices.target, ["instagram", "application", "connection_request"])),
    db.select().from(storeConnectionRequests).where(and(eq(storeConnectionRequests.status, "pending"), isNull(storeConnectionRequests.seenAt))),
  ]);
  const requestItems = [
    ...connectionRequests.map((r) => ({
      id: r.id,
      title: `${r.provider === "instagram" ? "Instagram" : "Facebook"} connection request`,
      body: `Instagram link: ${r.instagramLink || "(not set)"}. Facebook page link: ${r.facebookPageLink || "(not set)"}.`,
    })),
    ...legacyRequests.map((r) => ({ id: r.id, title: r.title, body: r.body })),
  ];
  // de-dupe by id
  const seenIds = new Set<string>();
  const deduped = requestItems.filter((r) => (seenIds.has(r.id) ? false : (seenIds.add(r.id), true)));
  const selected = query.store ? stores.find((store) => store.slug === query.store) ?? null : null;
  const data = selected ? await getAdminCatalog(selected.id) : null;
  const storeAlerts = selected ? alerts.filter((alert) => alert.storeId === selected.id) : alerts;
  const [selectedPlacedCount, selectedOrderStats] = selected
    ? await Promise.all([countPlacedOrders(selected.id), storeOrderStats(selected.id)])
    : [placedCount, { todayCents: 0, placedCents: 0 }];
  return {
    mode: "platform" as const,
    platform: platform ?? { companyName: "Customs KE", logo: "" },
    stores,
    data,
    applications,
    instagramRequests: deduped,
    alerts: storeAlerts,
    placedCount: selectedPlacedCount,
    orderStats: selectedOrderStats,
    initialTab: query.tab,
  };
}
