import { redirect } from "next/navigation";
import { OrdersPanel } from "@/app/admin/orders-panel";
import { requireCommerce } from "@/lib/commerce/access";

export default async function OrdersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) redirect("/studio");
  return <OrdersPanel storeId={access.store.id} />;
}
