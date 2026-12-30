"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { resolveDeliveryZone } from "@/lib/delivery-estimate";
import {
  isProviderEligibleForZone,
  mtaaniDirectionsHref,
  providerEstimate,
  type MtaaniPoint,
  type ShopDeliveryProviderConfig,
} from "@/lib/delivery-providers";
import { deliveryFeeFor, formatMoney } from "@/lib/money";
import { placeOf } from "@/lib/place";
import { CUSTOMS_SLUG } from "@/lib/stores";
import { unitPriceCents } from "@/lib/pricing";
import { variantQuantity } from "@/lib/stock";
import { normalizeShopPhone } from "@/lib/phone";
import type { QuotedDeliveryOption } from "@/lib/delivery-pricing";
import type { OrderReceipt } from "@/lib/types";
import { MediaImage } from "@/components/media-image";
import { Footer } from "@/components/storefront/footer";
import { DeliveryEstimate } from "@/components/storefront/DeliveryEstimate";
import { LocationPicker } from "@/components/storefront/LocationPicker";
import { ProviderLogo } from "@/components/storefront/ProviderLogo";
import { IconChevron } from "@/components/storefront/icons";
import { ProductPrice } from "@/components/storefront/price";
import { BackLink } from "@/components/storefront/sheet";
import { CardDetails, CardPaymentFields, useCardPayment } from "@/components/storefront/card-payment";
import { useStore } from "@/components/storefront/context";
import { CheckoutProgress, Field, Review, CardReview } from "@/components/storefront/checkout-ui";

type Fulfillment = "delivery" | "pickup" | "details" | "mtaani";

function initialFulfillment(options: { pickup: boolean; delivery: boolean; mtaani: boolean; mtaaniPoints?: MtaaniPoint[] }): Fulfillment {
  const mtaaniReady = options.mtaani && (options.mtaaniPoints?.length ?? 0) > 0;
  if (!options.pickup && !options.delivery && !mtaaniReady) return "details";
  if (options.delivery) return "delivery";
  if (options.pickup) return "pickup";
  return "mtaani";
}

type FormState = {
  fullName: string;
  email: string;
  phone: string;
  area: string;
  street: string;
  building: string;
  instructions: string;
  note: string;
  lat: number | null;
  lng: number | null;
};

const emptyForm: FormState = {
  fullName: "",
  email: "",
  phone: "",
  area: "",
  street: "",
  building: "",
  instructions: "",
  note: "",
  lat: null,
  lng: null,
};

