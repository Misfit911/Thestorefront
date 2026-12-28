"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { listOrdersAction, reconcilePaymentsAction, saveParcelDetailsAction, updateOrderStatusAction } from "@/app/admin/actions";
import type { AdminOrder } from "@/lib/admin-orders";
import { formatMoney } from "@/lib/money";
import { formatEstimateDateRange } from "@/lib/delivery-estimate";
import { isOpenFulfilment, nextStatuses, orderStatusLabel } from "@/lib/order-status";
import { bookingStatusLabel, nextBookingActions } from "@/lib/services";
import type { PaymentReadiness, ReconcileAction } from "@/lib/reconcile";

type Filter = "fulfil" | "pending" | "all";

type ReconcileResult = {
  orderNumber: string;
  provider: string;
  action: ReconcileAction | "error";
  detail: string;
};

function readinessLine(readiness: PaymentReadiness) {
  const stripe =
    readiness.stripe === "live"
      ? "Stripe is in live mode."
      : readiness.stripe === "test"
        ? "Stripe is in test mode."
        : readiness.stripe === "mismatch"
          ? "Stripe keys do not match test and live."
          : "Stripe is not configured.";
  const webhook = readiness.stripeWebhook ? "Card webhook secret is set." : "Card webhook secret is missing.";
  const mpesa =
    readiness.mpesa === "production"
      ? "M-Pesa is set to production."
      : readiness.mpesa === "sandbox"
        ? "M-Pesa is still in sandbox."
        : "M-Pesa is not configured.";
  const callback = readiness.mpesaCallback ? "M-Pesa callback URL is set." : "M-Pesa callback URL is missing.";
  return `${stripe} ${webhook} ${mpesa} ${callback}`;
}

