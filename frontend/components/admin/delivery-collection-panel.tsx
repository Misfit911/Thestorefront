"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { saveDeliveryCollectionAction } from "@/app/admin/actions";
import { Accordion } from "@/components/admin/studio-extra";
import { inputClass, SaveNote, useSaveNote } from "@/components/commerce/save-note";
import { ProviderLogo } from "@/components/storefront/ProviderLogo";
import { RateCardsPanel } from "@/components/admin/rate-cards-panel";
import type { DeliveryZone } from "@/lib/delivery-estimate";
import { readPackagingPresets, type PackagingPreset } from "@/lib/delivery-pricing";
import {
  coordinatesInCountry,
  COUNTRY_BOUNDS,
  DELIVERY_ZONES,
  normalizeShopCountry,
  providerCatalogueForCountry,
  readMtaaniPoints,
  readShopProviders,
} from "@/lib/delivery-providers";

type ProviderDraft = {
  id: string;
  name: string;
  logoPath: string;
  enabled: boolean;
  fee: string;
  minDays: string;
  maxDays: string;
  zones: DeliveryZone[];
  instructions: string;
};

type MtaaniPointDraft = {
  id: string;
  name: string;
  town: string;
  county: string;
  address: string;
  landmark: string;
  lat: string;
  lng: string;
  contact: string;
  fee: string;
  availabilityEstimate: string;
  active: boolean;
};

type PackagingPresetDraft = {
  id: string;
  name: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  weightKg: string;
  isDefault: boolean;
};

function buildInitialPresets(raw: unknown): PackagingPresetDraft[] {
  return readPackagingPresets(raw).map((p) => ({
    id: p.id,
    name: p.name,
    lengthCm: String(p.lengthCm),
    widthCm: String(p.widthCm),
    heightCm: String(p.heightCm),
    weightKg: String(p.weightKg),
    isDefault: p.isDefault,
  }));
}

function buildInitialProviders(rawProviders: unknown, country: string): ProviderDraft[] {
  const catalogue = providerCatalogueForCountry(country);
  const existing = readShopProviders(rawProviders, country);
  const byId = new Map(existing.map((entry) => [entry.id, entry]));

  const rows: Array<{ order: number; draft: ProviderDraft }> = catalogue.map((entry, idx) => {
    const saved = byId.get(entry.id);
    if (saved) {
      return {
        order: saved.displayOrder,
        draft: {
          id: entry.id,
          name: entry.name,
          logoPath: entry.logoPath,
          enabled: saved.enabled,
          fee: String(saved.feeCents / 100),
          minDays: String(saved.minDays),
          maxDays: String(saved.maxDays),
          zones: saved.zones,
          instructions: saved.instructions,
        },
      };
    }
    return {
      order: 100 + idx,
      draft: {
        id: entry.id,
        name: entry.name,
        logoPath: entry.logoPath,
        enabled: false,
        fee: "0",
        minDays: "1",
        maxDays: "3",
        zones: [],
        instructions: "",
      },
    };
  });

  return rows.sort((a, b) => a.order - b.order).map((row) => row.draft);
}

function buildInitialPoints(rawPoints: unknown): MtaaniPointDraft[] {
  return readMtaaniPoints(rawPoints).map((point) => ({
    id: point.id,
    name: point.name,
    town: point.town,
    county: point.county,
    address: point.address,
    landmark: point.landmark,
    lat: point.lat !== null ? String(point.lat) : "",
    lng: point.lng !== null ? String(point.lng) : "",
    contact: point.contact,
    fee: String(point.feeCents / 100),
    availabilityEstimate: point.availabilityEstimate,
    active: point.active,
  }));
}

function zoneLabel(zone: DeliveryZone) {
  if (zone === "local") return "Local";
  if (zone === "major") return "Major towns";
  return "Remote / other";
}

