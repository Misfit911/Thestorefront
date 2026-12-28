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
      paymentMethodTypes: ["card"],
      appearance: { theme: "stripe" as const },
    }),
    [amountCents, currency],
  );

  return (
    <Elements stripe={stripePromise} options={options}>
      {children}
    </Elements>
  );
}

export function CardDetails({ billing }: { billing: { name: string; email: string; phone: string } }) {
  return (
    <div className="mt-4 rounded-xl border border-line p-3">
      <PaymentElement
        options={{
          defaultValues: { billingDetails: billing },
        }}
      />
    </div>
  );
}

export function useCardPayment() {
  return { stripe: useStripe(), elements: useElements() };
}