export function CheckoutSheet() {
  const store = useStore();
  const { data, bag, back, clearBag, rememberOrder, showSuccess, push } = store;

  const currency = data.settings.currency === "GBP" ? "GBP" : "KES";
  const vatInclusive = Boolean(data.settings.vatInclusiveLabel);
  const mtaaniPoints = useMemo(() => (data.fulfillmentOptions.mtaaniPoints ?? []).filter((p) => p.active !== false), [data.fulfillmentOptions.mtaaniPoints]);
  const mtaaniAvailable = Boolean(data.fulfillmentOptions.mtaani && mtaaniPoints.length > 0);
  const deliveryAvailable = Boolean(data.fulfillmentOptions.delivery);
  const pickupAvailable = Boolean(data.fulfillmentOptions.pickup);

  const [selectedFulfillment, setFulfillment] = useState<Fulfillment>(() =>
    initialFulfillment({
      delivery: deliveryAvailable,
      pickup: pickupAvailable,
      mtaani: mtaaniAvailable,
      mtaaniPoints,
    }),
  );
  const [deliveryProvider, setDeliveryProvider] = useState("");
  const [deliveryOptionKey, setDeliveryOptionKey] = useState("");
  const [pickupLocationId, setPickupLocationId] = useState("");
  const [pickupPointId, setPickupPointId] = useState("");
  const [mtaaniQuery, setMtaaniQuery] = useState("");
  const [quotedOptions, setQuotedOptions] = useState<QuotedDeliveryOption[] | null>(null);
  const [quoteUnavailable, setQuoteUnavailable] = useState(false);
  const [quoteMessage, setQuoteMessage] = useState<string | null>(null);
  const [quoteLoading, setQuoteLoading] = useState(false);
  const orderKey = useRef("");
  const placing = useRef(false);
  const placeOrderButtonRef = useRef<HTMLButtonElement>(null);
  const [focusRequest, setFocusRequest] = useState(0);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [saved, setSaved] = useState(false);
  const [bagOpen, setBagOpen] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  // Derive valid method synchronously so ineligible methods are never used.
  const fulfillmentValid =
    (selectedFulfillment === "delivery" && deliveryAvailable) ||
    (selectedFulfillment === "pickup" && pickupAvailable) ||
    (selectedFulfillment === "mtaani" && mtaaniAvailable) ||
    (selectedFulfillment === "details" && !deliveryAvailable && !pickupAvailable && !mtaaniAvailable);
  const fulfillment: Fulfillment = fulfillmentValid
    ? selectedFulfillment
    : initialFulfillment({
        delivery: deliveryAvailable,
        pickup: pickupAvailable,
        mtaani: mtaaniAvailable,
        mtaaniPoints,
      });

  const lines = bag.map((line) => ({
    line,
    product: data.products.find((product) => product.id === line.productId) ?? null,
  }));
  const unavailable = lines.some((entry) => !entry.product);
  const stockShort = lines.find(
    (entry) => entry.product && entry.line.quantity > variantQuantity(entry.product.stock, entry.line.color, entry.line.size),
  );
  const oversold = Boolean(stockShort);
  const signedIn = Boolean(store.member);
  const subtotal = lines.reduce((sum, entry) => sum + (entry.product ? unitPriceCents(entry.product, signedIn) * entry.line.quantity : 0), 0);

  const usesCatalogueProviders = Boolean(data.fulfillmentOptions.usesCatalogueProviders);
  const rawProviders = useMemo(() => data.fulfillmentOptions.deliveryProviders ?? [], [data.fulfillmentOptions.deliveryProviders]);
  const estimateConfig = data.settings.deliveryEstimateConfig ?? null;
  const resolvedZone = useMemo(() => {
    if (!estimateConfig || !form.area.trim()) return null;
    return resolveDeliveryZone(form.area.trim(), estimateConfig);
  }, [estimateConfig, form.area]);

  const eligibleProviders = useMemo(() => {
    if (!usesCatalogueProviders) return rawProviders;
    return rawProviders.filter((provider) => {
      if (provider.enabled === false) return false;
      const zones = provider.zones ?? [];
      if (zones.length === 0 || !resolvedZone) return true;
      return isProviderEligibleForZone(
        {
          id: provider.id,
          name: provider.name,
          logoPath: provider.logoPath ?? "",
          enabled: true,
          feeCents: provider.feeCents ?? 0,
          minDays: provider.minDays ?? 0,
          maxDays: provider.maxDays ?? 0,
          zones,
          displayOrder: provider.displayOrder ?? 0,
          instructions: provider.instructions ?? "",
        } satisfies ShopDeliveryProviderConfig,
        resolvedZone,
      );
    });
  }, [rawProviders, resolvedZone, usesCatalogueProviders]);

  const bagQuoteKey = useMemo(
    () =>
      bag
        .map((line) => `${line.productId}:${line.color ?? ""}:${line.size ?? ""}:${line.quantity}`)
        .join("|"),
    [bag],
  );

  const hasPin =
    typeof form.lat === "number" &&
    Number.isFinite(form.lat) &&
    typeof form.lng === "number" &&
    Number.isFinite(form.lng);
  const hasLocationInput = form.area.trim().length > 0 || hasPin;

  useEffect(() => {
    if (fulfillment !== "delivery" || bag.length === 0 || !hasLocationInput) return;
    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setQuoteLoading(true);
      try {
        const response = await fetch("/api/checkout/quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          signal: controller.signal,
          body: JSON.stringify({
            storeSlug: data.settings.slug,
            items: bag.map((line) => ({
              productId: line.productId,
              size: line.size,
              color: line.color,
              quantity: line.quantity,
            })),
            area: form.area.trim(),
            lat: hasPin ? form.lat : null,
            lng: hasPin ? form.lng : null,
          }),
        });
        if (!response.ok) return;
        const json = (await response.json()) as {
          awaitingDestination?: boolean;
          options?: QuotedDeliveryOption[];
          unavailable?: boolean;
          message?: string | null;
        };
        if (json.awaitingDestination) {
          setQuotedOptions(null);
          setQuoteUnavailable(false);
          setQuoteMessage(json.message ?? null);
          return;
        }
        const sorted = Array.isArray(json.options)
          ? [...json.options].sort(
              (a, b) => a.feeCents - b.feeCents || a.rawFeeCents - b.rawFeeCents || a.providerName.localeCompare(b.providerName),
            )
          : [];
        setQuotedOptions(sorted);
        setQuoteUnavailable(Boolean(json.unavailable || sorted.length === 0));
        setQuoteMessage(json.message ?? null);
      } catch {
        // Ignore aborted or transient fetch errors; server validates at order creation.
      } finally {
        if (!controller.signal.aborted) setQuoteLoading(false);
      }
    }, 250);
    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [bag, bagQuoteKey, data.settings.slug, form.area, form.lat, form.lng, fulfillment, hasLocationInput, hasPin]);

  const effectiveQuotedOptions = hasLocationInput ? quotedOptions : null;
  const effectiveQuoteUnavailable = hasLocationInput && quoteUnavailable;
  const effectiveQuoteLoading = hasLocationInput && quoteLoading;

  const selectedQuotedOption = useMemo(
    () =>
      effectiveQuotedOptions?.find((opt) => opt.optionKey === deliveryOptionKey) ??
      effectiveQuotedOptions?.find((opt) => opt.providerId === deliveryProvider) ??
      null,
    [deliveryOptionKey, deliveryProvider, effectiveQuotedOptions],
  );

  const selectedProvider = useMemo(
    () => eligibleProviders.find((provider) => provider.id === deliveryProvider) ?? null,
    [deliveryProvider, eligibleProviders],
  );

  // Derive valid selections synchronously so ineligible selections clear immediately.
  const effectiveDeliveryProvider = selectedQuotedOption
    ? selectedQuotedOption.providerId
    : selectedProvider
      ? selectedProvider.id
      : "";
  const effectiveDeliveryService = selectedQuotedOption ? selectedQuotedOption.service : "";

  const locations = data.fulfillmentOptions.pickupLocations ?? [];
  const effectivePickupLocationId = locations.some((loc) => loc.id === pickupLocationId) ? pickupLocationId : "";

  const filteredMtaaniPoints = useMemo(() => {
    const q = mtaaniQuery.trim().toLowerCase();
    if (!q) return mtaaniPoints;
    return mtaaniPoints.filter((point) =>
      [point.name, point.town, point.county, point.address, point.landmark].some((part) => part.toLowerCase().includes(q)),
    );
  }, [mtaaniPoints, mtaaniQuery]);

  const selectedMtaaniPoint = useMemo(
    () => mtaaniPoints.find((point) => point.id === pickupPointId) ?? null,
    [mtaaniPoints, pickupPointId],
  );
  const effectivePickupPointId = selectedMtaaniPoint ? selectedMtaaniPoint.id : "";

  const qualifiesFreeDoorstep =
    fulfillment === "delivery" &&
    subtotal > 0 &&
    data.settings.freeDeliveryThresholdCents > 0 &&
    subtotal >= data.settings.freeDeliveryThresholdCents;

  let deliveryFeeCents = 0;
  const awaitingDeliveryLocation = fulfillment === "delivery" && !hasLocationInput;
  if (fulfillment === "pickup") {
    deliveryFeeCents = 0;
  } else if (fulfillment === "mtaani") {
    deliveryFeeCents = selectedMtaaniPoint ? selectedMtaaniPoint.feeCents : 0;
  } else if (awaitingDeliveryLocation) {
    deliveryFeeCents = 0;
  } else if (fulfillment === "delivery" && selectedQuotedOption) {
    deliveryFeeCents = selectedQuotedOption.feeCents;
  } else if (fulfillment === "delivery" && usesCatalogueProviders) {
    deliveryFeeCents = selectedProvider ? (qualifiesFreeDoorstep ? 0 : (selectedProvider.feeCents ?? 0)) : 0;
  } else if (fulfillment === "delivery" && !effectiveQuotedOptions) {
    deliveryFeeCents = 0;
  } else {
    deliveryFeeCents = deliveryFeeFor(subtotal, fulfillment, data.settings);
  }

  const total = subtotal + deliveryFeeCents;

  const deliveryByShop = new Map<string, typeof data.settings.deliveryEstimateConfig>();
  for (const { product } of lines) {
    if (!product) continue;
    if (!deliveryByShop.has(product.sourceShop.id)) {
      deliveryByShop.set(product.sourceShop.id, product.sourceShop.deliveryEstimateConfig ?? data.settings.deliveryEstimateConfig ?? null);
    }
  }
  const deliveryConfigs =
    deliveryByShop.size > 0 ? [...deliveryByShop.values()] : [data.settings.deliveryEstimateConfig ?? null];

  const customerReady =
    form.fullName.trim().length >= 2 &&
    /^\S+@\S+\.\S+$/.test(form.email.trim()) &&
    Boolean(normalizeShopPhone(form.phone, data.settings.country));

  const deliveryBlocked = fulfillment === "delivery" && effectiveQuoteUnavailable;
  const providerReady =
    fulfillment !== "delivery" ||
    (hasLocationInput &&
      !deliveryBlocked &&
      (effectiveQuotedOptions
        ? effectiveQuotedOptions.length === 0
          ? false
          : Boolean(selectedQuotedOption)
        : false));
  const locationReady = fulfillment !== "pickup" || locations.length === 0 || Boolean(pickupLocationId);
  const mtaaniReady = fulfillment !== "mtaani" || Boolean(selectedMtaaniPoint);
  const addressReady =
    fulfillment === "pickup" ||
    fulfillment === "mtaani" ||
    (form.area.trim().length > 0 && form.street.trim().length > 0);

  const fulfillmentReady = providerReady && locationReady && mtaaniReady && addressReady;
  const contactReady = customerReady && fulfillmentReady;
  const reviewOpen = saved && contactReady;

  // After saving details, move focus to Place order instead of scrolling the sheet to the bottom.
  useEffect(() => {
    if (!focusRequest || !reviewOpen) return;
    placeOrderButtonRef.current?.focus();
  }, [focusRequest, reviewOpen]);

  const selectedProviderEstimateLabel = useMemo(() => {
    if (!selectedProvider || !usesCatalogueProviders) return null;
    if (selectedProvider.minDays === undefined || selectedProvider.maxDays === undefined) return null;
    return providerEstimate(
      { minDays: selectedProvider.minDays, maxDays: selectedProvider.maxDays },
      estimateConfig,
      form.area,
      new Date(),
      data.settings.timezone,
    ).label;
  }, [data.settings.timezone, estimateConfig, form.area, selectedProvider, usesCatalogueProviders]);

  const payload = {
    storeSlug: data.settings.slug,
    items: bag.map((line) => ({
      productId: line.productId,
      size: line.size,
      color: line.color,
      quantity: line.quantity,
    })),
    fullName: form.fullName.trim(),
    email: form.email.trim(),
    phone: form.phone.trim(),
    fulfillment,
    area: fulfillment === "mtaani" ? (selectedMtaaniPoint?.town ?? "") : form.area.trim(),
    street: fulfillment === "mtaani" ? (selectedMtaaniPoint?.address ?? "") : form.street.trim(),
    building: form.building.trim(),
    instructions: form.instructions.trim(),
    note: form.note.trim(),
    deliveryProvider: fulfillment === "delivery" ? effectiveDeliveryProvider : "",
    deliveryService: fulfillment === "delivery" ? effectiveDeliveryService : "",
    pickupLocationId: fulfillment === "pickup" ? effectivePickupLocationId : "",
    pickupPointId: fulfillment === "mtaani" ? effectivePickupPointId : "",
    lat: fulfillment === "delivery" || fulfillment === "details" ? form.lat : null,
    lng: fulfillment === "delivery" || fulfillment === "details" ? form.lng : null,
  };

  function finish(receipt: OrderReceipt) {
    clearBag();
    rememberOrder({ orderId: receipt.orderId, orderNumber: receipt.orderNumber, email: receipt.email });
    showSuccess(receipt);
  }

  function update<K extends keyof FormState>(key: K, value: FormState[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setSaved(false);
  }

  function patchLocation(patch: {
    area?: string;
    street?: string;
    building?: string;
    instructions?: string;
    lat?: number | null;
    lng?: number | null;
  }) {
    setForm((current) => ({
      ...current,
      ...(patch.area !== undefined ? { area: patch.area } : {}),
      ...(patch.street !== undefined ? { street: patch.street } : {}),
      ...(patch.building !== undefined ? { building: patch.building } : {}),
      ...(patch.instructions !== undefined ? { instructions: patch.instructions } : {}),
      ...(patch.lat !== undefined ? { lat: patch.lat } : {}),
      ...(patch.lng !== undefined ? { lng: patch.lng } : {}),
    }));
    setSaved(false);
  }

// Replaces payMpesa, payCard and placeOrder inside CheckoutSheet in checkout.tsx.
  // `placing` is shared by all three, so two payments can't be started at once.

  async function payMpesa() {
    if (placing.current || oversold || unavailable || !contactReady) return;
    placing.current = true;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/checkout/mpesa", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...payload, mpesaPhone: form.phone.trim() }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        setError(json.error || "M-Pesa could not send the prompt");
        placing.current = false;
        return;
      }
      setError("Check your phone for the M-Pesa prompt. If none arrives, wait one minute before trying again.");
      window.setTimeout(() => { placing.current = false; }, 60_000);
    } catch {
      setError("We couldn't confirm the request. Check your phone and M-Pesa messages before trying again.");
      placing.current = false;
    } finally {
      setBusy(false);
    }
  }

  async function payCard(stripe: ReturnType<typeof useCardPayment>["stripe"], elements: ReturnType<typeof useCardPayment>["elements"]) {
    if (placing.current || oversold || unavailable || !contactReady) return;
    if (!stripe || !elements) {
      setError("Card payment could not be started");
      return;
    }
    placing.current = true;
    let charged = false;
    let chargeUnknown = false;
    setBusy(true);
    setError(null);
    try {
      const submitted = await elements.submit();
      if (submitted.error) {
        setError(submitted.error.message || "Enter the card details to pay");
        return;
      }
      const response = await fetch("/api/checkout/stripe", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const json = (await response.json()) as { orderId?: string; clientSecret?: string; error?: string };
      if (!response.ok || !json.clientSecret || !json.orderId) {
        setError(json.error || "Card payment could not be started");
        return;
      }
      chargeUnknown = true;
      const result = await stripe.confirmPayment({
        elements,
        clientSecret: json.clientSecret,
        confirmParams: {
          return_url: window.location.href,
          payment_method_data: {
            billing_details: { name: form.fullName.trim(), email: form.email.trim(), phone: form.phone.trim() },
          },
        },
        redirect: "if_required",
      });
      chargeUnknown = false;
      if (result.error) {
        setError(result.error.message || "The card was declined");
        return;
      }
      charged = result.paymentIntent?.status === "succeeded" || result.paymentIntent?.status === "processing";
      if (!charged) {
        setError("Card payment has not been completed");
        return;
      }
      const confirmed = await fetch("/api/checkout/stripe/confirm", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderId: json.orderId, paymentIntentId: result.paymentIntent?.id, email: form.email.trim() }),
      });
      const receipt = (await confirmed.json()) as OrderReceipt & { error?: string };
      if (!confirmed.ok || (receipt.status !== "received" && receipt.status !== "paid")) throw new Error("unconfirmed");
      charged = false;
      finish(receipt);
    } catch {
      setError(
        charged
          ? "Your payment went through but we couldn't confirm the order. Don't pay again. Contact the shop."
          : chargeUnknown
            ? "We lost the connection during payment. Check with your bank before paying again."
            : "Card payment could not be completed. Check your connection and try again.",
      );
    } finally {
      // Stay locked if money may have moved.
      if (!charged && !chargeUnknown) placing.current = false;
      setBusy(false);
    }
  }

  async function placeOrder() {
    if (placing.current || oversold || unavailable || !contactReady) return;
    placing.current = true;
    if (!orderKey.current) orderKey.current = crypto.randomUUID();
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/checkout/place", {
        method: "POST",
        headers: { "Content-Type": "application/json", "Idempotency-Key": orderKey.current },
        body: JSON.stringify({ ...payload, idempotencyKey: orderKey.current }),
      });
      const json = (await response.json()) as OrderReceipt & { error?: string };
      if (!response.ok) {
        setError(json.error || "The order could not be placed");
        return;
      }
      orderKey.current = "";
      finish(json);
    } catch {
      // The same key is reused on retry, so the server can spot a repeat.
      setError("The order could not be placed. Check your connection and try again.");
    } finally {
      placing.current = false;
      setBusy(false);
    }
  }

  const availableMethodChoices = ([
    deliveryAvailable ? ["delivery", "Delivery"] : null,
    pickupAvailable ? ["pickup", "Store pickup"] : null,
    mtaaniAvailable ? ["mtaani", "Pickup Mtaani"] : null,
  ] as Array<[Fulfillment, string] | null>).flatMap((option) => (option ? [option] : []));

  return (
    <div className="min-h-full">
      <div className="sticky top-0 z-10 flex items-center justify-between border-b border-line bg-white px-4 py-3">
        <MediaImage src={data.settings.logo} alt={data.settings.companyName} className="h-6 w-auto" />
        <button type="button" onClick={back} aria-label="Back to bag" className="relative">
          <span className="text-sm font-semibold">{store.bagCount}</span>
        </button>
      </div>
      <div className="px-5 py-6 text-center">
        <BackLink onClick={back} />
        <h2 className="mt-4 text-3xl font-medium">Checkout</h2>
        <p className="mt-1 text-sm text-muted">
          {lines.reduce((sum, entry) => sum + entry.line.quantity, 0)} items | {formatMoney(total, currency)}
          {vatInclusive ? " · VAT inclusive" : ""}
        </p>
      </div>

      <CheckoutProgress current={reviewOpen ? 3 : fulfillmentReady ? 2 : 1} />
      <div className="border-t border-line px-5">
        <button type="button" className="flex w-full items-center justify-between py-4 text-lg font-medium" onClick={() => setBagOpen((open) => !open)} aria-expanded={bagOpen}>
          In Your Bag
          <IconChevron className={bagOpen ? "rotate-180" : ""} />
        </button>
        {bagOpen ? (
          <ul className="space-y-4 pb-4">
            {lines.map(({ line, product }) => (
              <li key={line.key} className="flex gap-3 text-sm">
                <div className="h-20 w-20 bg-canvas">
                  {product?.images[0] ? <MediaImage src={product.images[0].image} alt="" className="h-full w-full object-cover" /> : null}
                </div>
                <div>
                  {product ? <ProductPrice product={product} member={signedIn} /> : <p className="font-medium">Unavailable</p>}
                  <p>{product?.name ?? "Removed product"}</p>
                  <p className="text-muted">{[line.color, line.size].filter(Boolean).join(" · ")}</p>
                  <p className="text-muted">Qty {line.quantity}</p>
                </div>
              </li>
            ))}
          </ul>
        ) : null}
      </div>

      {/* Step 1: Delivery & collection */}
      <section className="border-t border-line px-5 py-6">
        <h3 className="text-2xl font-medium">{fulfillment === "details" ? "Delivery details" : "Delivery & collection"}</h3>
        {fulfillment === "details" ? null : (
          <div className={`mt-4 grid gap-3 ${availableMethodChoices.length >= 3 ? "grid-cols-1 sm:grid-cols-3" : "grid-cols-2"}`}>
            {availableMethodChoices.map(([option, label]) => (
              <button
                key={option}
                type="button"
                onClick={() => {
                  setFulfillment(option);
                  setSaved(false);
                  setError(null);
                  if (option !== "delivery") {
                    setDeliveryProvider("");
                    setDeliveryOptionKey("");
                  }
                  if (option !== "pickup") setPickupLocationId("");
                  if (option !== "mtaani") setPickupPointId("");
                }}
                className={`rounded-xl border px-3 py-4 text-sm font-medium ${fulfillment === option ? "border-ink bg-canvas" : "border-line"}`}
              >
                {label}
              </button>
            ))}
          </div>
        )}

        {/* Store pickup (existing free behaviour) */}
        {fulfillment === "pickup" ? (
          <div className="mt-5 space-y-3">
            <p className="text-sm text-muted">Store pickup is free.</p>
            <PickupPlaces lines={lines} grouped={data.settings.slug === CUSTOMS_SLUG} fallback={data.settings} />
            {locations.length > 0 ? (
              <fieldset className="mt-2 space-y-2">
                <legend className="text-sm font-medium">Pickup location</legend>
                {locations.map((location) => (
                  <label
                    key={location.id}
                    className={`flex cursor-pointer items-start gap-2.5 rounded-xl border p-3 text-sm ${
                      pickupLocationId === location.id ? "border-ink bg-canvas" : "border-line"
                    }`}
                  >
                    <input
                      type="radio"
                      name="pickup-location"
                      className="mt-1"
                      checked={pickupLocationId === location.id}
                      onChange={() => {
                        setPickupLocationId(location.id);
                        setSaved(false);
                      }}
                    />
                    <span>
                      <span className="font-medium">
                        {location.name}
                        {location.isDefault ? " · Location" : ""}
                      </span>
                      <span className="block text-xs text-muted">{location.address}</span>
                      {pickupLocationId === location.id && location.instructions ? (
                        <span className="block text-xs text-muted">{location.instructions}</span>
                      ) : null}
                    </span>
                  </label>
                ))}
                {!locationReady ? <p className="text-sm text-sale">Choose a pickup location.</p> : null}
              </fieldset>
            ) : null}
          </div>
        ) : null}

        {/* Pickup Mtaani (KE only; no street address required) */}
        {fulfillment === "mtaani" ? (
          <div className="mt-5 space-y-3">
            <label className="block text-sm">
              <span className="mb-1 block text-muted">Search Pickup Mtaani points</span>
              <input
                type="search"
                value={mtaaniQuery}
                onChange={(event) => setMtaaniQuery(event.target.value)}
                placeholder="Search by point name or town"
                className="w-full rounded-xl border border-line px-3 py-3 text-sm outline-none"
              />
            </label>
            {filteredMtaaniPoints.length === 0 ? (
              <p className="text-sm text-muted">No active Pickup Mtaani points match your search.</p>
            ) : (
              <fieldset className="space-y-2">
                <legend className="text-sm font-medium">Choose a collection point</legend>
                {filteredMtaaniPoints.map((point) => {
                  const active = pickupPointId === point.id;
                  const directions = mtaaniDirectionsHref(point);
                  return (
                    <label
                      key={point.id}
                      className={`block cursor-pointer rounded-xl border p-3.5 text-sm ${
                        active ? "border-ink bg-canvas" : "border-line"
                      }`}
                    >
                      <div className="flex items-start gap-2.5">
                        <input
                          type="radio"
                          name="mtaani-point"
                          className="mt-1"
                          checked={active}
                          onChange={() => {
                            setPickupPointId(point.id);
                            setSaved(false);
                            setError(null);
                          }}
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-baseline justify-between gap-2">
                            <span className="font-medium">{point.name}</span>
                            <span className="font-medium">{point.feeCents === 0 ? "Free" : formatMoney(point.feeCents, currency)}</span>
                          </div>
                          <p className="mt-0.5 text-xs text-muted">
                            {[point.address, point.town, point.county].filter(Boolean).join(", ")}
                          </p>
                          {point.landmark ? <p className="mt-0.5 text-xs text-muted">Landmark: {point.landmark}</p> : null}
                          {point.availabilityEstimate ? (
                            <p className="mt-1 text-xs text-ink">Estimated availability: {point.availabilityEstimate}</p>
                          ) : null}
                          {point.contact ? <p className="mt-0.5 text-xs text-muted">Contact: {point.contact}</p> : null}
                          {directions ? (
                            <a
                              href={directions}
                              target="_blank"
                              rel="noopener noreferrer"
                              className="mt-1.5 inline-block text-xs text-link-600 underline underline-offset-2"
                              onClick={(event) => event.stopPropagation()}
                            >
                              Directions
                            </a>
                          ) : null}
                        </div>
                      </div>
                    </label>
                  );
                })}
              </fieldset>
            )}
            {!mtaaniReady ? <p className="text-sm text-sale">Choose a Pickup Mtaani point.</p> : null}
          </div>
        ) : null}

        {/* Delivery / details */}
        {fulfillment === "delivery" || fulfillment === "details" ? (
          <div className="mt-5 space-y-4">
            <LocationPicker
              country={data.settings.country}
              area={form.area}
              street={form.street}
              building={form.building}
              instructions={form.instructions}
              lat={form.lat}
              lng={form.lng}
              onChange={patchLocation}
              onClearCoords={() => patchLocation({ lat: null, lng: null })}
            />
            {fulfillment === "delivery" && !hasLocationInput ? (
              <p className="rounded-xl border border-line bg-canvas px-3 py-2.5 text-sm text-muted">
                Enter your delivery area or pin your location to view available delivery providers and prices.
              </p>
            ) : null}

            {!usesCatalogueProviders && hasLocationInput ? (
              <DeliveryEstimate configs={deliveryConfigs} destination={form.area} variant="checkout" />
            ) : null}

            {fulfillment === "delivery" && effectiveQuoteLoading ? (
              <p className="text-xs text-muted">Updating delivery quotes…</p>
            ) : null}

            {fulfillment === "delivery" && hasLocationInput && effectiveQuotedOptions && effectiveQuotedOptions.length > 0 ? (
              <fieldset className="space-y-2 pt-1">
                <legend className="text-sm font-medium">Delivery service</legend>
                {effectiveQuotedOptions.map((option) => {
                  const isSelected = selectedQuotedOption?.optionKey === option.optionKey;
                  return (
                    <label
                      key={option.optionKey}
                      className={`flex cursor-pointer items-center gap-3 rounded-xl border p-3 text-sm ${
                        isSelected ? "border-ink bg-canvas" : "border-line"
                      }`}
                    >
                      <input
                        type="radio"
                        name="delivery-provider"
                        checked={isSelected}
                        onChange={() => {
                          setDeliveryProvider(option.providerId);
                          setDeliveryOptionKey(option.optionKey);
                          setSaved(false);
                          setError(null);
                        }}
                      />
                      {option.logoPath ? <ProviderLogo name={option.providerName} logoPath={option.logoPath} /> : null}
                      <div className="min-w-0 flex-1">
                        <div className="flex flex-wrap items-baseline justify-between gap-2">
                          <span className="font-medium">
                            {option.providerName}
                            {option.service && option.service !== "Standard" ? ` · ${option.service}` : ""}
                            {option.isEstimated ? (
                              <span className="ml-2 rounded border border-line bg-white px-1.5 py-0.5 text-[10px] font-normal text-muted">
                                Estimated
                              </span>
                            ) : null}
                          </span>
                          <span className="font-medium">
                            {option.feeCents === 0 ? "Free" : formatMoney(option.feeCents, currency)}
                          </span>
                        </div>
                        {option.isEstimated && option.estimateReason ? (
                          <p className="text-xs text-muted">{option.estimateReason}</p>
                        ) : null}
                        {option.zoneMatch === "nearest" && option.zone ? (
                          <p className="text-xs text-muted">Nearest covered zone: {option.zone}</p>
                        ) : null}
                        {option.weightAssumed ? (
                          <p className="text-xs text-muted">Estimated item weight used for this quote</p>
                        ) : null}
                        {option.topBandApplied ? (
                          <p className="text-xs text-muted">Top band rate applied for heavier parcel</p>
                        ) : null}
                        {option.estimateLabel ? <p className="text-xs text-muted">{option.estimateLabel}</p> : null}
                        {option.instructions ? <p className="text-xs text-muted">{option.instructions}</p> : null}
                      </div>
                    </label>
                  );
                })}
                {!providerReady ? <p className="text-sm text-sale">Choose a delivery service.</p> : null}
              </fieldset>
            ) : null}

            {fulfillment === "delivery" && effectiveQuoteUnavailable ? (
              <p className="rounded-xl border border-sale/30 bg-white px-3 py-2.5 text-sm font-medium text-sale">
                {quoteMessage || "Delivery quote unavailable"}
                {pickupAvailable || mtaaniAvailable ? " — choose Store pickup or Pickup Mtaani instead." : ""}
              </p>
            ) : null}

            <Field label="Delivery note (optional)" value={form.note} onChange={(value) => update("note", value)} />
          </div>
        ) : null}
      </section>

      {/* Step 2: Customer details, shown once delivery or collection requirements are met */}
      {fulfillmentReady ? (
        <section className="border-t border-line px-5 py-6">
          <h3 className="text-2xl font-medium">Your details</h3>
          <div className="mt-4 space-y-3">
            <Field label="Full name" value={form.fullName} autoComplete="name" onChange={(value) => update("fullName", value)} />
            <Field label="Email address" value={form.email} autoComplete="email" onChange={(value) => update("email", value)} type="email" />
            <Field label="Phone number" value={form.phone} autoComplete="tel" onChange={(value) => update("phone", value)} type="tel" />
          </div>
          <button
            type="button"
            disabled={!contactReady}
            onClick={() => {
              setSaved(true);
              setError(null);
              setFocusRequest((count) => count + 1);
            }}
            className="mt-5 w-full rounded-full bg-ink py-3.5 text-canvas disabled:bg-[#cfcfcf]"
          >
            Save and Continue
          </button>
        </section>
      ) : null}

      {/* Step 3: Order review and configured payments */}
      <div className="px-5 pb-6">
        {reviewOpen ? (
          data.payments.stripe && data.payments.stripePublishableKey ? (
            <CardPaymentFields
              publishableKey={data.payments.stripePublishableKey}
              amountCents={total}
              currency={currency}
            >
              <CardReview
                subtotal={subtotal}
                delivery={deliveryFeeCents}
                total={total}
                fulfillment={fulfillment}
                awaitingLocation={awaitingDeliveryLocation}
                providerName={
                  selectedQuotedOption
                    ? `${selectedQuotedOption.providerName}${selectedQuotedOption.service && selectedQuotedOption.service !== "Standard" ? ` · ${selectedQuotedOption.service}` : ""}`
                    : (selectedProvider?.name ?? null)
                }
                mtaaniPoint={selectedMtaaniPoint}
                estimateLabel={selectedQuotedOption?.estimateLabel ?? selectedProviderEstimateLabel}
                vatInclusive={vatInclusive}
                billing={{ name: form.fullName.trim(), email: form.email.trim(), phone: form.phone.trim() }}
                busy={busy || oversold || unavailable || deliveryBlocked}
                placeOrderRef={placeOrderButtonRef}
                onCard={(stripe, elements) => void payCard(stripe, elements)}
              />
            </CardPaymentFields>
          ) : (
            <Review
              subtotal={subtotal}
              delivery={deliveryFeeCents}
              total={total}
              fulfillment={fulfillment}
              awaitingLocation={awaitingDeliveryLocation}
              providerName={
                selectedQuotedOption
                  ? `${selectedQuotedOption.providerName}${selectedQuotedOption.service && selectedQuotedOption.service !== "Standard" ? ` · ${selectedQuotedOption.service}` : ""}`
                  : (selectedProvider?.name ?? null)
              }
              mtaaniPoint={selectedMtaaniPoint}
              estimateLabel={selectedQuotedOption?.estimateLabel ?? selectedProviderEstimateLabel}
              vatInclusive={vatInclusive}
              busy={busy || oversold || unavailable || deliveryBlocked}
              placeOrderRef={placeOrderButtonRef}
              onBuy={() => void placeOrder()}
              onMpesa={data.payments.mpesa ? () => void payMpesa() : null}
            />
          )
        ) : null}
        {error ? <p className="mt-4 text-sm text-sale">{error}</p> : null}
        {unavailable ? <p className="mt-4 text-sm text-sale">Remove unavailable items from your bag before placing the order.</p> : null}
        {stockShort?.product ? (
          <p className="mt-4 text-sm text-sale">
            {stockShort.product.name} has {variantQuantity(stockShort.product.stock, stockShort.line.color, stockShort.line.size)} available in that size and colour. Lower the quantity before placing the order.
          </p>
        ) : null}
      </div>
      <div className="px-5 pb-6 text-center">
        <button type="button" onClick={() => push({ type: "bag", review: true })} className="text-sm underline underline-offset-4">
          Review bag
        </button>
      </div>
      <Footer settings={data.settings} items={data.footer} />
    </div>
  );
}