export function OrdersPanel({ storeId = null, showStore = false }: { storeId?: string | null; showStore?: boolean }) {
  const router = useRouter();
  const [orders, setOrders] = useState<AdminOrder[]>([]);
  const [readiness, setReadiness] = useState<PaymentReadiness | null>(null);
  const [filter, setFilter] = useState<Filter>("fulfil");
  const [query, setQuery] = useState("");
  const [search, setSearch] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [checks, setChecks] = useState<ReconcileResult[] | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const result = await listOrdersAction(storeId);
    setOrders(result.orders);
    setReadiness(result.readiness);
  }

  useEffect(() => {
    void load();
  }, [storeId]);

  const needle = search.trim().toLowerCase();
  const visible = orders.filter((order) => {
    if (filter === "fulfil" && !isOpenFulfilment(order.status, order.orderKind)) return false;
    if (filter === "pending" && order.status !== "pending") return false;
    if (!needle) return true;
    const haystack = [
      order.orderNumber,
      order.orderKind === "service" ? "service booking" : "",
      order.bookingMeta?.serviceName,
      order.bookingMeta?.preferredDate,
      order.bookingMeta?.preferredTime,
      order.bookingMeta?.specialRequests,
      ...(order.bookingMeta?.intakeAnswers ?? []).flatMap((ans) => [ans.label, ans.value]),
      showStore ? order.storeName : "",
      order.fullName,
      order.email,
      order.phone,
      order.status,
      order.area,
      order.street,
      order.deliveryProvider,
      order.deliveryProviderName,
      order.pickupPointId,
      order.pickupPointName,
      order.pickupPointAddress,
      order.deliveryDestination,
      order.deliveryZone,
      order.deliveryEstimateLabel,
      order.deliveryBuilding,
      order.deliveryInstructions,
      order.note,
      order.mpesaReceipt,
      ...order.items.flatMap((item) => [item.name, item.color, item.size]),
    ]
      .filter(Boolean)
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });

  return (
    <div className="space-y-4">
      {storeId ? null : (
      <section className="min-w-0 overflow-hidden rounded-2xl bg-white p-4 sm:p-5">
        <h2 className="text-lg font-medium">Payment check</h2>
        <p className="mt-2 text-sm leading-6 text-muted">
          {readiness ? readinessLine(readiness) : "Checking payment setup…"}
        </p>
        <p className="mt-2 text-sm leading-6">
          Reconciliation asks Stripe or Safaricom about each unpaid order and marks it paid, failed, or still waiting. A mismatch is left unpaid.
        </p>
        {readiness && (readiness.stripe !== "live" || readiness.mpesa !== "production") ? (
          <p className="mt-2 text-sm leading-6">
            Live customer payments need live Stripe keys and MPESA_ENV=production. This check uses whatever mode is configured now.
          </p>
        ) : null}
        <button
          type="button"
          disabled={busy}
          className="mt-4 rounded-full bg-ink px-5 py-2 text-sm text-canvas disabled:opacity-50"
          onClick={async () => {
            setBusy(true);
            setMessage(null);
            const result = await reconcilePaymentsAction();
            setBusy(false);
            if ("error" in result && result.error) {
              setMessage(result.error);
              return;
            }
            if ("rows" in result) setChecks(result.rows);
            setMessage("checked" in result ? `Checked ${result.checked} unpaid order${result.checked === 1 ? "" : "s"}.` : "Checked.");
            await load();
            router.refresh();
          }}
        >
          {busy ? "Checking…" : "Reconcile payments"}
        </button>
        {checks && checks.length > 0 ? (
          <ul className="mt-4 space-y-2 text-sm">
            {checks.map((row) => (
              <li key={`${row.orderNumber}-${row.provider}`} className="border-t border-line pt-2">
                <span className="font-medium">{row.orderNumber}</span> · {row.provider} · {row.action.replaceAll("_", " ")}
                <span className="mt-1 block text-muted">{row.detail}</span>
              </li>
            ))}
          </ul>
        ) : null}
      </section>
      )}
      {message ? <p className="text-sm">{message}</p> : null}

      <section className="min-w-0 overflow-hidden rounded-2xl bg-white p-4 sm:p-5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-medium">Orders</h2>
          <div className="flex gap-2">
            {(
              [
                ["fulfil", "To fulfil"],
                ["pending", "Pending"],
                ["all", "All"],
              ] as const
            ).map(([id, label]) => (
              <button
                key={id}
                type="button"
                onClick={() => setFilter(id)}
                className={`rounded-full px-3 py-1.5 text-sm transition-colors ${
                  filter === id
                    ? "bg-ink text-studio-active"
                    : "bg-canvas text-ink"
                }`}
              >
                {label}
              </button>
            ))}
          </div>
        </div>
        <form
          className="mt-4 flex gap-2"
          onSubmit={(event) => {
            event.preventDefault();
            setSearch(query);
          }}
        >
          <input
            value={query}
            onChange={(event) => setQuery(event.target.value)}
            placeholder="Order number, name, email, or phone"
            className="min-w-0 flex-1 rounded-lg border border-line px-3 py-2 text-sm"
          />
          <button type="submit" className="shrink-0 rounded-full bg-ink px-4 py-2 text-sm text-canvas">
            Search
          </button>
        </form>
        {visible.length === 0 ? (
          <p className="mt-4 text-sm text-muted">{needle ? "No orders match this search." : "No orders in this list."}</p>
        ) : null}
        <div className="mt-4 space-y-4">
          {visible.map((order) => {
            const isService = order.orderKind === "service";
            const booking = order.bookingMeta;
            const statusText = isService
              ? bookingStatusLabel(booking?.bookingStatus ?? order.status)
              : orderStatusLabel(order.status);
            return (
              <article key={order.id} className="border-t border-line pt-4 text-sm leading-6">
                <div className="flex flex-wrap items-baseline justify-between gap-2">
                  <p className="flex flex-wrap items-center gap-2 font-medium">
                    {order.status === "placed" || (order.status === "received" && order.paymentMethod === "card") || (isService && order.status === "pending") ? (
                      <span className="inline-block h-2.5 w-2.5 rounded-full bg-sale" aria-label={isService ? "Pending booking" : "New order"} />
                    ) : null}
                    {order.orderNumber}
                    {isService ? (
                      <span className="rounded-full bg-canvas px-2 py-0.5 text-xs font-normal text-ink">Service</span>
                    ) : null}
                    {showStore ? ` · ${order.storeName}` : ""}
                  </p>
                  <p>{statusText}</p>
                </div>
                <p className="text-muted">{new Date(order.createdAt).toLocaleString("en-KE", { timeZone: "Africa/Nairobi" })}</p>
                {order.statusDetail ? <p className="text-muted">{order.statusDetail}</p> : null}
                <p className="mt-2">{order.fullName}</p>
                <p>{order.phone}</p>
                <p>{order.email}</p>

                {isService ? (
                  <div className="mt-2 space-y-1 rounded-xl bg-canvas p-3">
                    <p className="font-medium">{booking?.serviceName || order.items[0]?.name || "Service booking"}</p>
                    {booking?.preferredDate || booking?.preferredTime ? (
                      <p>
                        Preferred slot: {[booking.preferredDate, booking.preferredTime].filter(Boolean).join(" at ")}
                      </p>
                    ) : null}
                    {booking?.intakeAnswers && booking.intakeAnswers.length > 0 ? (
                      <ul className="space-y-0.5 pt-1">
                        {booking.intakeAnswers.map((answer, idx) => (
                          <li key={`${answer.key}-${idx}`}>
                            <span className="text-muted">{answer.label}:</span> {answer.value}
                          </li>
                        ))}
                      </ul>
                    ) : null}
                    {booking?.specialRequests ? (
                      <p>
                        <span className="text-muted">Special requests:</span> {booking.specialRequests}
                      </p>
                    ) : null}
                    {booking?.estimateCents && booking.estimateCents > 0 ? (
                      <p className="text-muted">
                        Estimate (not charged): {formatMoney(booking.estimateCents, booking.currency)}
                      </p>
                    ) : (
                      <p className="text-muted">Booking request (not charged)</p>
                    )}
                  </div>
                ) : (
                  <>
                    <p>
                      {order.fulfillment === "pickup"
                        ? `Store pickup · ${order.pickupPointName ? `${order.pickupPointName} · ` : ""}${order.pickupPointAddress || order.pickupAddress || "Store"}`
                        : order.fulfillment === "mtaani"
                          ? `Pickup Mtaani · ${[order.pickupPointName, order.pickupPointAddress || [order.area, order.street].filter(Boolean).join(", ")].filter(Boolean).join(" — ")}`
                          : order.fulfillment === "details"
                            ? `Delivery details · ${[order.area, order.street].filter(Boolean).join(", ")}`
                            : `Delivery${order.deliveryProviderName || order.deliveryProvider ? ` (${order.deliveryProviderName || order.deliveryProvider})` : ""} · ${[order.area, order.street].filter(Boolean).join(", ")}`}
                    </p>
                    {order.fulfillment === "mtaani" && order.pickupPointId ? (
                      <p className="text-xs text-muted">Point ID: {order.pickupPointId}</p>
                    ) : null}
                    {order.fulfillment !== "pickup" && (order.deliveryBuilding || order.deliveryInstructions) ? (
                      <p className="text-muted">
                        {[
                          order.deliveryBuilding ? `Building/flat: ${order.deliveryBuilding}` : null,
                          order.deliveryInstructions ? `Instructions: ${order.deliveryInstructions}` : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : null}
                    {order.fulfillment !== "pickup" &&
                    (order.deliveryDestination ||
                      order.deliveryZone ||
                      order.deliveryEstimateLabel ||
                      order.deliveryEstimateMinDate ||
                      order.deliveryEstimateMaxDate) ? (
                      <p className="text-muted">
                        {[
                          order.deliveryDestination ? `Destination: ${order.deliveryDestination}` : null,
                          order.deliveryZone ? `Zone: ${order.deliveryZone}` : null,
                          order.deliveryEstimateLabel
                            ? `Est.: ${order.deliveryEstimateLabel}`
                            : order.deliveryEstimateMinDate || order.deliveryEstimateMaxDate
                              ? `Est.: ${formatEstimateDateRange(order.deliveryEstimateMinDate ?? "", order.deliveryEstimateMaxDate ?? "")}`
                              : null,
                        ]
                          .filter(Boolean)
                          .join(" · ")}
                      </p>
                    ) : null}
                    {order.deliveryLat !== null && order.deliveryLng !== null ? (
                      <p className="text-xs text-muted">
                        Coords: {order.deliveryLat.toFixed(5)}, {order.deliveryLng.toFixed(5)}{" "}
                        <a
                          href={`https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(order.deliveryLat))}&mlon=${encodeURIComponent(String(order.deliveryLng))}#map=16/${encodeURIComponent(String(order.deliveryLat))}/${encodeURIComponent(String(order.deliveryLng))}`}
                          target="_blank"
                          rel="noopener noreferrer"
                          className="underline underline-offset-2 text-link-600"
                        >
                          Map
                        </a>
                      </p>
                    ) : null}
                    {order.note ? <p>Note: {order.note}</p> : null}
                    <ul className="mt-2 space-y-1">
                      {order.items.map((item, index) => (
                        <li key={`${item.name}-${index}`}>
                          {item.name} × {item.quantity}
                          {[item.color, item.size].filter(Boolean).length > 0 ? ` · ${[item.color, item.size].filter(Boolean).join(" / ")}` : ""}
                          {" · "}
                          {formatMoney(item.unitPriceCents * item.quantity, order.currency)}
                        </li>
                      ))}
                    </ul>
                    <p className="mt-2 font-medium">
                      {formatMoney(order.totalCents, order.currency)}
                      {order.vatInclusiveLabel ? <span className="ml-2 text-xs font-normal text-muted">VAT inclusive</span> : null}
                      {" · "}
                      {order.paymentMethod === "mpesa" ? "M-Pesa" : order.paymentMethod === "card" ? "Card" : "Unpaid"}
                      {order.deliveryFeeCents > 0
                        ? ` · ${order.fulfillment === "mtaani" ? "Pickup Mtaani fee" : "delivery"} ${formatMoney(order.deliveryFeeCents, order.currency)}`
                        : order.fulfillment === "pickup"
                          ? " · Free store pickup"
                          : ""}
                    </p>
                    {order.mpesaReceipt ? <p>M-Pesa receipt {order.mpesaReceipt}</p> : null}
                    {order.stripePaymentIntentId ? <p className="break-all text-muted">Card reference {order.stripePaymentIntentId}</p> : null}
                    {order.fulfillment === "delivery" ? (
                      <ParcelDetailsBox
                        order={order}
                        onSaved={async (msg) => {
                          setMessage(msg);
                          await load();
                          router.refresh();
                        }}
                      />
                    ) : null}
                  </>
                )}

                <div className="mt-3 flex flex-wrap gap-2">
                  {isService
                    ? nextBookingActions(order.status, booking?.bookingStatus).map((action) => {
                        const label =
                          action === "accepted"
                            ? "Accept booking"
                            : action === "rejected"
                              ? "Reject booking"
                              : action === "cancelled"
                                ? "Cancel booking"
                                : "Mark completed";
                        return (
                          <button
                            key={action}
                            type="button"
                            className="rounded-full border border-line px-3 py-1.5"
                            onClick={async () => {
                              if (
                                (action === "rejected" || action === "cancelled") &&
                                !window.confirm(`${action === "rejected" ? "Reject" : "Cancel"} booking ${order.orderNumber}?`)
                              ) {
                                return;
                              }
                              const result = await updateOrderStatusAction(order.id, action);
                              setMessage(
                                "error" in result
                                  ? result.error ?? "Could not update the booking"
                                  : `${order.orderNumber} is now ${bookingStatusLabel(action).toLowerCase()}.`,
                              );
                              await load();
                              router.refresh();
                            }}
                          >
                            {label}
                          </button>
                        );
                      })
                    : nextStatuses(order.status, order.fulfillment).map((status) => (
                        <button
                          key={status}
                          type="button"
                          className="rounded-full border border-line px-3 py-1.5"
                          onClick={async () => {
                            if (status === "cancelled" && !window.confirm(`Cancel ${order.orderNumber} and return the stock?`)) return;
                            const result = await updateOrderStatusAction(order.id, status);
                            setMessage("error" in result ? result.error ?? "Could not update the order" : `${order.orderNumber} is now ${orderStatusLabel(status).toLowerCase()}.`);
                            await load();
                            router.refresh();
                          }}
                        >
                          {status === "cancelled" ? "Cancel order" : status === "received" ? "Mark as received" : `Mark ${orderStatusLabel(status).toLowerCase()}`}
                        </button>
                      ))}
                </div>
              </article>
            );
          })}
        </div>
      </section>
    </div>
  );
}

function ParcelDetailsBox({
  order,
  onSaved,
}: {
  order: AdminOrder;
  onSaved: (message: string) => Promise<void>;
}) {
  const [actualWeight, setActualWeight] = useState(
    order.parcelActualWeightKg != null ? String(order.parcelActualWeightKg) : "",
  );
  const [lengthCm, setLengthCm] = useState(order.parcelLengthCm != null ? String(order.parcelLengthCm) : "");
  const [widthCm, setWidthCm] = useState(order.parcelWidthCm != null ? String(order.parcelWidthCm) : "");
  const [heightCm, setHeightCm] = useState(order.parcelHeightCm != null ? String(order.parcelHeightCm) : "");
  const [preset, setPreset] = useState(order.parcelPackagingPreset ?? order.deliveryPackagingPreset ?? "");
  const [courier, setCourier] = useState(order.parcelCourier ?? order.deliveryProviderName ?? order.deliveryProvider ?? "");
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const dimsText = order.deliveryDimensions
    ? `${order.deliveryDimensions.lengthCm}×${order.deliveryDimensions.widthCm}×${order.deliveryDimensions.heightCm} cm`
    : null;

  async function save(event: React.FormEvent) {
    event.preventDefault();
    if (saving) return;
    setSaving(true);
    setError(null);
    const parseOpt = (raw: string) => (raw.trim() === "" ? null : Number(raw));
    const result = await saveParcelDetailsAction({
      orderId: order.id,
      actualWeightKg: parseOpt(actualWeight),
      lengthCm: parseOpt(lengthCm),
      widthCm: parseOpt(widthCm),
      heightCm: parseOpt(heightCm),
      packagingPreset: preset.trim(),
      courier: courier.trim(),
    });
    setSaving(false);
    if ("error" in result && result.error) {
      setError(result.error);
      return;
    }
    const diffText =
      "diffCents" in result && typeof result.diffCents === "number"
        ? ` (variance ${result.diffCents >= 0 ? "+" : "-"}${formatMoney(Math.abs(result.diffCents), order.currency)})`
        : "";
    await onSaved(
      ("note" in result && result.note) ||
        `Parcel details saved for ${order.orderNumber}${diffText}. Customer order total unchanged.`,
    );
  }

  return (
    <details className="mt-3 rounded-xl border border-line bg-canvas/30 p-3 text-xs">
      <summary className="cursor-pointer select-none font-medium text-ink">
        Parcel details
        {order.deliveryRateCardVersion != null ? ` · Card v${order.deliveryRateCardVersion}` : ""}
        {order.deliveryIsEstimated ? " · Estimated" : ""}
        {order.parcelFeeDiffCents != null
          ? ` · Variance ${order.parcelFeeDiffCents >= 0 ? "+" : "-"}${formatMoney(Math.abs(order.parcelFeeDiffCents), order.currency)}`
          : ""}
      </summary>
      <div className="mt-2 space-y-2">
        <p className="text-muted">
          {[
            order.deliveryService ? `Service: ${order.deliveryService}` : null,
            order.deliveryZone ? `Zone: ${order.deliveryZone}${order.deliveryZoneIsRemote ? " (remote)" : ""}` : null,
            order.deliveryRateCardVersion != null ? `Rate card: v${order.deliveryRateCardVersion}` : "Rate card: flat/estimated",
            order.deliveryActualWeightKg != null ? `Est. actual: ${order.deliveryActualWeightKg} kg` : null,
            order.deliveryVolumetricWeightKg != null ? `Est. vol: ${order.deliveryVolumetricWeightKg} kg` : null,
            order.deliveryChargeableWeightKg != null ? `Chargeable: ${order.deliveryChargeableWeightKg} kg` : null,
            dimsText ? `Dims: ${dimsText}` : null,
            order.deliveryPackagingPreset ? `Preset: ${order.deliveryPackagingPreset}` : null,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        {order.parcelRecalculatedFeeCents != null ? (
          <p className="font-medium text-ink">
            Recalculated fee: {formatMoney(order.parcelRecalculatedFeeCents, order.currency)} · Charged:{" "}
            {formatMoney(order.deliveryFeeCents, order.currency)} · Difference:{" "}
            <span className={order.parcelFeeDiffCents && order.parcelFeeDiffCents > 0 ? "text-sale" : "text-emerald-700"}>
              {(order.parcelFeeDiffCents ?? 0) >= 0 ? "+" : "-"}
              {formatMoney(Math.abs(order.parcelFeeDiffCents ?? 0), order.currency)}
            </span>
          </p>
        ) : null}
        <form className="grid grid-cols-2 gap-2 sm:grid-cols-3" onSubmit={(event) => void save(event)}>
          <label className="block">
            Actual weight (kg)
            <input
              type="number"
              min="0"
              step="any"
              className="mt-0.5 w-full rounded border border-line bg-white px-2 py-1 text-xs"
              value={actualWeight}
              onChange={(event) => setActualWeight(event.target.value)}
            />
          </label>
          <label className="block">
            Length (cm)
            <input
              type="number"
              min="0"
              step="any"
              className="mt-0.5 w-full rounded border border-line bg-white px-2 py-1 text-xs"
              value={lengthCm}
              onChange={(event) => setLengthCm(event.target.value)}
            />
          </label>
          <label className="block">
            Width (cm)
            <input
              type="number"
              min="0"
              step="any"
              className="mt-0.5 w-full rounded border border-line bg-white px-2 py-1 text-xs"
              value={widthCm}
              onChange={(event) => setWidthCm(event.target.value)}
            />
          </label>
          <label className="block">
            Height (cm)
            <input
              type="number"
              min="0"
              step="any"
              className="mt-0.5 w-full rounded border border-line bg-white px-2 py-1 text-xs"
              value={heightCm}
              onChange={(event) => setHeightCm(event.target.value)}
            />
          </label>
          <label className="block">
            Packaging preset
            <input
              type="text"
              className="mt-0.5 w-full rounded border border-line bg-white px-2 py-1 text-xs"
              value={preset}
              onChange={(event) => setPreset(event.target.value)}
            />
          </label>
          <label className="block">
            Courier
            <input
              type="text"
              className="mt-0.5 w-full rounded border border-line bg-white px-2 py-1 text-xs"
              value={courier}
              onChange={(event) => setCourier(event.target.value)}
            />
          </label>
          <div className="col-span-2 flex flex-wrap items-center gap-2 sm:col-span-3">
            <button
              type="submit"
              disabled={saving}
              className="rounded-full bg-ink px-3 py-1 text-xs text-canvas disabled:opacity-50"
            >
              {saving ? "Recalculating…" : "Save & recalculate"}
            </button>
            <span className="text-[11px] text-muted">Recalculates from snapshotted card only; customer total is never changed.</span>
          </div>
          {error ? <p className="col-span-2 text-sale sm:col-span-3">{error}</p> : null}
        </form>
      </div>
    </details>
  );
}
