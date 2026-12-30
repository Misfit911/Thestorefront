import { redirect } from "next/navigation";
import { Accordion } from "@/components/admin/studio-extra";
import { PlanSettings, ShopSettingsPanels, StorePromptForm } from "@/components/commerce/shop-settings";
import { StudioUnavailable } from "@/components/commerce/studio-unavailable";
import { DeleteAccount } from "@/components/commerce/delete-account";
import { SettingsView } from "@/components/commerce/views";
import { requireCommerce } from "@/lib/commerce/access";
import { logStudioError } from "@/lib/commerce/errors";
import { getAdminSettings } from "@/lib/db/queries";

export default async function SettingsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) {
    if (access.status === 503 || access.status >= 500) {
      return <StudioUnavailable slug={slug} path="/settings" />;
    }
    redirect("/studio");
  }
  let data: Awaited<ReturnType<typeof getAdminSettings>> | null = null;
  try {
    data = await getAdminSettings(access.store.id);
  } catch (error) {
    logStudioError({ scope: "studio.page.settings.catalog", slug, storeId: access.store.id }, error);
  }
  return (
    <div className="space-y-6">
      <SettingsView slug={slug} />
      <DeleteAccount slug={slug} role={access.gate.staff.role} />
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