function moveItem<T>(list: T[], index: number, delta: -1 | 1): T[] {
  const nextIndex = index + delta;
  if (nextIndex < 0 || nextIndex >= list.length) return list;
  const copy = [...list];
  const [item] = copy.splice(index, 1);
  copy.splice(nextIndex, 0, item);
  return copy;
}

export function DeliveryCollectionPanel({
  storeId,
  country,
  currency,
  deliveryEnabled: initialDeliveryEnabled,
  pickupEnabled: initialPickupEnabled,
  pickupAddress: initialPickupAddress,
  freeDeliveryThresholdCents,
  vatInclusiveLabel: initialVatLabel,
  mtaaniEnabled: initialMtaaniEnabled,
  rawProviders,
  rawMtaaniPoints,
  packagingPresets: initialPresets,
  defaultPackagingWeightKg: initialDefaultPackagingWeightKg = null,
  handlingFeeCents: initialHandlingFeeCents = 0,
  vatRatePct: initialVatRatePct = null,
  title = "Delivery & Collection",
}: {
  storeId: string;
  country: string;
  currency: string;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  pickupAddress: string;
  freeDeliveryThresholdCents: number;
  vatInclusiveLabel: boolean;
  mtaaniEnabled: boolean;
  rawProviders: unknown;
  rawMtaaniPoints: unknown;
  packagingPresets?: PackagingPreset[];
  defaultPackagingWeightKg?: number | null;
  handlingFeeCents?: number;
  vatRatePct?: number | null;
  title?: string;
}) {
  const router = useRouter();
  const normalizedCountry = normalizeShopCountry(country) ?? "KE";
  const money = currency === "GBP" || normalizedCountry === "GB" ? "GBP" : "KES";
  const isKenya = normalizedCountry === "KE";
  const save = useSaveNote();

  const [deliveryEnabled, setDeliveryEnabled] = useState(initialDeliveryEnabled);
  const [pickupEnabled, setPickupEnabled] = useState(initialPickupEnabled);
  const [pickupAddress, setPickupAddress] = useState(initialPickupAddress);
  const [freeThreshold, setFreeThreshold] = useState(String((freeDeliveryThresholdCents ?? 0) / 100));
  const [vatInclusiveLabel, setVatInclusiveLabel] = useState(Boolean(initialVatLabel));
  const [mtaaniEnabled, setMtaaniEnabled] = useState(isKenya ? Boolean(initialMtaaniEnabled) : false);
  const [providers, setProviders] = useState<ProviderDraft[]>(() => buildInitialProviders(rawProviders, normalizedCountry));
  const [points, setPoints] = useState<MtaaniPointDraft[]>(() => buildInitialPoints(rawMtaaniPoints));
  const [presets, setPresets] = useState<PackagingPresetDraft[]>(() => buildInitialPresets(initialPresets));
  const [defaultPackagingWeightKg, setDefaultPackagingWeightKg] = useState(
    initialDefaultPackagingWeightKg != null ? String(initialDefaultPackagingWeightKg) : "",
  );
  const [handlingFee, setHandlingFee] = useState(String((initialHandlingFeeCents ?? 0) / 100));
  const [vatRatePct, setVatRatePct] = useState(initialVatRatePct != null ? String(initialVatRatePct) : "");
  const [busy, setBusy] = useState(false);

  function updateProvider(index: number, patch: Partial<ProviderDraft>) {
    setProviders((current) => current.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
    save.edit("providers");
  }

  function toggleProviderZone(index: number, zone: DeliveryZone) {
    setProviders((current) =>
      current.map((item, idx) => {
        if (idx !== index) return item;
        const zones = item.zones.includes(zone) ? item.zones.filter((z) => z !== zone) : [...item.zones, zone];
        return { ...item, zones };
      }),
    );
    save.edit("providers");
  }

  function addPoint() {
    setPoints((current) => [
      ...current,
      {
        id: `pt-${crypto.randomUUID().slice(0, 8)}`,
        name: "",
        town: "",
        county: "",
        address: "",
        landmark: "",
        lat: "",
        lng: "",
        contact: "",
        fee: "0",
        availabilityEstimate: "",
        active: true,
      },
    ]);
    save.edit("mtaaniPoints");
  }

  function updatePoint(index: number, patch: Partial<MtaaniPointDraft>) {
    setPoints((current) => current.map((item, idx) => (idx === index ? { ...item, ...patch } : item)));
    save.edit("mtaaniPoints");
  }

  function removePoint(index: number) {
    setPoints((current) => current.filter((_, idx) => idx !== index));
    save.edit("mtaaniPoints");
  }

  function addPreset() {
    setPresets((current) => [
      ...current,
      {
        id: `box-${crypto.randomUUID().slice(0, 8)}`,
        name: "",
        lengthCm: "",
        widthCm: "",
        heightCm: "",
        weightKg: "0",
        isDefault: current.length === 0,
      },
    ]);
    save.edit("packagingPresets");
  }

  function updatePreset(index: number, patch: Partial<PackagingPresetDraft>) {
    setPresets((current) =>
      current.map((item, idx) => {
        if (patch.isDefault === true) {
          return idx === index ? { ...item, ...patch, isDefault: true } : { ...item, isDefault: false };
        }
        return idx === index ? { ...item, ...patch } : item;
      }),
    );
    save.edit("packagingPresets");
  }

  function removePreset(index: number) {
    setPresets((current) => current.filter((_, idx) => idx !== index));
    save.edit("packagingPresets");
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (busy) return;

    if (pickupEnabled && !pickupAddress.trim()) {
      save.fail("pickupAddress", "Pickup address: add a store pickup address before enabling store pickup");
      return;
    }

    const parsedThreshold = freeThreshold.trim() === "" ? 0 : Number(freeThreshold);
    if (!Number.isFinite(parsedThreshold) || parsedThreshold < 0) {
      save.fail("freeDeliveryThreshold", "Free delivery threshold cannot be negative");
      return;
    }

    const parsedProviders = [];
    for (let i = 0; i < providers.length; i += 1) {
      const p = providers[i];
      const fee = p.fee.trim() === "" ? 0 : Number(p.fee);
      const minDays = Number(p.minDays);
      const maxDays = Number(p.maxDays);
      if (!Number.isFinite(fee) || fee < 0) {
        save.fail("providers", `${p.name}: delivery fee cannot be negative`);
        return;
      }
      if (!Number.isInteger(minDays) || !Number.isInteger(maxDays) || minDays < 0 || maxDays < 0) {
        save.fail("providers", `${p.name}: delivery days must be non-negative whole numbers`);
        return;
      }
      if (minDays > maxDays) {
        save.fail("providers", `${p.name}: min days cannot exceed max days`);
        return;
      }
      parsedProviders.push({
        id: p.id,
        enabled: p.enabled,
        fee,
        minDays,
        maxDays,
        zones: p.zones,
        displayOrder: i,
        instructions: p.instructions.trim(),
      });
    }

    const parsedPoints = [];
    if (isKenya) {
      for (let i = 0; i < points.length; i += 1) {
        const pt = points[i];
        if (!pt.name.trim() || !pt.town.trim() || !pt.address.trim()) {
          save.fail("mtaaniPoints", `Pickup Mtaani point #${i + 1}: name, town, and address are required`);
          return;
        }
        const fee = pt.fee.trim() === "" ? 0 : Number(pt.fee);
        if (!Number.isFinite(fee) || fee < 0) {
          save.fail("mtaaniPoints", `${pt.name}: fee cannot be negative`);
          return;
        }
        const hasLat = pt.lat.trim() !== "";
        const hasLng = pt.lng.trim() !== "";
        if (hasLat !== hasLng) {
          save.fail("mtaaniPoints", `${pt.name}: enter both latitude and longitude or leave both blank`);
          return;
        }
        let lat: number | null = null;
        let lng: number | null = null;
        if (hasLat && hasLng) {
          lat = Number(pt.lat);
          lng = Number(pt.lng);
          if (!coordinatesInCountry(lat, lng, "KE")) {
            save.fail("mtaaniPoints", `${pt.name}: coordinates must be inside Kenya`);
            return;
          }
        }
        parsedPoints.push({
          id: pt.id,
          name: pt.name.trim(),
          town: pt.town.trim(),
          county: pt.county.trim(),
          address: pt.address.trim(),
          landmark: pt.landmark.trim(),
          lat,
          lng,
          contact: pt.contact.trim(),
          fee,
          availabilityEstimate: pt.availabilityEstimate.trim(),
          active: pt.active,
          displayOrder: i,
        });
      }
    }

    const parsedHandling = handlingFee.trim() === "" ? 0 : Number(handlingFee);
    if (!Number.isFinite(parsedHandling) || parsedHandling < 0) {
      save.fail("handlingFee", "Handling fee cannot be negative");
      return;
    }

    const parsedPkgWeight = defaultPackagingWeightKg.trim() === "" ? null : Number(defaultPackagingWeightKg);
    if (parsedPkgWeight !== null && (!Number.isFinite(parsedPkgWeight) || parsedPkgWeight < 0)) {
      save.fail("defaultPackagingWeightKg", "Default packaging weight cannot be negative");
      return;
    }

    const parsedVatRate = vatRatePct.trim() === "" ? null : Number(vatRatePct);
    if (parsedVatRate !== null && (!Number.isFinite(parsedVatRate) || parsedVatRate < 0 || parsedVatRate > 100)) {
      save.fail("vatRatePct", "VAT rate must be between 0 and 100");
      return;
    }

    const parsedPresets: PackagingPreset[] = [];
    for (let i = 0; i < presets.length; i += 1) {
      const p = presets[i];
      const lengthCm = Number(p.lengthCm);
      const widthCm = Number(p.widthCm);
      const heightCm = Number(p.heightCm);
      const weightKg = p.weightKg.trim() === "" ? 0 : Number(p.weightKg);
      if (!p.name.trim()) {
        save.fail("packagingPresets", `Packaging preset #${i + 1}: name is required`);
        return;
      }
      if (!Number.isFinite(lengthCm) || lengthCm <= 0 || !Number.isFinite(widthCm) || widthCm <= 0 || !Number.isFinite(heightCm) || heightCm <= 0) {
        save.fail("packagingPresets", `${p.name}: dimensions must be greater than 0`);
        return;
      }
      if (!Number.isFinite(weightKg) || weightKg < 0) {
        save.fail("packagingPresets", `${p.name}: weight cannot be negative`);
        return;
      }
      parsedPresets.push({
        id: p.id,
        name: p.name.trim(),
        lengthCm,
        widthCm,
        heightCm,
        weightKg,
        isDefault: p.isDefault,
      });
    }

    setBusy(true);
    const result = await saveDeliveryCollectionAction({
      storeId,
      deliveryEnabled,
      pickupEnabled,
      pickupAddress: pickupAddress.trim(),
      freeDeliveryThreshold: parsedThreshold,
      vatInclusiveLabel,
      mtaaniEnabled: isKenya ? mtaaniEnabled : false,
      providers: parsedProviders,
      mtaaniPoints: parsedPoints,
      packagingPresets: parsedPresets,
      defaultPackagingWeightKg: parsedPkgWeight,
      handlingFee: parsedHandling,
      vatRatePct: parsedVatRate,
    });
    setBusy(false);
    save.report(result);
    if ("ok" in result) router.refresh();
  }

  return (
    <Accordion title={title}>
      <form className="space-y-6" onSubmit={(event) => void handleSubmit(event)}>
        {/* Delivery methods & threshold */}
        <section className="space-y-3">
          <h3 className="text-sm font-medium">Methods & pricing</h3>
          <p className="text-xs text-muted">
            Catalogue country: <span className="font-medium text-ink">{COUNTRY_BOUNDS[normalizedCountry].label}</span> ({money})
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={deliveryEnabled}
              onChange={(event) => {
                setDeliveryEnabled(event.target.checked);
                save.edit("deliveryEnabled");
              }}
            />
            Enable doorstep delivery
          </label>
          <label className="block text-sm">
            Free delivery threshold ({money})
            <span className="mt-0.5 block text-xs font-normal text-muted">
              Set to 0 for no free delivery threshold. Applies to doorstep delivery only (not Pickup Mtaani).
            </span>
            <input
              type="number"
              min="0"
              step="any"
              className={inputClass(save.invalid("freeDeliveryThreshold"))}
              value={freeThreshold}
              onChange={(event) => {
                setFreeThreshold(event.target.value);
                save.edit("freeDeliveryThreshold");
              }}
            />
          </label>
        </section>

        {/* Central catalogue providers */}
        <section className="space-y-3 border-t border-line pt-4">
          <div className="flex flex-wrap items-baseline justify-between gap-2">
            <h3 className="text-sm font-medium">Delivery providers ({COUNTRY_BOUNDS[normalizedCountry].label})</h3>
            <span className="text-xs text-muted">Unconfigured providers stay disabled</span>
          </div>
          <div className="space-y-3">
            {providers.map((provider, index) => (
              <div key={provider.id} className="rounded-xl border border-line bg-canvas/40 p-3 space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="flex items-center gap-2.5 text-sm font-medium">
                    <input
                      type="checkbox"
                      checked={provider.enabled}
                      onChange={(event) => updateProvider(index, { enabled: event.target.checked })}
                    />
                    <ProviderLogo name={provider.name} logoPath={provider.logoPath} className="h-7 w-14" />
                    <span>{provider.name}</span>
                  </label>
                  <div className="flex items-center gap-1">
                    <span className="mr-1 text-xs text-muted">Order {index + 1}</span>
                    <button
                      type="button"
                      aria-label={`Move ${provider.name} up`}
                      disabled={index === 0}
                      onClick={() => setProviders((curr) => moveItem(curr, index, -1))}
                      className="rounded-md border border-line bg-white p-1 disabled:opacity-40"
                    >
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button
                      type="button"
                      aria-label={`Move ${provider.name} down`}
                      disabled={index === providers.length - 1}
                      onClick={() => setProviders((curr) => moveItem(curr, index, 1))}
                      className="rounded-md border border-line bg-white p-1 disabled:opacity-40"
                    >
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                  </div>
                </div>
                <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
                  <label className="block text-xs">
                    Fee ({money})
                    <input
                      type="number"
                      min="0"
                      step="any"
                      className={inputClass(false, "bg-white text-sm")}
                      value={provider.fee}
                      onChange={(event) => updateProvider(index, { fee: event.target.value })}
                    />
                  </label>
                  <label className="block text-xs">
                    Min days
                    <input
                      type="number"
                      min="0"
                      max="365"
                      step="1"
                      className={inputClass(false, "bg-white text-sm")}
                      value={provider.minDays}
                      onChange={(event) => updateProvider(index, { minDays: event.target.value })}
                    />
                  </label>
                  <label className="block text-xs">
                    Max days
                    <input
                      type="number"
                      min="0"
                      max="365"
                      step="1"
                      className={inputClass(false, "bg-white text-sm")}
                      value={provider.maxDays}
                      onChange={(event) => updateProvider(index, { maxDays: event.target.value })}
                    />
                  </label>
                </div>
                <div className="flex flex-wrap items-center gap-3 text-xs">
                  <span className="text-muted">Zones (leave all unchecked for all zones):</span>
                  {DELIVERY_ZONES.map((zone) => (
                    <label key={zone} className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={provider.zones.includes(zone)}
                        onChange={() => toggleProviderZone(index, zone)}
                      />
                      {zoneLabel(zone)}
                    </label>
                  ))}
                </div>
                <label className="block text-xs">
                  Optional note for shoppers
                  <input
                    type="text"
                    className={inputClass(false, "bg-white text-sm")}
                    value={provider.instructions}
                    onChange={(event) => updateProvider(index, { instructions: event.target.value })}
                    placeholder="e.g. Dispatched on weekdays"
                  />
                </label>
              </div>
            ))}
          </div>
        </section>

        {/* Store pickup (separate from providers and Mtaani) */}
        <section className="space-y-3 border-t border-line pt-4">
          <h3 className="text-sm font-medium">Store pickup</h3>
          <p className="text-xs text-muted">
            Customers collect from your store location at no charge. Separate from Pickup Mtaani.
          </p>
          <label className="flex items-center gap-2 text-sm">
            <input
              type="checkbox"
              checked={pickupEnabled}
              onChange={(event) => {
                setPickupEnabled(event.target.checked);
                save.edit("pickupAddress");
              }}
            />
            Enable free store pickup
          </label>
          <label className="block text-sm">
            Store pickup address
            <textarea
              rows={2}
              className={inputClass(save.invalid("pickupAddress"))}
              value={pickupAddress}
              onChange={(event) => {
                setPickupAddress(event.target.value);
                save.edit("pickupAddress");
              }}
            />
          </label>
        </section>

        {/* Pickup Mtaani (KE only) */}
        {isKenya ? (
          <section className="space-y-3 border-t border-line pt-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h3 className="text-sm font-medium">Pickup Mtaani (Kenya only)</h3>
                <p className="text-xs text-muted">
                  Separate from store pickup and delivery providers. Shoppers only see Pickup Mtaani when enabled with at least one active point.
                </p>
              </div>
              <button
                type="button"
                onClick={addPoint}
                className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium"
              >
                <Plus className="h-3.5 w-3.5" /> Add point
              </button>
            </div>
            <label className="flex items-center gap-2 text-sm">
              <input
                type="checkbox"
                checked={mtaaniEnabled}
                onChange={(event) => {
                  setMtaaniEnabled(event.target.checked);
                  save.edit("mtaaniPoints");
                }}
              />
              Enable Pickup Mtaani for this shop
            </label>
            {points.length === 0 ? (
              <p className="text-xs text-muted">No Pickup Mtaani points configured yet.</p>
            ) : (
              <div className="space-y-3">
                {points.map((point, index) => (
                  <div key={point.id} className="rounded-xl border border-line bg-canvas/40 p-3 space-y-2.5">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <label className="flex items-center gap-2 text-xs font-medium">
                        <input
                          type="checkbox"
                          checked={point.active}
                          onChange={(event) => updatePoint(index, { active: event.target.checked })}
                        />
                        {point.active ? "Active" : "Inactive"}
                      </label>
                      <div className="flex items-center gap-1">
                        <button
                          type="button"
                          aria-label="Move point up"
                          disabled={index === 0}
                          onClick={() => setPoints((curr) => moveItem(curr, index, -1))}
                          className="rounded-md border border-line bg-white p-1 disabled:opacity-40"
                        >
                          <ArrowUp className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Move point down"
                          disabled={index === points.length - 1}
                          onClick={() => setPoints((curr) => moveItem(curr, index, 1))}
                          className="rounded-md border border-line bg-white p-1 disabled:opacity-40"
                        >
                          <ArrowDown className="h-3.5 w-3.5" />
                        </button>
                        <button
                          type="button"
                          aria-label="Remove point"
                          onClick={() => removePoint(index)}
                          className="rounded-md border border-sale/40 bg-white p-1 text-sale"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                    <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
                      <label className="block text-xs">
                        Point name *
                        <input
                          type="text"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.name}
                          onChange={(event) => updatePoint(index, { name: event.target.value })}
                        />
                      </label>
                      <label className="block text-xs">
                        Town *
                        <input
                          type="text"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.town}
                          onChange={(event) => updatePoint(index, { town: event.target.value })}
                        />
                      </label>
                      <label className="block text-xs">
                        County
                        <input
                          type="text"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.county}
                          onChange={(event) => updatePoint(index, { county: event.target.value })}
                        />
                      </label>
                      <label className="block text-xs">
                        Address *
                        <input
                          type="text"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.address}
                          onChange={(event) => updatePoint(index, { address: event.target.value })}
                        />
                      </label>
                      <label className="block text-xs">
                        Landmark
                        <input
                          type="text"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.landmark}
                          onChange={(event) => updatePoint(index, { landmark: event.target.value })}
                        />
                      </label>
                      <label className="block text-xs">
                        Contact (optional)
                        <input
                          type="text"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.contact}
                          onChange={(event) => updatePoint(index, { contact: event.target.value })}
                        />
                      </label>
                      <label className="block text-xs">
                        Fee (KES) *
                        <input
                          type="number"
                          min="0"
                          step="any"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.fee}
                          onChange={(event) => updatePoint(index, { fee: event.target.value })}
                        />
                      </label>
                      <label className="block text-xs">
                        Availability estimate
                        <input
                          type="text"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.availabilityEstimate}
                          onChange={(event) => updatePoint(index, { availabilityEstimate: event.target.value })}
                          placeholder="e.g. Ready in 1–2 business days"
                        />
                      </label>
                      <label className="block text-xs">
                        Latitude (optional)
                        <input
                          type="number"
                          step="any"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.lat}
                          onChange={(event) => updatePoint(index, { lat: event.target.value })}
                        />
                      </label>
                      <label className="block text-xs">
                        Longitude (optional)
                        <input
                          type="number"
                          step="any"
                          className={inputClass(false, "bg-white text-sm")}
                          value={point.lng}
                          onChange={(event) => updatePoint(index, { lng: event.target.value })}
                        />
                      </label>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </section>
        ) : (
          <section className="space-y-1 border-t border-line pt-4">
            <h3 className="text-sm font-medium">Pickup Mtaani</h3>
            <p className="text-xs text-muted">Pickup Mtaani is only available for Kenya shops.</p>
          </section>
        )}

        {/* Packaging, handling fee & VAT rate */}
        <section className="space-y-3 border-t border-line pt-4">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-medium">Packaging, handling &amp; VAT rate</h3>
              <p className="text-xs text-muted">
                Used by zone rate cards for parcel weight, volumetric checks, VAT calculation, and handling fees.
              </p>
            </div>
            <button
              type="button"
              onClick={addPreset}
              className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-3 py-1.5 text-xs font-medium"
            >
              <Plus className="h-3.5 w-3.5" /> Add box preset
            </button>
          </div>

          <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
            <label className="block text-xs">
              Default packaging weight (kg)
              <input
                type="number"
                min="0"
                step="any"
                className={inputClass(save.invalid("defaultPackagingWeightKg"), "bg-white text-sm")}
                value={defaultPackagingWeightKg}
                placeholder="Blank = unknown"
                onChange={(event) => {
                  setDefaultPackagingWeightKg(event.target.value);
                  save.edit("defaultPackagingWeightKg");
                }}
              />
            </label>
            <label className="block text-xs">
              Handling fee ({money})
              <input
                type="number"
                min="0"
                step="any"
                className={inputClass(save.invalid("handlingFee"), "bg-white text-sm")}
                value={handlingFee}
                onChange={(event) => {
                  setHandlingFee(event.target.value);
                  save.edit("handlingFee");
                }}
              />
            </label>
            <label className="block text-xs">
              VAT rate (%)
              <input
                type="number"
                min="0"
                max="100"
                step="any"
                className={inputClass(save.invalid("vatRatePct"), "bg-white text-sm")}
                value={vatRatePct}
                placeholder="e.g. 16"
                onChange={(event) => {
                  setVatRatePct(event.target.value);
                  save.edit("vatRatePct");
                }}
              />
            </label>
          </div>

          {presets.length === 0 ? (
            <p className="text-xs text-muted">No packaging presets yet. Volumetric weight is only calculated when a preset and card divisor are present.</p>
          ) : (
            <div className="space-y-2">
              {presets.map((preset, index) => (
                <div key={preset.id} className="rounded-xl border border-line bg-canvas/40 p-2.5 space-y-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <label className="flex items-center gap-1.5 text-xs">
                      <input
                        type="checkbox"
                        checked={preset.isDefault}
                        onChange={(event) => updatePreset(index, { isDefault: event.target.checked })}
                      />
                      Default preset
                    </label>
                    <button
                      type="button"
                      aria-label="Remove preset"
                      onClick={() => removePreset(index)}
                      className="rounded-md border border-sale/40 bg-white p-1 text-sale"
                    >
                      <Trash2 className="h-3.5 w-3.5" />
                    </button>
                  </div>
                  <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
                    <label className="col-span-2 block text-xs sm:col-span-1">
                      Name *
                      <input
                        type="text"
                        className={inputClass(false, "bg-white text-sm")}
                        value={preset.name}
                        placeholder="Small box"
                        onChange={(event) => updatePreset(index, { name: event.target.value })}
                      />
                    </label>
                    <label className="block text-xs">
                      L (cm) *
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className={inputClass(false, "bg-white text-sm")}
                        value={preset.lengthCm}
                        onChange={(event) => updatePreset(index, { lengthCm: event.target.value })}
                      />
                    </label>
                    <label className="block text-xs">
                      W (cm) *
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className={inputClass(false, "bg-white text-sm")}
                        value={preset.widthCm}
                        onChange={(event) => updatePreset(index, { widthCm: event.target.value })}
                      />
                    </label>
                    <label className="block text-xs">
                      H (cm) *
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className={inputClass(false, "bg-white text-sm")}
                        value={preset.heightCm}
                        onChange={(event) => updatePreset(index, { heightCm: event.target.value })}
                      />
                    </label>
                    <label className="block text-xs">
                      Weight (kg)
                      <input
                        type="number"
                        min="0"
                        step="any"
                        className={inputClass(false, "bg-white text-sm")}
                        value={preset.weightKg}
                        onChange={(event) => updatePreset(index, { weightKg: event.target.value })}
                      />
                    </label>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>

        {/* VAT inclusive label */}
        <section className="space-y-2 border-t border-line pt-4">
          <h3 className="text-sm font-medium">VAT label</h3>
          <label className="flex items-start gap-2 text-sm">
            <input
              type="checkbox"
              className="mt-1"
              checked={vatInclusiveLabel}
              onChange={(event) => {
                setVatInclusiveLabel(event.target.checked);
                save.edit("vatInclusiveLabel");
              }}
            />
            <span>
              VAT inclusive label
              <span className="block text-xs font-normal text-muted">
                Enable only for VAT-registered shops. Displays &ldquo;VAT inclusive&rdquo; beside totals in the bag, checkout, and order confirmation without changing amounts.
              </span>
            </span>
          </label>
        </section>

        <div className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
          <button
            type="submit"
            disabled={busy}
            className="rounded-full bg-ink px-5 py-2 text-sm text-canvas disabled:opacity-50"
          >
            {busy ? "Saving…" : "Save delivery & collection"}
          </button>
          <SaveNote note={save.note} />
        </div>
      </form>
      <div className="mt-6 border-t border-line pt-4">
        <RateCardsPanel storeId={storeId} country={normalizedCountry} currency={money} />
      </div>
    </Accordion>
  );
}