function PickupPlaces({
  lines,
  grouped,
  fallback,
}: {
  lines: { product: { sourceShop: { name: string; location: string; locationUrl: string; pickupAddress: string } } | null }[];
  grouped: boolean;
  fallback: { companyName: string; location: string; locationUrl: string; pickupAddress: string };
}) {
  const seen = new Set<string>();
  const stops = lines.flatMap(({ product }) => {
    const place = placeOf(product?.sourceShop, fallback);
    const key = `${place.name}|${place.location}`;
    if (seen.has(key)) return [];
    seen.add(key);
    return [place];
  });
  return (
    <div className="space-y-2 text-sm leading-6">
      {stops.map((stop) => (
        <p key={`${stop.name}-${stop.location}`}>
          {grouped ? `${stop.name}: ` : "Pick up at "}
          {stop.href ? (
            <a href={stop.href} target="_blank" rel="noopener noreferrer" className="font-medium text-link-600 underline underline-offset-4">
              {stop.location}
            </a>
          ) : (
            <span className="font-medium">{stop.location}</span>
          )}
        </p>
      ))}
    </div>
  );
}

// function Field({
//   label,
//   value,
//   onChange,
//   type = "text",
//   autoComplete,
// }: {
//   label: string;
//   value: string;
//   onChange: (value: string) => void;
//   type?: string;
//   autoComplete?: string;
// }) {
//   return (
//     <label className="block text-sm">
//       <span className="mb-1 block text-muted">{label}</span>
//       <input
//         type={type}
//         value={value}
//         autoComplete={autoComplete}
//         onChange={(event) => onChange(event.target.value)}
//         className="w-full rounded-xl border border-line px-3 py-3 outline-none"
//       />
//     </label>
//   );
// }

