import { StudioUnavailable } from "@/components/commerce/studio-unavailable";
import { ProductWizard } from "@/components/commerce/wizard";
import { requireCommerce } from "@/lib/commerce/access";
import { logStudioError } from "@/lib/commerce/errors";
import { studioLimits } from "@/lib/db/ai-studio";
import { PLAN_LIMIT_PRESETS } from "@/lib/plan-limits";

export default async function ProductStudioPage({
  params,
  searchParams,
}: {
  params: Promise<{ slug: string }>;
  searchParams: Promise<{ batch?: string }>;
}) {
  const { slug } = await params;
  const query = await searchParams;
  const access = await requireCommerce(slug);
  if (!access.ok && (access.status === 503 || access.status >= 500)) {
    return <StudioUnavailable slug={slug} path="/product-studio" />;
  }
  const plan = access.ok ? access.store.plan : "link";
  const storePrompt = access.ok ? access.store.storePrompt : "";
  const currency = access.ok ? access.store.currency : "KES";
  const industry = access.ok ? access.store.industry : "apparel";
  let limits: Awaited<ReturnType<typeof studioLimits>> | null = null;
  if (access.ok) {
    try {
      limits = await studioLimits(access.store.id);
    } catch (error) {
      logStudioError({ scope: "studio.page.productStudio.limits", slug, storeId: access.store.id }, error);
    }
  }
  const fallback = PLAN_LIMIT_PRESETS[plan === "growth" || plan === "custom" ? plan : "link"];
  const photoLimits = {
    maxColours: limits?.maxColours ?? fallback.maxColours,
    maxPhotosPerColour: limits?.maxPhotosPerColour ?? fallback.maxPhotosPerColour,
    maxPhotosPerProduct: limits?.maxPhotosPerProduct ?? fallback.maxPhotosPerProduct,
  };
  return (
    <ProductWizard
      slug={slug}
      initialBatch={query.batch}
      memberPrices={plan !== "link"}
      storePrompt={storePrompt}
      currency={currency}
      industry={industry}
      photoLimits={photoLimits}
    />
  );
}
