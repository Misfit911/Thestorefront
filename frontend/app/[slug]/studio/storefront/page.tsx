import { redirect } from "next/navigation";
import { StorefrontPanels } from "@/app/admin/studio";
import { requireCommerce } from "@/lib/commerce/access";
import { getAdminCatalog } from "@/lib/db/queries";

export default async function StorefrontStudioPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) redirect("/studio");
  const data = await getAdminCatalog(access.store.id);
  if (!data) redirect("/studio");
  return <StorefrontPanels data={data} />;
}
