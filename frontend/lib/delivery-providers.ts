import {
  addDeliveryBusinessDays,
  combineDeliveryEstimates,
  estimateDelivery,
  formatEstimateDateRange,
  formatEstimateDays,
  readDeliveryEstimateConfig,
  resolveDeliveryZone,
  type DeliveryEstimateConfig,
  type DeliveryZone,
} from "./delivery-estimate";
import { pickupChoices } from "./commerce/fulfilment";

export type ShopCountry = "KE" | "GB";

export type ProviderCatalogueEntry = {
  id: string;
  name: string;
  country: ShopCountry;
  logoPath: string;
};

export const DELIVERY_ZONES: readonly DeliveryZone[] = ["local", "major", "remote"] as const;

export const PROVIDER_CATALOGUE: Record<ShopCountry, readonly ProviderCatalogueEntry[]> = {
  KE: [
    { id: "fargo", name: "Fargo", country: "KE", logoPath: "/delivery-logos/wellsfargo_logo.jpg" },
    { id: "g4s", name: "G4S", country: "KE", logoPath: "/delivery-logos/g4s_logo.jpg" },
    { id: "posta-kenya", name: "Posta Kenya", country: "KE", logoPath: "/delivery-logos/posta_kenya.jpg" },
    { id: "dhl-express", name: "DHL Express", country: "KE", logoPath: "/delivery-logos/dhl_logo.jpg" },
    { id: "siginon", name: "Siginon", country: "KE", logoPath: "/delivery-logos/siginon.png" },
    { id: "easy-coach", name: "Easy Coach", country: "KE", logoPath: "/delivery-logos/easy-coach.png" },
    { id: "modern-coast", name: "Modern Coast", country: "KE", logoPath: "/delivery-logos/modern-coast.png" },
  ],
  GB: [
    { id: "royal-mail", name: "Royal Mail", country: "GB", logoPath: "/delivery-logos/royal_mail.jpg" },
    { id: "evri", name: "Evri", country: "GB", logoPath: "/delivery-logos/evri_logo.jpg" },
    { id: "dpd", name: "DPD", country: "GB", logoPath: "/delivery-logos/dpd_logo.jpg" },
    { id: "inpost", name: "InPost", country: "GB", logoPath: "/delivery-logos/inpost.jpg" },
    { id: "parcelforce", name: "Parcelforce", country: "GB", logoPath: "/delivery-logos/parcelforce.jpg" },
    { id: "ups", name: "UPS", country: "GB", logoPath: "/delivery-logos/ups.svg" },
  ],
};

export type CountryBounds = {
  iso2: ShopCountry;
  photonCountryCode: string;
  label: string;
  minLat: number;
  maxLat: number;
  minLng: number;
  maxLng: number;
  defaultCenter: [number, number];
  defaultZoom: number;
};

export const COUNTRY_BOUNDS: Record<ShopCountry, CountryBounds> = {
  KE: {
    iso2: "KE",
    photonCountryCode: "ke",
    label: "Kenya",
    minLat: -4.9,
    maxLat: 5.5,
    minLng: 33.8,
    maxLng: 42.1,
    defaultCenter: [0.0236, 37.9062],
    defaultZoom: 6,
  },
  GB: {
    iso2: "GB",
    photonCountryCode: "gb",
    label: "United Kingdom",
    minLat: 49.8,
    maxLat: 60.9,
    minLng: -8.7,
    maxLng: 2.0,
    defaultCenter: [54.0, -2.5],
    defaultZoom: 6,
  },
};

export type ShopDeliveryProviderConfig = {
  id: string;
  name: string;
  logoPath: string;
  enabled: boolean;
  feeCents: number;
  minDays: number;
  maxDays: number;
  zones: DeliveryZone[];
  displayOrder: number;
  instructions: string;
};

export type MtaaniPoint = {
  id: string;
  name: string;
  town: string;
  county: string;
  address: string;
  landmark: string;
  lat: number | null;
  lng: number | null;
  contact: string;
  feeCents: number;
  availabilityEstimate: string;
  active: boolean;
  displayOrder: number;
};

