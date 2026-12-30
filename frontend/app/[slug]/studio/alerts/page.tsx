import { redirect } from "next/navigation";
import { StudioUnavailable } from "@/components/commerce/studio-unavailable";
import { requireCommerce } from "@/lib/commerce/access";
import { logStudioError } from "@/lib/commerce/errors";
import { readInventory } from "@/lib/commerce/inventory";
import { markStoreStockAlertsSeen, recordLowStock } from "@/lib/alerts";

export default async function AlertsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) {
    if (access.status === 503 || access.status >= 500) {
      return <StudioUnavailable slug={slug} path="/alerts" />;
    }
    redirect("/studio");
  }

  let notices: { productId: string; name: string; colorName: string; sizeLabel: string; available: number }[] = [];
  try {
    const stock = await readInventory(access.store.id);
    notices = stock.rows
      .filter((row) => row.available <= 2)
      .map((row) => ({
        productId: row.productId,
        name: row.name,
        colorName: row.colorName,
        sizeLabel: row.sizeLabel,
        available: row.available,
      }));
    await Promise.all(notices.map((row) => recordLowStock(access.store.id, row.productId, row.colorName, row.sizeLabel, row.name, row.available, false).catch(() => undefined)));
    await markStoreStockAlertsSeen(access.store.id);
  } catch (error) {
    logStudioError({ scope: "studio.page.alerts.list", slug, storeId: access.store.id }, error);
    return <StudioUnavailable slug={slug} path="/alerts" />;
  }

  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">System notices</h1>
      {notices.length === 0 ? <p className="text-sm text-muted">No low-stock notices.</p> : null}
      <ul className="space-y-2">
        {notices.map((notice) => (
          <li key={`${notice.productId}:${notice.colorName}:${notice.sizeLabel}`} className="rounded-xl border border-line p-3">
            <p className="text-sm font-medium">{notice.available <= 0 ? "Sold out" : "Low stock"}</p>
            <p className="mt-1 text-sm">{[notice.name, notice.colorName, notice.sizeLabel].filter(Boolean).join(" · ")}</p>
            <p className="mt-2 text-xs text-muted">{notice.available <= 0 ? "0 available" : `${notice.available} available`}</p>
          </li>
        ))}
      </ul>
    </div>
  );
}
