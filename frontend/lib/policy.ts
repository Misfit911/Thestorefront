import {
  estimateDelivery,
  formatEstimateDays,
  readDeliveryEstimateConfig,
  type DeliveryEstimateConfig,
} from "./delivery-estimate";
import {
  enabledShopProviders,
  lowestEnabledFeeCents,
  activeMtaaniPoints,
  hasCatalogueProviderConfig,
} from "./delivery-providers";
import { formatMoney } from "./money";

export const DEMO_DELIVERY_RETURNS =
  "The delivery fee, or free delivery, is the amount shown at checkout. Store pickup is free where offered; Pickup Mtaani agent fees apply where selected. An unworn item may be brought back to the store within 30 days with the order number. The shop decides whether to accept the return.";

export type BagDeliveryNoteInput = {
  /** Legacy fields kept optional for backwards compatibility with older callers. */
  feeLabel?: string;
  thresholdLabel?: string;
  free?: boolean;
  /** Live shop configuration for dynamic bag delivery note. */
  country?: string | null;
  currency?: string | null;
  timezone?: string | null;
  deliveryEnabled?: boolean;
  pickupEnabled?: boolean;
  mtaaniEnabled?: boolean;
  deliveryFeeCents?: number;
  freeDeliveryThresholdCents?: number;
  deliveryProviders?: unknown;
  mtaaniPoints?: unknown;
  deliveryEstimateConfig?: DeliveryEstimateConfig | null;
  /** Set once the shopper has picked a specific fulfilment method. */
  selectedMethod?: "delivery" | "pickup" | "mtaani" | null;
  selectedFeeCents?: number | null;
  subtotalCents?: number;
  now?: Date;
};

function buildTimingSentence(input: BagDeliveryNoteInput): string {
  const config = readDeliveryEstimateConfig(input.deliveryEstimateConfig, input.timezone ?? undefined);
  if (config) {
    const parts: string[] = [];
    const localLabel = formatEstimateDays(config.localDays.min, config.localDays.max);
    parts.push(`${config.dispatchTown} delivery takes ${localLabel}.`);
    if (config.majorTowns.length > 0) {
      parts.push(`Major towns take ${formatEstimateDays(config.majorDays.min, config.majorDays.max)}.`);
    }
    const remoteLabel = formatEstimateDays(config.remoteDays.min, config.remoteDays.max);
    parts.push(`Other areas take ${remoteLabel}.`);
    const est = estimateDelivery(config, null, input.now ?? new Date(), input.timezone ?? undefined);
    if (!est.configured) return "";
    return parts.join(" ");
  }

  if (input.deliveryEnabled && hasCatalogueProviderConfig(input.deliveryProviders, input.country)) {
    const enabled = enabledShopProviders(input.deliveryProviders, input.country);
    if (enabled.length > 0) {
      const min = Math.min(...enabled.map((p) => p.minDays));
      const max = Math.max(...enabled.map((p) => p.maxDays));
      return `Estimated delivery: ${formatEstimateDays(min, max)}.`;
    }
  }
  return "";
}

export function bagDeliveryNote(input: BagDeliveryNoteInput): string {
  const hasRichConfig =
    input.country !== undefined ||
    input.deliveryProviders !== undefined ||
    input.deliveryEnabled !== undefined ||
    input.deliveryEstimateConfig !== undefined;

  // Legacy caller fallback (no hardcoded Nairobi timings).
  if (!hasRichConfig) {
    const timing = buildTimingSentence(input);
    const feePart = input.free
      ? "Free delivery for this bag."
      : input.feeLabel
        ? `Delivery fee is ${input.feeLabel}.`
        : "Delivery options are shown at checkout.";
    const thresholdPart =
      !input.free && input.thresholdLabel
        ? ` Free doorstep delivery on orders of ${input.thresholdLabel} or more.`
        : "";
    return [feePart + thresholdPart, timing].filter(Boolean).join(" ").trim();
  }

  const currency = input.currency === "GBP" ? "GBP" : "KES";
  const deliveryEnabled = Boolean(input.deliveryEnabled);
  const pickupEnabled = Boolean(input.pickupEnabled);
  const mtaaniPoints = activeMtaaniPoints(input.mtaaniPoints, input.country, Boolean(input.mtaaniEnabled));
  const lowestFee = deliveryEnabled
    ? lowestEnabledFeeCents({
        country: input.country,
        deliveryEnabled,
        deliveryProviders: input.deliveryProviders,
        deliveryFeeCents: input.deliveryFeeCents ?? 0,
      })
    : null;

  const hasDelivery = lowestFee !== null;
  const hasMtaani = mtaaniPoints.length > 0;
  const hasAnyOption = hasDelivery || pickupEnabled || hasMtaani;

  if (!hasAnyOption) {
    return "Delivery options are shown at checkout.";
  }

  const thresholdCents = Math.max(0, Math.round(input.freeDeliveryThresholdCents ?? 0));
  const hasThreshold = hasDelivery && thresholdCents > 0;
  const thresholdText = hasThreshold
    ? `Free doorstep delivery on orders of ${formatMoney(thresholdCents, currency)} or more.`
    : "";

  const sentences: string[] = [];

  if (input.selectedMethod === "pickup") {
    sentences.push("Store pickup is free.");
  } else if (input.selectedMethod === "mtaani") {
    const fee = Math.max(0, Math.round(input.selectedFeeCents ?? 0));
    sentences.push(`Pickup Mtaani fee is ${fee === 0 ? "free" : formatMoney(fee, currency)}.`);
    if (thresholdText) sentences.push(thresholdText);
  } else if (input.selectedMethod === "delivery") {
    const fee = Math.max(0, Math.round(input.selectedFeeCents ?? 0));
    if (fee === 0) {
      sentences.push("Free delivery for this bag.");
    } else {
      sentences.push(`Selected delivery fee is ${formatMoney(fee, currency)}.`);
      if (thresholdText) sentences.push(thresholdText);
    }
  } else if (hasDelivery) {
    const qualifiesFree =
      hasThreshold &&
      typeof input.subtotalCents === "number" &&
      input.subtotalCents > 0 &&
      input.subtotalCents >= thresholdCents;
    if (qualifiesFree) {
      sentences.push("Free doorstep delivery for this bag.");
    } else if (lowestFee === 0) {
      sentences.push("Delivery is free.");
    } else {
      sentences.push(`Tracked delivery from ${formatMoney(lowestFee, currency)}.`);
      if (thresholdText) sentences.push(thresholdText);
    }
  } else {
    sentences.push("Delivery options are shown at checkout.");
  }

  if (input.selectedMethod !== "pickup" && input.selectedMethod !== "mtaani" && hasDelivery) {
    const timing = buildTimingSentence(input);
    if (timing) sentences.push(timing);
  }

  return sentences.join(" ");
}
