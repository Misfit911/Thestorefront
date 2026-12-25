import { redirect } from "next/navigation";
import { CommerceProducts } from "@/components/commerce/commerce-products";
import { StudioUnavailable } from "@/components/commerce/studio-unavailable";
import { requireCommerce } from "@/lib/commerce/access";
import { logStudioError } from "@/lib/commerce/errors";
import { getAdminCatalog, listUnseenStockAlerts } from "@/lib/db/queries";

export default async function ProductsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) {
    if (access.status === 503 || access.status >= 500) {
      return <StudioUnavailable slug={slug} path="/products" />;
    }
    redirect("/studio");
  }
  let data: Awaited<ReturnType<typeof getAdminCatalog>> | null = null;
  try {
    data = await getAdminCatalog(access.store.id);
  } catch (error) {
    logStudioError({ scope: "studio.page.products.catalog", slug, storeId: access.store.id }, error);
    return <StudioUnavailable slug={slug} path="/products" />;
  }
  if (!data) redirect("/studio");

  let alerts: Awaited<ReturnType<typeof listUnseenStockAlerts>> = [];
  try {
    alerts = await listUnseenStockAlerts(access.store.id);
  } catch (error) {
    logStudioError({ scope: "studio.page.products.alerts", slug, storeId: access.store.id }, error);
  }

  return <CommerceProducts slug={slug} data={data} alerts={alerts} />;
}
