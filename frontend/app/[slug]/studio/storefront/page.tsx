import { redirect } from "next/navigation";
import { StorefrontPanels } from "@/app/admin/studio";
import { StudioUnavailable } from "@/components/commerce/studio-unavailable";
import { requireCommerce } from "@/lib/commerce/access";
import { logStudioError } from "@/lib/commerce/errors";
import { getAdminCatalog } from "@/lib/db/queries";

export default async function StorefrontStudioPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) {
    if (access.status === 503 || access.status >= 500) {
      return <StudioUnavailable slug={slug} path="/storefront" />;
    }
    redirect("/studio");
  }
  let data: Awaited<ReturnType<typeof getAdminCatalog>> | null = null;
  try {
    data = await getAdminCatalog(access.store.id);
  } catch (error) {
    logStudioError({ scope: "studio.page.storefront.catalog", slug, storeId: access.store.id }, error);
    return <StudioUnavailable slug={slug} path="/storefront" />;
  }
  if (!data) redirect("/studio");
  return <StorefrontPanels data={data} />;
}
