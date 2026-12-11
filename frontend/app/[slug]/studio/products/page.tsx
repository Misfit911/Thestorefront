import { redirect } from "next/navigation";
import { CommerceProducts } from "@/components/commerce/commerce-products";
import { requireCommerce } from "@/lib/commerce/access";
import { getAdminCatalog, listUnseenStockAlerts } from "@/lib/db/queries";

export default async function ProductsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) redirect("/studio");
  const [data, alerts] = await Promise.all([getAdminCatalog(access.store.id), listUnseenStockAlerts(access.store.id)]);
  if (!data) redirect("/studio");
  return <CommerceProducts slug={slug} data={data} alerts={alerts} />;
}
