import { redirect } from "next/navigation";
import { Accordion } from "@/components/admin/studio-extra";
import { PlanSettings, ShopSettingsPanels, StorePromptForm } from "@/components/commerce/shop-settings";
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
      {data ? <PlanSettings data={data} role={access.gate.staff.role} /> : null}
      {data ? (
        <Accordion title="Store prompt">
          <StorePromptForm data={data} />
        </Accordion>
      ) : null}
      {data ? <ShopSettingsPanels data={data} /> : null}
    </div>
  );
}
