"use client";

import type { MtaaniPoint } from "@/lib/delivery-providers";
import { formatMoney } from "@/lib/money";
import { CardDetails, useCardPayment } from "@/components/storefront/card-payment";
import { useStore } from "@/components/storefront/context";
import { ProductPrice } from "@/components/storefront/price";

const primary = "min-h-14 w-full rounded-full bg-ink px-6 text-base font-bold text-canvas transition-transform active:scale-95 motion-reduce:transform-none focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ink disabled:opacity-50";
const bar = "sticky bottom-0 z-10 -mx-5 mt-4 space-y-3 border-t border-line bg-white px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]";

export function CheckoutProgress({ current }: { current: 1 | 2 | 3 }) {
  return (
    <ol aria-label="Checkout progress" className="grid grid-cols-3 gap-2 px-5 pb-5">
      {["Delivery", "Details", "Pay"].map((label, index) => (
        <li key={label} aria-current={current === index + 1 ? "step" : undefined} className={`text-center text-sm ${current === index + 1 ? "font-bold" : "text-muted"}`}>
          <span className={`mb-2 block h-1.5 rounded-full transition-colors duration-500 ${current > index ? "bg-ink" : "bg-canvas"}`} />
          {current > index + 1 ? "✓ " : ""}
          {label}
        </li>
      ))}
    </ol>
  );
}

// Picks the right phone keyboard from the field's type and autofill hint.
export function Field({ label, value, onChange, type = "text", autoComplete }: {
  label: string;
  value: string;
  onChange: (value: string) => void;
  type?: string;
  autoComplete?: string;
}) {
  return (
    <label className="block text-base">
      <span className="mb-1 block font-bold">{label}</span>
      <input
        type={type}
        value={value}
        autoComplete={autoComplete}
        inputMode={type === "tel" ? "tel" : type === "email" ? "email" : undefined}
        autoCapitalize={autoComplete === "name" ? "words" : type === "email" ? "none" : undefined}
        enterKeyHint="next"
        onChange={(event) => onChange(event.target.value)}
        className="min-h-14 w-full rounded-2xl border border-line px-4 text-base outline-none focus:border-ink"
      />
    </label>
  );
}

type SummaryProps = {
  subtotal: number;
  delivery: number;
  total: number;
  fulfillment: "delivery" | "pickup" | "details" | "mtaani";
  awaitingLocation?: boolean;
  providerName: string | null;
  mtaaniPoint: MtaaniPoint | null;
  estimateLabel: string | null;
  vatInclusive: boolean;
  busy: boolean;
  placeOrderRef: React.RefObject<HTMLButtonElement | null>;
};

function useSummary() {
  const { bag, data, member } = useStore();
  const signedIn = Boolean(member);
  const currency: "GBP" | "KES" = data.settings.currency === "GBP" ? "GBP" : "KES";
  const membersPrompt = !signedIn && bag.some((line) => data.products.find((product) => product.id === line.productId)?.membersOnly);
  return { bag, data, signedIn, currency, membersPrompt };
}

function Summary({ subtotal, delivery, total, fulfillment, awaitingLocation = false, providerName, mtaaniPoint, estimateLabel, vatInclusive }: SummaryProps) {
  const { bag, data, signedIn, currency, membersPrompt } = useSummary();
  const feeLabel =
    fulfillment === "pickup"
      ? "Store pickup"
      : fulfillment === "mtaani"
        ? `Pickup Mtaani${mtaaniPoint ? ` (${mtaaniPoint.name})` : ""}`
        : providerName
          ? `Delivery (${providerName})`
          : "Delivery";
  const estimate =
    fulfillment === "delivery" && estimateLabel && !awaitingLocation
      ? `Estimated delivery: ${estimateLabel}`
      : fulfillment === "mtaani" && mtaaniPoint?.availabilityEstimate
        ? `Estimated availability: ${mtaaniPoint.availabilityEstimate}`
        : null;

  return (
    <>
      <h3 className="text-2xl font-extrabold">Order review</h3>
      {estimate ? <p className="mt-3 rounded-2xl bg-canvas px-4 py-3 text-sm">{estimate}</p> : null}
      <ul className="mt-4 space-y-3 text-base">
        {bag.map((line) => {
          const product = data.products.find((item) => item.id === line.productId);
          return (
            <li key={line.key} className="flex justify-between gap-3">
              <span>
                {product?.name ?? "Item"} × {line.quantity}
                <span className="block text-sm text-muted">{[line.color, line.size].filter(Boolean).join(" · ")}</span>
              </span>
              {product ? <ProductPrice product={product} member={signedIn} quantity={line.quantity} /> : null}
            </li>
          );
        })}
      </ul>
      <div className="mt-4 space-y-2 border-t border-line pt-4 text-base">
        <p className="flex justify-between gap-3"><span>Subtotal</span><span>{formatMoney(subtotal, currency)}</span></p>
        <p className="flex justify-between gap-3">
          <span>{feeLabel}</span>
          <span>{awaitingLocation ? "Enter location" : delivery === 0 ? "Free" : formatMoney(delivery, currency)}</span>
        </p>
        <p className="flex justify-between gap-3 text-xl font-extrabold">
          <span>Total{vatInclusive ? <span className="ml-2 text-sm font-normal text-muted">VAT inclusive</span> : null}</span>
          <span>{formatMoney(total, currency)}</span>
        </p>
      </div>
      {membersPrompt ? <p className="mt-3 text-sm text-muted">Sign in to claim the members’ only price.</p> : null}
    </>
  );
}

export function Review(props: SummaryProps & { onBuy: () => void; onMpesa: (() => void) | null }) {
  const { currency } = useSummary();
  return (
    <div className="mt-6 border-t border-line pt-5">
      <Summary {...props} />
      <div className={bar}>
        <button ref={props.placeOrderRef} type="button" disabled={props.busy} onClick={props.onBuy} className={primary}>
          {props.busy ? "Please wait…" : `Place order · ${formatMoney(props.total, currency)}`}
        </button>
        {props.onMpesa && currency !== "GBP" ? (
          <button type="button" disabled={props.busy} onClick={props.onMpesa} className="min-h-14 w-full rounded-full bg-green-700 px-6 text-base font-bold text-white disabled:opacity-50">
            Pay with M-Pesa
          </button>
        ) : null}
      </div>
    </div>
  );
}

export function CardReview(props: SummaryProps & {
  billing: { name: string; email: string; phone: string };
  onCard: (stripe: ReturnType<typeof useCardPayment>["stripe"], elements: ReturnType<typeof useCardPayment>["elements"]) => void;
}) {
  const { stripe, elements } = useCardPayment();
  const { currency } = useSummary();
  return (
    <div className="mt-6 border-t border-line pt-5">
      <Summary {...props} />
      <CardDetails billing={props.billing} />
      <div className={bar}>
        <button ref={props.placeOrderRef} type="button" disabled={props.busy || !stripe || !elements} onClick={() => props.onCard(stripe, elements)} className={primary}>
          {props.busy ? "Paying…" : `Pay ${formatMoney(props.total, currency)} by card`}
        </button>
      </div>
    </div>
  );
}