export function normalizeShopCountry(country: string | null | undefined): ShopCountry | null {
  const code = (country ?? "").trim().toUpperCase();
  if (code === "KE") return "KE";
  if (code === "GB" || code === "UK") return "GB";
  return null;
}

export function providerCatalogueForCountry(country: string | null | undefined): readonly ProviderCatalogueEntry[] {
  const normalized = normalizeShopCountry(country);
  if (!normalized) return [];
  return PROVIDER_CATALOGUE[normalized];
}

/** Legacy CSV/SQL provider names used in imported rate and zone cards. */
const PROVIDER_ALIASES: Record<string, string> = {
  "wells fargo": "fargo",
  "wells fargo courier": "fargo",
  "fargo courier": "fargo",
  "easy coach": "easy-coach",
  "modern coast": "modern-coast",
};

export function canonicalProviderId(raw: string): string {
  const key = raw.trim().toLowerCase();
  return PROVIDER_ALIASES[key] ?? key;
}

export function catalogueProviderById(country: string | null | undefined, id: string): ProviderCatalogueEntry | null {
  const key = canonicalProviderId(id);
  return providerCatalogueForCountry(country).find((entry) => entry.id === key) ?? null;
}

export function coordinatesAreValid(lat: number, lng: number): boolean {
  return Number.isFinite(lat) && Number.isFinite(lng) && lat >= -90 && lat <= 90 && lng >= -180 && lng <= 180;
}

export function coordinatesInCountry(lat: number, lng: number, country: string | null | undefined): boolean {
  const normalized = normalizeShopCountry(country);
  if (!normalized || !coordinatesAreValid(lat, lng)) return false;
  const bounds = COUNTRY_BOUNDS[normalized];
  return lat >= bounds.minLat && lat <= bounds.maxLat && lng >= bounds.minLng && lng <= bounds.maxLng;
}

function asZones(raw: unknown): DeliveryZone[] {
  if (!Array.isArray(raw)) return [];
  const valid = new Set<string>(DELIVERY_ZONES);
  const seen = new Set<DeliveryZone>();
  const out: DeliveryZone[] = [];
  for (const item of raw) {
    if (typeof item !== "string") continue;
    const z = item.trim().toLowerCase();
    if (!valid.has(z) || seen.has(z as DeliveryZone)) continue;
    seen.add(z as DeliveryZone);
    out.push(z as DeliveryZone);
  }
  return out;
}

function safeText(raw: unknown, max: number): string {
  return typeof raw === "string" ? raw.trim().slice(0, max) : "";
}

function isCatalogueConfiguredObject(record: Record<string, unknown>): boolean {
  return (
    typeof record.enabled === "boolean" ||
    typeof record.feeCents === "number" ||
    typeof record.minDays === "number" ||
    typeof record.maxDays === "number"
  );
}

/**
 * Returns ONLY explicitly configured catalogue providers for the shop's country.
 * Unconfigured providers are treated as disabled — never invents rates or coverage.
 */
export function readShopProviders(raw: unknown, country: string | null | undefined): ShopDeliveryProviderConfig[] {
  if (!Array.isArray(raw)) return [];
  const catalogue = providerCatalogueForCountry(country);
  if (catalogue.length === 0) return [];
  const byId = new Map(catalogue.map((entry) => [entry.id, entry]));
  const seen = new Set<string>();
  const out: ShopDeliveryProviderConfig[] = [];
  for (let i = 0; i < raw.length; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const id = safeText(record.id, 80).toLowerCase();
    const spec = byId.get(id);
    if (!spec || seen.has(spec.id)) continue;
    if (!isCatalogueConfiguredObject(record)) continue;
    const feeCents = Number(record.feeCents);
    const minDays = Number(record.minDays);
    const maxDays = Number(record.maxDays);
    if (!Number.isFinite(feeCents) || feeCents < 0) continue;
    if (!Number.isInteger(minDays) || !Number.isInteger(maxDays) || minDays < 0 || maxDays < minDays || maxDays > 365) continue;
    const rawOrder = Number(record.displayOrder);
    const displayOrder = Number.isInteger(rawOrder) && rawOrder >= 0 ? rawOrder : i;
    seen.add(spec.id);
    out.push({
      id: spec.id,
      name: spec.name,
      logoPath: spec.logoPath,
      enabled: Boolean(record.enabled),
      feeCents: Math.round(feeCents),
      minDays,
      maxDays,
      zones: asZones(record.zones),
      displayOrder,
      instructions: safeText(record.instructions, 300),
    });
  }
  return out.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
}

