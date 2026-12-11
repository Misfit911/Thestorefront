import { redirect } from "next/navigation";
import { DraftsView } from "@/components/commerce/drafts-view";
import { requireCommerce } from "@/lib/commerce/access";
import { listStudioProducts } from "@/lib/commerce/product-list";
import { storeCatalogue } from "@/lib/db/ai-generations";

export default async function DraftsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) redirect("/studio");
  const [list, catalogue] = await Promise.all([
    listStudioProducts(access.store.id, { status: "draft", page: 1, pageSize: 48 }),
    storeCatalogue(access.store.id),
  ]);
  return <DraftsView slug={slug} products={list.products} catalogue={catalogue} memberPrices={access.store.plan !== "link"} currency={access.store.currency} industry={access.store.industry} />;
}
