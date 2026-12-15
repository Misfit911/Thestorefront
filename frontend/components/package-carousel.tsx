"use client";

import { useRef, useState } from "react";

type Plan = {
  id: string;
  kicker: string;
  name: string;
  setup: string;
  price: string;
  note: string;
  popular?: boolean;
  features: string[];
  missing?: string[];
};

const plans: Plan[] = [
  {
    id: "link",
    kicker: "Starter",
    name: "Link",
    setup: "AI assisted setup · FREE",
    price: "KES 799",
    note: "Start selling online",
    features: [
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
    missing: ["M-Pesa and card payments", "Member pricing and newsletters"],
  },
  {
    id: "growth",
    kicker: "Growth",
    name: "Growth",
    setup: "AI assisted setup · FREE",
    price: "KES 1,999",
    note: "For growing businesses",
    popular: true,
    features: [
      "Everything in Link",
      "AI assistant",
      "Up to 150 active products",
      "M-Pesa and card payment integration",
      "Customer discounts and member pricing",
      "Email marketing and newsletters",
      "Customer order tracking by email",
      "Enhanced customer communication",
    ],
    missing: ["Unlimited products", "Customised storefront design"],
  },
  {
    id: "custom",
    kicker: "Custom Brand",
    name: "Custom Brand",
    setup: "Full setup and onboarding included",
    price: "KES 4,499",
    note: "A store configured for your business",
    features: [
      "AI assistant",
      "Everything in Growth",
      "Unlimited active products (Fair usage applies)",
      "Assisted product catalogue upload",
      "Customised storefront design",
      "Tailored business and checkout rules",
      "Advanced delivery fee calculator",
      "Priority customer support",
      "Personalised onboarding",
    ],
  },
];

const SLOTS = {
  left: { x: -45, scale: 0.84, z: 10, opacity: 0.9, dim: 0.85 },
  center: { x: 0, scale: 1, z: 30, opacity: 1, dim: 1 },
  right: { x: 45, scale: 0.84, z: 10, opacity: 0.9, dim: 0.85 },
} as const;

function Tick({ muted }: { muted?: boolean }) {
  return (
    <svg
      xmlns="http://www.w3.org/2000/svg"
      className={`mt-0.5 size-3.5 sm:size-4 shrink-0 me-1.5 sm:me-2 inline-block ${muted ? "text-base-content/50" : "text-success"}`}
      fill="none"
      viewBox="0 0 24 24"
      stroke="currentColor"
      aria-hidden="true"
    >
      <path strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" d="M5 13l4 4L19 7" />
    </svg>
  );
}

export function PackageCarousel() {
  const [front, setFront] = useState(1);
  const startX = useRef<number | null>(null);
  const wheelLock = useRef(0);

  function shift(direction: 1 | -1) {
    setFront((current) => (current + direction + plans.length) % plans.length);
  }

  return (
    <div className="w-full overflow-x-clip">
    <section aria-label="Plans" className="mx-auto flex w-full  max-w-4xl flex-col px-2 py-6 sm:px-4 sm:py-10">
      <div
        role="region"
        aria-roledescription="carousel"
        tabIndex={0}
        className="grid touch-pan-y select-none justify-items-center py-2 outline-none"
        onKeyDown={(event) => {
          if (event.key === "ArrowLeft") shift(-1);
          if (event.key === "ArrowRight") shift(1);
        }}
        onPointerDown={(event) => {
          startX.current = event.clientX;
        }}
        onPointerUp={(event) => {
          if (startX.current === null) return;
          const delta = event.clientX - startX.current;
          startX.current = null;
          if (delta > 48) shift(-1);
          if (delta < -48) shift(1);
        }}
        onWheel={(event) => {
          // Horizontal swipes only; vertical page scroll is left alone
          if (Math.abs(event.deltaX) <= Math.abs(event.deltaY)) return;
          if (Math.abs(event.deltaX) < 24) return;
          const now = Date.now();
          if (now - wheelLock.current < 500) return;
          wheelLock.current = now;
          shift(event.deltaX > 0 ? 1 : -1);
        }}
      >
        {plans.map((plan, index) => {
          const offset = ((index - front + 1 + plans.length) % plans.length) - 1;
          const active = offset === 0;
          const slot = active ? SLOTS.center : offset === 1 ? SLOTS.right : SLOTS.left;

          return (
            <div
              key={plan.id}
              className="relative col-start-1 row-start-1 w-96 max-w-[80vw] transition-[transform,opacity,filter] duration-500 ease-[cubic-bezier(0.22,1,0.36,1)] motion-reduce:transition-none"
              style={{
                transform: `translateX(${slot.x}%) scale(${slot.scale})`,
                zIndex: slot.z,
                opacity: slot.opacity,
                filter: `brightness(${slot.dim})`,
              }}
            >
              <div className={`flex h-full w-full ${active ? "aura aura-rainbow" : ""}`}>
                <div
                  data-theme="light"
                  inert={!active}
                  className="card h-full w-full bg-base-100 shadow-sm"
                >
                  <div className="card-body">
                    <span
                      className={`badge badge-xs ${plan.popular ? "badge-warning" : "badge-outline"}`}
                    >
                      {plan.popular ? "Most Popular" : plan.kicker}
                    </span>

                    <h2 className="text-[30px] font-bold leading-tight">{plan.name}</h2>
                    <span className="text-[20px] leading-snug">{plan.price}/mo</span>

                    <p className="grow-0 text-[12px] leading-5 opacity-60">{plan.note}</p>
                    <p className="grow-0 text-[12px] leading-5">{plan.setup}</p>

                    <ul className="mt-6 flex flex-col gap-2 text-[14px] leading-5">
                      {plan.features.map((feature) => (
                        <li key={feature} className="flex items-start">
                          <Tick />
                          <span>{feature}</span>
                        </li>
                      ))}
                      {plan.missing?.map((feature) => (
                        <li key={feature} className="flex items-start opacity-50">
                          <Tick muted />
                          <span className="line-through">{feature}</span>
                        </li>
                      ))}
                    </ul>

                    <div className="mt-auto flex justify-center pt-4 sm:pt-6">
                      <a
                        href={`/studio?create=1&plan=${plan.id}`}
                        className="btn btn-primary btn-md w-full"
                      >
                        Start free trial
                      </a>
                    </div>
                  </div>
                </div>
              </div>

              {!active && (
                <button
                  type="button"
                  aria-label={`Show the ${plan.name} plan`}
                  className="absolute inset-0 z-10 cursor-pointer rounded-box"
                  onClick={() => setFront(index)}
                />
              )}
            </div>
          );
        })}
      </div>
    </section>
    </div>
  );
}