// function Review({
//   subtotal,
//   delivery,
//   total,
//   fulfillment,
//   awaitingLocation = false,
//   providerName,
//   mtaaniPoint,
//   estimateLabel,
//   vatInclusive,
//   onBuy,
//   onMpesa,
//   busy,
//   placeOrderRef,
// }: {
//   subtotal: number;
//   delivery: number;
//   total: number;
//   fulfillment: Fulfillment;
//   awaitingLocation?: boolean;
//   providerName: string | null;
//   mtaaniPoint: MtaaniPoint | null;
//   estimateLabel: string | null;
//   vatInclusive: boolean;
//   onBuy: () => void;
//   onMpesa: (() => void) | null;
//   busy: boolean;
//   placeOrderRef: React.RefObject<HTMLButtonElement | null>;
// }) {
//   const { bag, data, member } = useStore();
//   const signedIn = Boolean(member);
//   const currency = data.settings.currency === "GBP" ? "GBP" : "KES";
//   const membersPrompt = !signedIn && bag.some((line) => data.products.find((product) => product.id === line.productId)?.membersOnly);
//   const feeLabel =
//     fulfillment === "pickup"
//       ? "Store pickup"
//       : fulfillment === "mtaani"
//         ? `Pickup Mtaani${mtaaniPoint ? ` (${mtaaniPoint.name})` : ""}`
//         : providerName
//           ? `Delivery (${providerName})`
//           : "Delivery";

