import { redirect } from "next/navigation";
import { ProductsView } from "@/components/commerce/views";
import { requireCommerce } from "@/lib/commerce/access";
import { listStudioProducts } from "@/lib/commerce/product-list";

export default async function ProductsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) redirect("/studio");
  const initial = await listStudioProducts(access.store.id, { page: 1, pageSize: 20, status: "active" });
  return <ProductsView slug={slug} initial={initial} />;
}
