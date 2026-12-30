"use client";

import { Elements, PaymentElement, useElements, useStripe } from "@stripe/react-stripe-js";
import { loadStripe, type Stripe } from "@stripe/stripe-js";
import { useMemo, type ReactNode } from "react";

const stripePromises = new Map<string, Promise<Stripe | null>>();

function stripePromiseFor(publishableKey: string) {
  const existing = stripePromises.get(publishableKey);
  if (existing) return existing;
  const created = loadStripe(publishableKey);
  stripePromises.set(publishableKey, created);
  return created;
}

export function CardPaymentFields({
  publishableKey,
  amountCents,
  currency,
  children,
}: {
  publishableKey: string;
  amountCents: number;
  currency: "KES" | "GBP";
  children: ReactNode;
}) {
  const stripePromise = useMemo(() => stripePromiseFor(publishableKey), [publishableKey]);
  const options = useMemo(
    () => ({
      mode: "payment" as const,
      amount: Math.max(amountCents, 1),
      currency: currency.toLowerCase(),
      appearance: {
        theme: "stripe" as const,
        variables: {
          spacingUnit: "4px",
          borderRadius: "12px",
          fontSizeBase: "16px",
        },
      },
    }),
    [amountCents, currency],
  );

  return (
    <div className="w-full min-w-0">
      <Elements stripe={stripePromise} options={options}>
        {children}
      </Elements>
    </div>
  );
}

export function CardDetails({ billing }: { billing: { name: string; email: string; phone: string } }) {
  return (
    <div className="stripe-mount mt-4 w-full min-w-0 rounded-xl border border-line p-3">
      <PaymentElement
        options={{
          layout: { type: "accordion", defaultCollapsed: false, spacedAccordionItems: false },
          defaultValues: { billingDetails: billing },
        }}
      />
    </div>
  );
}

export function useCardPayment() {
  return { stripe: useStripe(), elements: useElements() };
}
