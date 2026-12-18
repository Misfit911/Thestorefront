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
  let loadFailed = false;
  let platform: Awaited<ReturnType<typeof loadPlatformSettings>> = null;
  let stores: Awaited<ReturnType<typeof listManageStores>> = [];
  let applications: Awaited<ReturnType<typeof listPendingApplications>> = [];
  let alerts: Awaited<ReturnType<typeof listUnseenStockAlerts>> = [];
  let placedCount = 0;
  let deduped: { id: string; title: string; body: string }[] = [];
  let selected: (Awaited<ReturnType<typeof listManageStores>>[number] | null) = null;
  let data: Awaited<ReturnType<typeof getAdminCatalog>> | null = null;
  let storeAlerts: Awaited<ReturnType<typeof listUnseenStockAlerts>> = [];
  let selectedPlacedCount = 0;
  let orderStats: Awaited<ReturnType<typeof storeOrderStats>> = { todayCents: 0, placedCents: 0 };
  try {
    await ensureLegacyStorePasswords();
    await runDueAlerts();
    const [legacyRequests, connectionRequests] = await Promise.all([
      db.select({ id: platformNotices.id, title: platformNotices.title, body: platformNotices.body }).from(platformNotices).where(inArray(platformNotices.target, ["instagram", "application", "connection_request"])),
      db.select().from(storeConnectionRequests).where(and(eq(storeConnectionRequests.status, "pending"), isNull(storeConnectionRequests.seenAt))),
    ]);
    [platform, stores, applications, alerts, placedCount] = await Promise.all([
      loadPlatformSettings(),
      listManageStores(),
      listPendingApplications(),
      listUnseenStockAlerts(null),
      countPlacedOrders(null),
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
    deduped = requestItems.filter((r) => (seenIds.has(r.id) ? false : (seenIds.add(r.id), true)));
    selected = query.store ? stores.find((store) => store.slug === query.store) ?? null : null;
    data = selected ? await getAdminCatalog(selected.id) : null;
    const selectedId = selected?.id;
storeAlerts = selectedId ? alerts.filter((alert) => alert.storeId === selectedId) : alerts;
    selectedPlacedCount = selected ? await countPlacedOrders(selected.id) : placedCount;
    orderStats = selected ? await storeOrderStats(selected.id) : { todayCents: 0, placedCents: 0 };
  } catch (error) {
    console.error(error);
    loadFailed = true;
  }

  if (loadFailed) {
    return (
      <main className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="text-2xl font-medium">Studio is not ready</h1>
        <p className="mt-3 text-sm text-muted">The database needs to be migrated and seeded before the studio can open.</p>
      </main>
    );
  }

  return (
    <Studio
      mode="platform"
      platform={platform ?? { companyName: "Customs KE", logo: "" }}
      stores={stores}
      data={data}
      applications={applications}
      instagramRequests={deduped}
      alerts={storeAlerts}
      placedCount={selected ? selectedPlacedCount : placedCount}
      orderStats={orderStats}
      initialTab={query.tab}
    />
  );
}
