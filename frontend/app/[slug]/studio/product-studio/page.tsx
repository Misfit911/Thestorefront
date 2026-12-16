import { ProductWizard } from "@/components/commerce/wizard";
import { requireCommerce } from "@/lib/commerce/access";
import { studioLimits } from "@/lib/db/ai-studio";
import { PLAN_LIMIT_PRESETS } from "@/lib/plan-limits";

export default async function ProductStudioPage({ params, searchParams }: { params: Promise<{ slug: string }>; searchParams: Promise<{ batch?: string }> }) {
  const { slug } = await params;
  const query = await searchParams;
  const access = await requireCommerce(slug);
  const plan = access.ok ? access.store.plan : "link";
  const storePrompt = access.ok ? access.store.storePrompt : "";
  const currency = access.ok ? access.store.currency : "KES";
  const industry = access.ok ? access.store.industry : "apparel";
  const limits = access.ok ? await studioLimits(access.store.id) : null;
  const fallback = PLAN_LIMIT_PRESETS[plan === "growth" || plan === "custom" ? plan : "link"];
  const photoLimits = {
    maxColours: limits?.maxColours ?? fallback.maxColours,
    maxPhotosPerColour: limits?.maxPhotosPerColour ?? fallback.maxPhotosPerColour,
    maxPhotosPerProduct: limits?.maxPhotosPerProduct ?? fallback.maxPhotosPerProduct,
  };
  return <ProductWizard slug={slug} initialBatch={query.batch} memberPrices={plan !== "link"} storePrompt={storePrompt} currency={currency} industry={industry} photoLimits={photoLimits} />;
}
