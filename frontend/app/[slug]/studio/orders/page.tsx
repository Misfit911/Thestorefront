import { redirect } from "next/navigation";
import { OrdersPanel } from "@/app/admin/orders-panel";
import { StudioUnavailable } from "@/components/commerce/studio-unavailable";
import { requireCommerce } from "@/lib/commerce/access";

export default async function OrdersPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) {
    if (access.status === 503 || access.status >= 500) {
      return <StudioUnavailable slug={slug} path="/orders" />;
    }
    redirect("/studio");
  }
  return <OrdersPanel storeId={access.store.id} />;
}
