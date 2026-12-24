import { redirect } from "next/navigation";
import { cookies } from "next/headers";
import { Studio } from "@/app/admin/studio";
import { readStoreSession, STORE_ADMIN_COOKIE } from "@/lib/auth";
import { runDueAlerts } from "@/lib/alerts";
import { countPlacedOrders, getAdminCatalog, getStoreBySlug, listUnseenStockAlerts, storeOrderStats } from "@/lib/db/queries";

export const dynamic = "force-dynamic";
export const runtime = "nodejs";

export default async function StoreAdminPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ tab?: string }> }) {
  const { slug } = await params;
  const { tab } = await searchParams;
  const store = await getStoreBySlug(slug);
  if (!store) redirect("/");
  const jar = await cookies();
  const session = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  if (!session || session.storeId !== store.id || session.slug !== store.slug || !store.adminAccessEnabled) {
    redirect(`/${slug}/admin/login${store.adminAccessEnabled ? "" : "?disabled=1"}`);
  }
  let data: Awaited<ReturnType<typeof getAdminCatalog>>;
  let alerts: Awaited<ReturnType<typeof listUnseenStockAlerts>>;
  let placedCount: number;
  let orderStats: Awaited<ReturnType<typeof storeOrderStats>>;
  try {
    // Background alerts must never take this studio offline.
    await runDueAlerts().catch((error) => console.error("Stock alerts failed", error));
    [data, alerts, placedCount, orderStats] = await Promise.all([
      getAdminCatalog(store.id),
      listUnseenStockAlerts(store.id),
      countPlacedOrders(store.id),
      storeOrderStats(store.id),
    ]);
  } catch (error) {
    console.error("Store studio load failed", error);
    return (
      <main className="mx-auto max-w-md px-6 py-24 text-center">
        <h1 className="text-2xl font-medium">Studio could not load</h1>
        <p className="mt-3 text-sm text-muted">The database is temporarily unavailable. Refresh the page to try again.</p>
      </main>
    );
  }
  return <Studio mode="store" platform={{ companyName: store.companyName, logo: store.logo }} stores={[]} data={data} alerts={alerts} placedCount={placedCount} orderStats={orderStats} initialTab={tab} />;
}