//   return (
//     <div className="mt-6 border-t border-line pt-5">
//       <h3 className="text-2xl font-medium">Order Review</h3>
//       {estimateLabel && fulfillment === "delivery" && !awaitingLocation ? (
//         <p className="mt-2 text-xs text-muted">Estimated delivery: {estimateLabel}</p>
//       ) : null}
//       {fulfillment === "mtaani" && mtaaniPoint?.availabilityEstimate ? (
//         <p className="mt-2 text-xs text-muted">Estimated availability: {mtaaniPoint.availabilityEstimate}</p>
//       ) : null}
//       <ul className="mt-4 space-y-3 text-sm">
//         {bag.map((line) => {
//           const product = data.products.find((item) => item.id === line.productId);
//           return (
//             <li key={line.key} className="flex justify-between gap-3">
//               <span>
//                 {product?.name ?? "Item"} × {line.quantity}
//               </span>
//               {product ? <ProductPrice product={product} member={signedIn} quantity={line.quantity} /> : <span />}
//             </li>
//           );
//         })}
//       </ul>
//       <div className="mt-4 space-y-1 text-sm">
//         <p className="flex justify-between"><span>Subtotal</span><span>{formatMoney(subtotal, currency)}</span></p>
//         <p className="flex justify-between">
//           <span>{feeLabel}</span>
//           <span>{awaitingLocation ? "Enter location" : delivery === 0 ? "Free" : formatMoney(delivery, currency)}</span>
//         </p>
//         <p className="flex justify-between text-base font-medium">
//           <span>
//             Total{vatInclusive ? <span className="ml-2 text-xs font-normal text-muted">VAT inclusive</span> : null}
//           </span>
//           <span>{formatMoney(total, currency)}</span>
//         </p>
//       </div>
//       <button
//         ref={placeOrderRef}
//         type="button"
//         disabled={busy}
//         onClick={onBuy}
//         className="mt-5 w-full rounded-full bg-ink py-3.5 text-canvas focus:outline-2 focus:outline-offset-2 focus:outline-ink disabled:opacity-50"
//       >
//         {busy ? "Placing order…" : "Place order"}
//       </button>
//       {membersPrompt ? <p className="mt-2 text-xs text-muted">claim members&apos; only price discount by signing in</p> : null}
//       {onMpesa && currency !== "GBP" ? (
//         <button type="button" disabled={busy} onClick={onMpesa} className="mt-3 w-full rounded-full border border-ink py-3.5 disabled:opacity-50">
//           Pay with M-Pesa
//         </button>
//       ) : null}
//     </div>
//   );
// }

