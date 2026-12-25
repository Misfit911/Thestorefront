import { redirect } from "next/navigation";
import { DraftsView } from "@/components/commerce/drafts-view";
import { StudioUnavailable } from "@/components/commerce/studio-unavailable";
import { requireCommerce } from "@/lib/commerce/access";
import { logStudioError } from "@/lib/commerce/errors";
import { listStudioProducts } from "@/lib/commerce/product-list";
import { storeCatalogue } from "@/lib/db/ai-generations";

export default async function DraftsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) {
    if (access.status === 503 || access.status >= 500) {
      return <StudioUnavailable slug={slug} path="/drafts" />;
    }
    redirect("/studio");
  }
  let list: Awaited<ReturnType<typeof listStudioProducts>>;
  let catalogue: Awaited<ReturnType<typeof storeCatalogue>>;
  try {
    [list, catalogue] = await Promise.all([
      listStudioProducts(access.store.id, { status: "draft", page: 1, pageSize: 48 }),
      storeCatalogue(access.store.id),
    ]);
  } catch (error) {
    logStudioError({ scope: "studio.page.drafts", slug, storeId: access.store.id }, error);
    return <StudioUnavailable slug={slug} path="/drafts" />;
  }
  return (
    <DraftsView
      slug={slug}
      products={list.products}
      catalogue={catalogue}
      memberPrices={access.store.plan !== "link"}
      currency={access.store.currency}
      industry={access.store.industry}
    />
  );
}