/** True if the raw provider list contains any catalogue-structured entries for this shop country. */
export function hasCatalogueProviderConfig(raw: unknown, country: string | null | undefined): boolean {
  return readShopProviders(raw, country).length > 0;
}

export function isProviderEligibleForZone(provider: ShopDeliveryProviderConfig, zone: DeliveryZone | null): boolean {
  if (!provider.enabled) return false;
  if (provider.zones.length === 0) return true;
  if (!zone) return true;
  return provider.zones.includes(zone);
}

export function enabledShopProviders(
  raw: unknown,
  country: string | null | undefined,
  zone?: DeliveryZone | null,
): ShopDeliveryProviderConfig[] {
  return readShopProviders(raw, country).filter((provider) => {
    if (!provider.enabled) return false;
    if (zone === undefined || zone === null) return true;
    return isProviderEligibleForZone(provider, zone);
  });
}

export function readMtaaniPoints(raw: unknown): MtaaniPoint[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: MtaaniPoint[] = [];
  for (let i = 0; i < raw.length && out.length < 200; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const record = item as Record<string, unknown>;
    const id = safeText(record.id, 80);
    const name = safeText(record.name, 120);
    const town = safeText(record.town, 100);
    const county = safeText(record.county, 100);
    const address = safeText(record.address, 240);
    if (!id || !name || !town || !address || seen.has(id)) continue;
    const feeCents = Number(record.feeCents);
    if (!Number.isFinite(feeCents) || feeCents < 0) continue;
    let lat: number | null = null;
    let lng: number | null = null;
    if (record.lat !== null && record.lat !== undefined && record.lat !== "" && record.lng !== null && record.lng !== undefined && record.lng !== "") {
      const parsedLat = Number(record.lat);
      const parsedLng = Number(record.lng);
      if (coordinatesInCountry(parsedLat, parsedLng, "KE")) {
        lat = parsedLat;
        lng = parsedLng;
      }
    }
    const rawOrder = Number(record.displayOrder);
    const displayOrder = Number.isInteger(rawOrder) && rawOrder >= 0 ? rawOrder : i;
    seen.add(id);
    out.push({
      id,
      name,
      town,
      county,
      address,
      landmark: safeText(record.landmark, 200),
      lat,
      lng,
      contact: safeText(record.contact, 80),
      feeCents: Math.round(feeCents),
      availabilityEstimate: safeText(record.availabilityEstimate, 120),
      active: record.active !== false,
      displayOrder,
    });
  }
  return out.sort((a, b) => a.displayOrder - b.displayOrder || a.name.localeCompare(b.name));
}

export function activeMtaaniPoints(raw: unknown, country: string | null | undefined, mtaaniEnabled: boolean): MtaaniPoint[] {
  if (normalizeShopCountry(country) !== "KE" || !mtaaniEnabled) return [];
  return readMtaaniPoints(raw).filter((point) => point.active);
}