// function CardReview({
//   subtotal,
//   delivery,
//   total,
//   fulfillment,
//   awaitingLocation = false,
//   providerName,
//   mtaaniPoint,
//   estimateLabel,
//   vatInclusive,
//   billing,
//   onCard,
//   busy,
//   placeOrderRef,
// }: {
//   subtotal: number;
//   delivery: number;
//   total: number;
//   fulfillment: Fulfillment;
//   awaitingLocation?: boolean;
//   providerName: string | null;
//   mtaaniPoint: MtaaniPoint | null;
//   estimateLabel: string | null;
//   vatInclusive: boolean;
//   billing: { name: string; email: string; phone: string };
//   onCard: (
//     stripe: ReturnType<typeof useCardPayment>["stripe"],
//     elements: ReturnType<typeof useCardPayment>["elements"],
//   ) => void;
//   busy: boolean;
//   placeOrderRef: React.RefObject<HTMLButtonElement | null>;
// }) {
//   const { bag, data, member } = useStore();
//   const { stripe, elements } = useCardPayment();
//   const signedIn = Boolean(member);
//   const currency = data.settings.currency === "GBP" ? "GBP" : "KES";
//   const membersPrompt = !signedIn && bag.some((line) => data.products.find((product) => product.id === line.productId)?.membersOnly);
//   const feeLabel =
//     fulfillment === "pickup"
//       ? "Store pickup"
//       : fulfillment === "mtaani"
//         ? `Pickup Mtaani${mtaaniPoint ? ` (${mtaaniPoint.name})` : ""}`
//         : providerName
//           ? `Delivery (${providerName})`
//           : "Delivery";

