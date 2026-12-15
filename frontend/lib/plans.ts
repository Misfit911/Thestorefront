export const PLAN_IDS = ["link", "growth", "custom"] as const;
export type PlanId = (typeof PLAN_IDS)[number];

export type PlanOffer = {
  id: PlanId;
  name: string;
  monthlyKes: number;
  setupKes: number;
  setupOptional: boolean;
  productCap: number | null;
  features: string[];
};

export const PLANS: Record<PlanId, PlanOffer> = {
  link: {
    id: "link",
    name: "Link",
    monthlyKes: 799,
    setupKes: 1000,
    setupOptional: true,
    productCap: 30,
    features: [
      "Live catalogue",
      "Studio for products, stock, and orders",
      "Place-order checkout with delivery details",
      "Order alerts on the seller’s phone",
      "Up to 30 active products",
      "5 departments",
    ],
  },
  growth: {
    id: "growth",
    name: "Growth",
    monthlyKes: 1999,
    setupKes: 2000,
    setupOptional: true,
    productCap: 150,
    features: [
      "Everything in Link",
      "Up to 150 active products",
      "Member prices",
      "Email marketing/Newsletter",
      "Buyer order tracking via email",
    ],
  },
  custom: {
    id: "custom",
    name: "Custom Brand",
    monthlyKes: 4499,
    setupKes: 0,
    setupOptional: false,
    productCap: null,
    features: [
      "Everything in Growth",
      "Unlimited products",
      "Catalogue loaded for you",
      "Business rules set up",
    ],
  },
};

export const TRIAL_MS = 30 * 24 * 60 * 60 * 1000;
export const GRACE_MS = 7 * 24 * 60 * 60 * 1000;

export function isPlanId(value: string): value is PlanId {
  return value === "link" || value === "growth" || value === "custom";
}

export const HOMEPAGE_FEATURES: Record<PlanId, string[]> = {
  link: [
    "AI assistant",
    "Product links",
    "Mobile-friendly online store",
    "Live product catalogue",
    "Product, stock and order management",
    "Customer checkout with delivery details",
    "Instant order notifications",
    "Up to 30 active products",
    "Up to 5 categories",
    "Shareable shop link",
  ],
  growth: [
    "Everything in Link",
    "AI assistant",
    "Up to 150 active products",
    "Up to 10 categories",
    "M-Pesa and card payment integration",
    "Customer discounts and member pricing",
    "Email marketing and newsletters",
    "Customer order tracking by email",
    "Enhanced customer communication",
  ],
  custom: [
    "AI assistant",
    "Everything in Growth",
    "Unlimited active products",
    "Unlimited categories",
    "Assisted product catalogue upload",
    "Customised storefront design",
    "Tailored business and checkout rules",
    "Advanced delivery fee calculator",
    "Priority customer support",
    "Personalised onboarding",
  ],
};

export function planOffer(plan: string) {
  return isPlanId(plan) ? PLANS[plan] : PLANS.link;
}

export function productCap(plan: string) {
  return planOffer(plan).productCap;
}

export function trialEndFrom(start = new Date()) {
  return new Date(start.getTime() + TRIAL_MS);
}

export function trialDaysLeft(trialEndsAt: Date | string | null, now = new Date()) {
  if (!trialEndsAt) return 0;
  const end = new Date(trialEndsAt);
  if (Number.isNaN(end.getTime())) return 0;
  const start = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate()));
  const finish = new Date(Date.UTC(end.getUTCFullYear(), end.getUTCMonth(), end.getUTCDate()));
  const diff = Math.ceil((finish.getTime() - start.getTime()) / (24 * 60 * 60 * 1000));
  return Math.max(0, diff);
}

export function nextSubscriptionStatus(status: string, trialEndsAt: Date | string | null, now = Date.now()) {
  if (!trialEndsAt) return status;
  const end = new Date(trialEndsAt).getTime();
  if (Number.isNaN(end)) return status;
  if (status === "trial" && now >= end) return "past_due";
  if (status === "past_due" && now >= end + GRACE_MS) return "cancelled";
  return status;
}
