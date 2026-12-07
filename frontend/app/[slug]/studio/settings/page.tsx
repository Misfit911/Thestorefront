import { redirect } from "next/navigation";
import { ShopSettingsPanels } from "@/app/admin/studio";
import { SettingsView } from "@/components/commerce/views";
import { requireCommerce } from "@/lib/commerce/access";
import { getAdminCatalog } from "@/lib/db/queries";

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) redirect("/studio");
  const data = await getAdminCatalog(access.store.id);
  return (
    <div className="space-y-6">
      <SettingsView slug={slug} />
      {data ? <ShopSettingsPanels data={data} /> : null}
    </div>
  );
}
