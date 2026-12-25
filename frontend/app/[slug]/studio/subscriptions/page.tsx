import { Check } from "lucide-react";
import { redirect } from "next/navigation";
import { StudioUnavailable } from "@/components/commerce/studio-unavailable";
import { requireCommerce } from "@/lib/commerce/access";
import { HOMEPAGE_FEATURES, planOffer, trialDaysLeft } from "@/lib/plans";

function getPlanFeatures(planId: keyof typeof HOMEPAGE_FEATURES): string[] {
  const skipped = new Set(["Everything in Link", "Everything in Growth", "AI assistant"]);

  // Exclude lower-tier limits when higher tiers upgrade them
  const superseded = new Set<string>();
  if (planId === "growth" || planId === "custom") {
    superseded.add("Up to 30 active products");
    superseded.add("Up to 5 categories");
  }
  if (planId === "custom") {
    superseded.add("Up to 150 active products");
    superseded.add("Up to 10 categories");
  }

  const orderedIds: (keyof typeof HOMEPAGE_FEATURES)[] =
    planId === "link"
      ? ["link"]
      : planId === "growth"
        ? ["link", "growth"]
        : ["link", "growth", "custom"];

  const combined: string[] = [];
  const seen = new Set<string>();

  for (const id of orderedIds) {
    for (const feature of HOMEPAGE_FEATURES[id]) {
      if (skipped.has(feature) || superseded.has(feature) || seen.has(feature)) continue;
      seen.add(feature);
      combined.push(feature);
    }
  }

  return ["AI assistant", ...combined];
}

export default async function SubscriptionsPage({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const access = await requireCommerce(slug);
  if (!access.ok) {
    if (access.status === 503 || access.status >= 500) {
      return <StudioUnavailable slug={slug} path="/subscriptions" />;
    }
    redirect("/studio");
  }
  const offer = planOffer(access.store.plan);
  const features = getPlanFeatures(offer.id);
  const trialDays = access.store.subscriptionStatus === "trial" ? trialDaysLeft(access.store.trialEndsAt) : null;
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Subscriptions</h1>
      {trialDays !== null ? <p className="text-sm text-muted">free trial ends in &quot;{trialDays}&quot; days</p> : null}
      <p className="text-sm text-muted">Current plan</p>
      <h2 className="text-2xl font-semibold">{offer.name}</h2>
      <ul className="space-y-2">
        {features.map((feature) => (
          <li key={feature} className="flex items-start gap-2 text-sm">
            <Check className="mt-0.5 h-4 w-4 shrink-0 text-emerald-600" aria-hidden />
            <span>{feature}</span>
          </li>
        ))}
      </ul>
    </div>
  );
}