//   return (
//     <div className="mt-6 border-t border-line pt-5">
//       <h3 className="text-2xl font-medium">Order Review</h3>
//       {estimateLabel && fulfillment === "delivery" && !awaitingLocation ? (
//         <p className="mt-2 text-xs text-muted">Estimated delivery: {estimateLabel}</p>
//       ) : null}
//       {fulfillment === "mtaani" && mtaaniPoint?.availabilityEstimate ? (
//         <p className="mt-2 text-xs text-muted">Estimated availability: {mtaaniPoint.availabilityEstimate}</p>
//       ) : null}
//       <ul className="mt-4 space-y-3 text-sm">
//         {bag.map((line) => {
//           const product = data.products.find((item) => item.id === line.productId);
//           return (
//             <li key={line.key} className="flex justify-between gap-3">
//               <span>
//                 {product?.name ?? "Item"} × {line.quantity}
//               </span>
//               {product ? <ProductPrice product={product} member={signedIn} quantity={line.quantity} /> : <span />}
//             </li>
//           );
//         })}
//       </ul>
//       <div className="mt-4 space-y-1 text-sm">
//         <p className="flex justify-between"><span>Subtotal</span><span>{formatMoney(subtotal, currency)}</span></p>
//         <p className="flex justify-between">
//           <span>{feeLabel}</span>
//           <span>{awaitingLocation ? "Enter location" : delivery === 0 ? "Free" : formatMoney(delivery, currency)}</span>
//         </p>
//         <p className="flex justify-between text-base font-medium">
//           <span>
//             Total{vatInclusive ? <span className="ml-2 text-xs font-normal text-muted">VAT inclusive</span> : null}
//           </span>
//           <span>{formatMoney(total, currency)}</span>
//         </p>
//       </div>
//       <CardDetails billing={billing} />
//       <button
//         ref={placeOrderRef}
//         type="button"
//         disabled={busy || !stripe || !elements}
//         onClick={() => onCard(stripe, elements)}
//         className="mt-5 w-full rounded-full bg-ink py-3.5 text-canvas focus:outline-2 focus:outline-offset-2 focus:outline-ink disabled:opacity-50"
//       >
//         {busy ? "Paying…" : "Pay with card"}
//       </button>
//       {membersPrompt ? <p className="mt-2 text-xs text-muted">claim members&apos; only price discount by signing in</p> : null}
//     </div>
//   );
// }
