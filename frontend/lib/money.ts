export function kesToCents(kes: number) {
  return Math.round(kes * 100);
}

export function formatKes(cents: number) {
  return formatMoney(cents, "KES");
}

export function formatMoney(cents: number, currency: string = "KES") {
  const negative = cents < 0;
  const absolute = Math.abs(Math.round(cents));
  const major = Math.floor(absolute / 100);
  const remainder = absolute % 100;
  const grouped = major.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  const amount = remainder === 0 ? grouped : `${grouped}.${remainder.toString().padStart(2, "0")}`;
  const prefix = currency === "GBP" ? "£" : "KES ";
  return `${negative ? "-" : ""}${prefix}${amount}`;
}

export function formatShopTime(value: Date | string | number, timezone: string) {
  const date = value instanceof Date ? value : new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: timezone === "Europe/London" ? "Europe/London" : "Africa/Nairobi",
    dateStyle: "medium",
    timeStyle: "short",
  }).format(date);
}

/** Daraja charges whole shillings. Stripe KES amounts stay in cents. */
export function shillingsFromCents(cents: number) {
  return Math.max(1, Math.round(cents / 100));
}

export function deliveryFeeFor(
  subtotalCents: number,
  fulfillment: string,
  settings: { deliveryFeeCents: number; freeDeliveryThresholdCents: number },
) {
  if (fulfillment !== "delivery" || subtotalCents <= 0) return 0;
  if (subtotalCents >= settings.freeDeliveryThresholdCents) return 0;
  return settings.deliveryFeeCents;
}