export function mtaaniDirectionsHref(point: Pick<MtaaniPoint, "lat" | "lng" | "address" | "town" | "name">): string {
  if (point.lat !== null && point.lng !== null && coordinatesAreValid(point.lat, point.lng)) {
    return `https://www.openstreetmap.org/?mlat=${encodeURIComponent(String(point.lat))}&mlon=${encodeURIComponent(String(point.lng))}#map=16/${encodeURIComponent(String(point.lat))}/${encodeURIComponent(String(point.lng))}`;
  }
  const query = [point.name, point.address, point.town].map((part) => part.trim()).filter(Boolean).join(", ");
  if (!query) return "";
  return `https://www.openstreetmap.org/search?query=${encodeURIComponent(query)}`;
}

export function providerEstimate(
  provider: Pick<ShopDeliveryProviderConfig, "minDays" | "maxDays">,
  estimateConfig: DeliveryEstimateConfig | null | undefined,
  destination?: string | null,
  now: Date = new Date(),
  fallbackTimezone?: string,
): {
  label: string;
  zone: DeliveryZone | null;
  minDays: number;
  maxDays: number;
  minDate: string | null;
  maxDate: string | null;
} {
  const daysLabel = formatEstimateDays(provider.minDays, provider.maxDays);
  const config = readDeliveryEstimateConfig(estimateConfig, fallbackTimezone);
  if (!config) {
    return {
      label: daysLabel,
      zone: null,
      minDays: provider.minDays,
      maxDays: provider.maxDays,
      minDate: null,
      maxDate: null,
    };
  }
  const trimmed = (destination ?? "").trim();
  const base = estimateDelivery(config, trimmed, now, fallbackTimezone);
  if (!base.configured) {
    return {
      label: daysLabel,
      zone: null,
      minDays: provider.minDays,
      maxDays: provider.maxDays,
      minDate: null,
      maxDate: null,
    };
  }
  const holidays = new Set(config.holidays);
  const minDate = addDeliveryBusinessDays(base.dispatchDate, provider.minDays, holidays);
  const maxDate = addDeliveryBusinessDays(base.dispatchDate, provider.maxDays, holidays);
  const dateRange = formatEstimateDateRange(minDate, maxDate);
  return {
    label: dateRange ? `${daysLabel} (${dateRange})` : daysLabel,
    zone: base.zone,
    minDays: provider.minDays,
    maxDays: provider.maxDays,
    minDate,
    maxDate,
  };
}

export function lowestEnabledFeeCents(input: {
  country: string | null | undefined;
  deliveryEnabled: boolean;
  deliveryProviders: unknown;
  deliveryFeeCents: number;
}): number | null {
  if (!input.deliveryEnabled) return null;
  const catalogueConfigured = hasCatalogueProviderConfig(input.deliveryProviders, input.country);
  if (catalogueConfigured) {
    const enabled = enabledShopProviders(input.deliveryProviders, input.country);
    if (enabled.length === 0) return null;
    return Math.min(...enabled.map((provider) => provider.feeCents));
  }
  if (input.deliveryFeeCents > 0) return input.deliveryFeeCents;
  return input.deliveryFeeCents === 0 ? 0 : null;
}

export function hasDoorstepDeliveryOption(input: {
  country: string | null | undefined;
  deliveryEnabled: boolean;
  deliveryProviders: unknown;
}): boolean {
  if (!input.deliveryEnabled) return false;
  if (hasCatalogueProviderConfig(input.deliveryProviders, input.country)) {
    return enabledShopProviders(input.deliveryProviders, input.country).length > 0;
  }
  // Legacy shop with deliveryEnabled and no catalogue provider config yet.
  return true;
}

export type ResolvedFulfillment = {
  method: "delivery" | "pickup" | "mtaani" | "details";
  deliveryFeeCents: number;
  deliveryProviderId: string | null;
  deliveryProviderName: string | null;
  pickupLocationId: string | null;
  pickupPointId: string | null;
  pickupPointName: string | null;
  pickupPointAddress: string | null;
  pickupAddress: string | null;
  area: string | null;
  street: string | null;
  building: string | null;
  instructions: string | null;
  lat: number | null;
  lng: number | null;
  destination: string | null;
  zone: DeliveryZone | null;
  estimateLabel: string | null;
  estimateMinDate: string | null;
  estimateMaxDate: string | null;
  estimateMinDays: number | null;
  estimateMaxDays: number | null;
};

export type FulfillmentStoreContext = {
  country: string;
  timezone: string;
  location: string;
  pickupAddress: string;
  deliveryEnabled: boolean;
  pickupEnabled: boolean;
  mtaaniEnabled: boolean;
  deliveryFeeCents: number;
  freeDeliveryThresholdCents: number;
  deliveryProviders: unknown;
  pickupLocations: unknown;
  mtaaniPoints: unknown;
  deliveryEstimateConfig: unknown;
  vatInclusiveLabel?: boolean;
};

export type FulfillmentRequest = {
  fulfillment: "delivery" | "pickup" | "details" | "mtaani";
  deliveryProvider?: string;
  pickupLocationId?: string;
  pickupPointId?: string;
  area?: string;
  street?: string;
  building?: string;
  instructions?: string;
  lat?: number | null;
  lng?: number | null;
};

export type FulfillmentResolutionResult =
  | { ok: true; value: ResolvedFulfillment }
  | { ok: false; message: string; status?: number };

export function resolveOrderFulfillment(input: {
  store: FulfillmentStoreContext;
  ownerEstimateConfigs?: Array<{ config: unknown; timezone: string }>;
  subtotalCents: number;
  request: FulfillmentRequest;
  legacyPickupText: string;
  now?: Date;
}): FulfillmentResolutionResult {
  const { store, subtotalCents, request, legacyPickupText, now = new Date() } = input;
  const country = normalizeShopCountry(store.country);
  if (!country) return { ok: false, message: "Store country is not configured", status: 400 };

  const area = (request.area ?? "").trim();
  const street = (request.street ?? "").trim();
  const building = (request.building ?? "").trim() || null;
  const instructions = (request.instructions ?? "").trim() || null;

  // Store location pickup (free; keeps existing behaviour)
  if (request.fulfillment === "pickup") {
    if (!store.pickupEnabled) {
      return { ok: false, message: "Store pickup is not available for this shop", status: 400 };
    }
    const locations = pickupChoices(store);
    const chosenId = (request.pickupLocationId ?? "").trim();
    if (chosenId) {
      const match = locations.find((location) => location.id === chosenId);
      if (!match) {
        return { ok: false, message: "Selected pickup location is not valid for this shop", status: 400 };
      }
      return {
        ok: true,
        value: {
          method: "pickup",
          deliveryFeeCents: 0,
          deliveryProviderId: null,
          deliveryProviderName: null,
          pickupLocationId: match.id,
          pickupPointId: null,
          pickupPointName: match.name,
          pickupPointAddress: match.address,
          pickupAddress: match.isDefault ? legacyPickupText || match.address : match.address,
          area: null,
          street: null,
          building: null,
          instructions: null,
          lat: null,
          lng: null,
          destination: null,
          zone: null,
          estimateLabel: null,
          estimateMinDate: null,
          estimateMaxDate: null,
          estimateMinDays: null,
          estimateMaxDays: null,
        },
      };
    }
    if (locations.length > 0) {
      return { ok: false, message: "Choose a pickup location", status: 400 };
    }
    return {
      ok: true,
      value: {
        method: "pickup",
        deliveryFeeCents: 0,
        deliveryProviderId: null,
        deliveryProviderName: null,
        pickupLocationId: null,
        pickupPointId: null,
        pickupPointName: null,
        pickupPointAddress: legacyPickupText || store.pickupAddress || null,
        pickupAddress: legacyPickupText || store.pickupAddress || null,
        area: null,
        street: null,
        building: null,
        instructions: null,
        lat: null,
        lng: null,
        destination: null,
        zone: null,
        estimateLabel: null,
        estimateMinDate: null,
        estimateMaxDate: null,
        estimateMinDays: null,
        estimateMaxDays: null,
      },
    };
  }

  // Pickup Mtaani (KE only; uses point fee, threshold does NOT waive fee)
  if (request.fulfillment === "mtaani") {
    if (country !== "KE") {
      return { ok: false, message: "Pickup Mtaani is only available for Kenya shops", status: 400 };
    }
    if (!store.mtaaniEnabled) {
      return { ok: false, message: "Pickup Mtaani is not enabled for this shop", status: 400 };
    }
    const activePoints = activeMtaaniPoints(store.mtaaniPoints, country, store.mtaaniEnabled);
    if (activePoints.length === 0) {
      return { ok: false, message: "No active Pickup Mtaani points are available for this shop", status: 400 };
    }
    const pointId = (request.pickupPointId ?? request.pickupLocationId ?? "").trim();
    if (!pointId) {
      return { ok: false, message: "Choose a Pickup Mtaani point", status: 400 };
    }
    const point = activePoints.find((entry) => entry.id === pointId);
    if (!point) {
      return { ok: false, message: "Selected Pickup Mtaani point is unavailable or belongs to another shop", status: 400 };
    }
    const fullAddress = [point.address, point.landmark, point.town, point.county].filter(Boolean).join(", ");
    return {
      ok: true,
      value: {
        method: "mtaani",
        deliveryFeeCents: point.feeCents,
        deliveryProviderId: null,
        deliveryProviderName: null,
        pickupLocationId: null,
        pickupPointId: point.id,
        pickupPointName: point.name,
        pickupPointAddress: fullAddress,
        pickupAddress: `${point.name} — ${fullAddress}`,
        area: point.town,
        street: point.address,
        building: null,
        instructions: point.landmark || null,
        lat: point.lat,
        lng: point.lng,
        destination: point.town,
        zone: null,
        estimateLabel: point.availabilityEstimate || null,
        estimateMinDate: null,
        estimateMaxDate: null,
        estimateMinDays: null,
        estimateMaxDays: null,
      },
    };
  }

  // Validate coordinates if supplied on delivery/details
  let lat: number | null = null;
  let lng: number | null = null;
  const hasLat = request.lat !== undefined && request.lat !== null;
  const hasLng = request.lng !== undefined && request.lng !== null;
  if (hasLat !== hasLng) {
    return { ok: false, message: "Provide both latitude and longitude for the pinned location", status: 400 };
  }
  if (hasLat && hasLng) {
    const parsedLat = Number(request.lat);
    const parsedLng = Number(request.lng);
    if (!coordinatesAreValid(parsedLat, parsedLng)) {
      return { ok: false, message: "Enter valid destination coordinates", status: 400 };
    }
    if (!coordinatesInCountry(parsedLat, parsedLng, country)) {
      return { ok: false, message: `Selected location must be within ${COUNTRY_BOUNDS[country].label}`, status: 400 };
    }
    lat = parsedLat;
    lng = parsedLng;
  }

  if (!area) {
    return { ok: false, message: "Area or estate is required", status: 400 };
  }
  if (!street) {
    return { ok: false, message: "Street or building is required", status: 400 };
  }

  const estimateConfig = readDeliveryEstimateConfig(store.deliveryEstimateConfig, store.timezone);
  const resolvedZone = estimateConfig ? resolveDeliveryZone(area, estimateConfig) : null;

  if (request.fulfillment === "delivery") {
    if (!store.deliveryEnabled) {
      return { ok: false, message: "Delivery is not enabled for this shop", status: 400 };
    }
    const usesCatalogue = hasCatalogueProviderConfig(store.deliveryProviders, country);
    const rawProviderId = (request.deliveryProvider ?? "").trim().toLowerCase();

    if (usesCatalogue) {
      const enabled = enabledShopProviders(store.deliveryProviders, country);
      if (enabled.length === 0) {
        return { ok: false, message: "No delivery providers are enabled for this shop", status: 400 };
      }
      if (!rawProviderId) {
        return { ok: false, message: "Choose a delivery provider", status: 400 };
      }
      const provider = enabled.find((entry) => entry.id === rawProviderId);
      if (!provider) {
        return { ok: false, message: "Selected delivery provider is not available for this shop", status: 400 };
      }
      if (!isProviderEligibleForZone(provider, resolvedZone)) {
        return { ok: false, message: `${provider.name} does not deliver to this area`, status: 400 };
      }
      const qualifiesFree =
        subtotalCents > 0 && store.freeDeliveryThresholdCents > 0 && subtotalCents >= store.freeDeliveryThresholdCents;
      const feeCents = qualifiesFree ? 0 : provider.feeCents;
      const est = providerEstimate(provider, estimateConfig, area, now, store.timezone);
      return {
        ok: true,
        value: {
          method: "delivery",
          deliveryFeeCents: feeCents,
          deliveryProviderId: provider.id,
          deliveryProviderName: provider.name,
          pickupLocationId: null,
          pickupPointId: null,
          pickupPointName: null,
          pickupPointAddress: null,
          pickupAddress: store.pickupAddress || null,
          area,
          street,
          building,
          instructions,
          lat,
          lng,
          destination: area,
          zone: est.zone,
          estimateLabel: est.label,
          estimateMinDate: est.minDate,
          estimateMaxDate: est.maxDate,
          estimateMinDays: est.minDays,
          estimateMaxDays: est.maxDays,
        },
      };
    }

    // Reject foreign/unknown catalogue IDs even when shop has legacy/no providers configured
    if (rawProviderId) {
      const legacy = Array.isArray(store.deliveryProviders)
        ? store.deliveryProviders.find(
            (entry) =>
              entry &&
              typeof entry === "object" &&
              typeof (entry as { id?: unknown }).id === "string" &&
              (entry as { id: string }).id.trim().toLowerCase() === rawProviderId,
          )
        : null;
      if (!legacy) {
        return { ok: false, message: "Selected delivery provider is not available for this shop", status: 400 };
      }
    }
  }

  // Legacy delivery / details fallback
  const owners =
    input.ownerEstimateConfigs && input.ownerEstimateConfigs.length > 0
      ? input.ownerEstimateConfigs
      : [{ config: store.deliveryEstimateConfig, timezone: store.timezone }];
  const combined = combineDeliveryEstimates(
    owners.map((owner) =>
      estimateDelivery(readDeliveryEstimateConfig(owner.config, owner.timezone), area, now, owner.timezone),
    ),
  );
  const qualifiesFree =
    request.fulfillment === "delivery" &&
    subtotalCents > 0 &&
    store.freeDeliveryThresholdCents > 0 &&
    subtotalCents >= store.freeDeliveryThresholdCents;
  const legacyFee =
    request.fulfillment === "delivery" && subtotalCents > 0
      ? qualifiesFree
        ? 0
        : store.deliveryFeeCents
      : 0;
  const estLabel = combined.configured
    ? (() => {
        const days = formatEstimateDays(combined.minDays, combined.maxDays);
        const dates = formatEstimateDateRange(combined.minDate, combined.maxDate);
        return dates ? `${days} (${dates})` : days;
      })()
    : null;

  return {
    ok: true,
    value: {
      method: request.fulfillment === "details" ? "details" : "delivery",
      deliveryFeeCents: legacyFee,
      deliveryProviderId: (request.deliveryProvider ?? "").trim() || null,
      deliveryProviderName: null,
      pickupLocationId: null,
      pickupPointId: null,
      pickupPointName: null,
      pickupPointAddress: null,
      pickupAddress: store.pickupAddress || null,
      area,
      street,
      building,
      instructions,
      lat,
      lng,
      destination: area,
      zone: combined.configured ? combined.zone : null,
      estimateLabel: estLabel,
      estimateMinDate: combined.configured ? combined.minDate : null,
      estimateMaxDate: combined.configured ? combined.maxDate : null,
      estimateMinDays: combined.configured ? combined.minDays : null,
      estimateMaxDays: combined.configured ? combined.maxDays : null,
    },
  };
}
