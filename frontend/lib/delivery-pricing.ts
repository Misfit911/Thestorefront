import {
  addDeliveryBusinessDays,
  estimateDelivery,
  formatEstimateDateRange,
  formatEstimateDays,
  normalizePlace,
  readDeliveryEstimateConfig,
  type DeliveryEstimateConfig,
} from "./delivery-estimate";
import {
  canonicalProviderId,
  catalogueProviderById,
  isProviderEligibleForZone,
  type ShopDeliveryProviderConfig,
} from "./delivery-providers";
import {
  haversineKm,
  kenyaPlaceAliases,
  lookupKenyaPlace,
  normalizeGeographyName,
  resolveKenyaDestinationPoint,
  type GeoPoint,
} from "./delivery-geography";

export type PackagingPreset = {
  id: string;
  name: string;
  lengthCm: number;
  widthCm: number;
  heightCm: number;
  weightKg: number;
  isDefault: boolean;
};

export type ShippingDimensions = {
  lengthCm: number;
  widthCm: number;
  heightCm: number;
};

export type ItemShippingFields = {
  weightKg: number | null;
  lengthCm: number | null;
  widthCm: number | null;
  heightCm: number | null;
  shippingCategory: string | null;
};

export type PricedBasketItem = {
  productId: string;
  quantity: number;
  product: Partial<ItemShippingFields>;
  variant?: Partial<ItemShippingFields> | null;
};

export type ZoneRule = {
  provider: string;
  country: string;
  county: string;
  townOrPostcodePrefix: string;
  destinationZone: string;
  isRemote: boolean;
  latitude?: number | null;
  longitude?: number | null;
};

export type RateBandRow = {
  id?: string;
  provider: string;
  service: string;
  originZone: string | null;
  destinationZone: string;
  minWeightKg: number | null;
  maxWeightKg: number;
  basePriceCents: number;
  extraPerKgCents: number | null;
  fuelSurchargePct: number | null;
  remoteSurchargeCents: number | null;
  vatIncluded: boolean;
  currency: string;
  maxLengthCm: number | null;
  maxLengthGirthCm: number | null;
  volumetricDivisor: number | null;
  minDays: number | null;
  maxDays: number | null;
  effectiveFrom: string | null;
  sourceUrl: string | null;
};

export type ActiveRateCard = {
  id: string;
  providerId: string;
  version: number;
  currency: string;
  rows: RateBandRow[];
};

export type ActiveZoneCard = {
  id: string;
  providerId: string;
  version: number;
  zones: ZoneRule[];
};

export type DestinationInput = {
  country: string;
  county?: string | null;
  town?: string | null;
  area?: string | null;
  postcode?: string | null;
  lat?: number | null;
  lng?: number | null;
};

export type DeliveryPriceBreakdown = {
  baseCents: number;
  extraWeightKg: number;
  extraWeightCents: number;
  fuelSurchargePct: number;
  fuelCents: number;
  remoteCents: number;
  vatRatePct: number;
  vatIncludedInCard: boolean;
  vatCents: number;
  handlingCents: number;
  totalBeforeHandlingCents: number;
  totalCents: number;
};

export type QuotedDeliveryOption = {
  optionKey: string;
  providerId: string;
  providerName: string;
  logoPath: string;
  service: string;
  zone: string | null;
  isRemote: boolean;
  rateCardId: string | null;
  rateCardVersion: number | null;
  zoneCardId: string | null;
  actualWeightKg: number | null;
  volumetricWeightKg: number | null;
  chargeableWeightKg: number | null;
  dimensions: ShippingDimensions | null;
  packagingPreset: string | null;
  rawFeeCents: number;
  feeCents: number;
  freeThresholdApplied: boolean;
  isEstimated: boolean;
  estimateReason: string | null;
  zoneMatch?: "exact" | "nearest" | null;
  nearestZoneDistanceKm?: number | null;
  weightAssumed?: boolean;
  topBandApplied?: boolean;
  breakdown: DeliveryPriceBreakdown | null;
  minDays: number;
  maxDays: number;
  minDate: string | null;
  maxDate: string | null;
  estimateLabel: string;
  instructions: string;
};

export type DeliveryQuoteShopContext = {
  country: string;
  currency: string;
  timezone: string;
  deliveryEnabled: boolean;
  deliveryFeeCents: number;
  freeDeliveryThresholdCents: number;
  handlingFeeCents: number;
  vatRatePct: number | null;
  defaultPackagingWeightKg: number | null;
  packagingPresets: PackagingPreset[];
  deliveryEstimateConfig: DeliveryEstimateConfig | null;
  providers: ShopDeliveryProviderConfig[];
  disabledProviderIds?: string[];
  usesCatalogueProviders: boolean;
  rateCards: ActiveRateCard[];
  zoneCards: ActiveZoneCard[];
};

export type DeliveryQuoteResult = {
  options: QuotedDeliveryOption[];
  unavailable: boolean;
  message: string | null;
};

export const SHIPPING_CATEGORIES = [
  "standard",
  "fragile",
  "bulky",
  "liquid",
  "electronics",
  "apparel",
  "beauty",
  "frozen",
  "oversized",
] as const;

export type ShippingCategory = (typeof SHIPPING_CATEGORIES)[number];

function finitePositiveOrNull(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n > 0 ? n : null;
}

function finiteNonNegOrNull(raw: unknown): number | null {
  if (raw === null || raw === undefined || raw === "") return null;
  const n = Number(raw);
  return Number.isFinite(n) && n >= 0 ? n : null;
}

export function readPackagingPresets(raw: unknown): PackagingPreset[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<string>();
  const out: PackagingPreset[] = [];
  for (let i = 0; i < raw.length && out.length < 50; i += 1) {
    const item = raw[i];
    if (!item || typeof item !== "object" || Array.isArray(item)) continue;
    const rec = item as Record<string, unknown>;
    const id = typeof rec.id === "string" ? rec.id.trim().slice(0, 80) : "";
    const name = typeof rec.name === "string" ? rec.name.trim().slice(0, 80) : "";
    const lengthCm = Number(rec.lengthCm);
    const widthCm = Number(rec.widthCm);
    const heightCm = Number(rec.heightCm);
    const weightKg = Number(rec.weightKg);
    if (!id || !name || seen.has(id)) continue;
    if (![lengthCm, widthCm, heightCm].every((v) => Number.isFinite(v) && v > 0)) continue;
    if (!Number.isFinite(weightKg) || weightKg < 0) continue;
    seen.add(id);
    out.push({
      id,
      name,
      lengthCm,
      widthCm,
      heightCm,
      weightKg,
      isDefault: Boolean(rec.isDefault),
    });
  }
  return out;
}

/** Resolves effective shipping attributes for one item: variant override -> product -> null. */
export function resolveItemShipping(
  product: Partial<ItemShippingFields>,
  variant?: Partial<ItemShippingFields> | null,
): ItemShippingFields {
  return {
    weightKg: finitePositiveOrNull(variant?.weightKg) ?? finitePositiveOrNull(product.weightKg),
    lengthCm: finitePositiveOrNull(variant?.lengthCm) ?? finitePositiveOrNull(product.lengthCm),
    widthCm: finitePositiveOrNull(variant?.widthCm) ?? finitePositiveOrNull(product.widthCm),
    heightCm: finitePositiveOrNull(variant?.heightCm) ?? finitePositiveOrNull(product.heightCm),
    shippingCategory:
      (typeof variant?.shippingCategory === "string" && variant.shippingCategory.trim()) ||
      (typeof product.shippingCategory === "string" && product.shippingCategory.trim()) ||
      null,
  };
}

export function selectPackagingPreset(
  presets: PackagingPreset[],
  presetIdOrName?: string | null,
): PackagingPreset | null {
  if (presets.length === 0) return null;
  const wanted = (presetIdOrName ?? "").trim().toLowerCase();
  if (wanted) {
    const exact = presets.find((p) => p.id.toLowerCase() === wanted || p.name.toLowerCase() === wanted);
    if (exact) return exact;
  }
  return presets.find((p) => p.isDefault) ?? presets[0] ?? null;
}

/** Conservative weight used for items whose product/variant has no recorded shipping weight. */
export const DEFAULT_ASSUMED_ITEM_WEIGHT_KG = 1;
/** Maximum parcel weight charged at a card's top band when the band has no extra_per_kg rate. */
export const MAX_TOP_BAND_WEIGHT_KG = 20;

/** Calculates parcel actual weight across basket items + packaging. Returns null if any item lacks weight and no assumption is supplied. */
export function calculateParcelActualWeight(
  items: PricedBasketItem[],
  packagingWeightKg: number | null,
  assumedItemWeightKg?: number | null,
): { actualWeightKg: number | null; missingWeight: boolean; assumedWeight: boolean } {
  if (items.length === 0) return { actualWeightKg: null, missingWeight: true, assumedWeight: false };
  const fallback =
    typeof assumedItemWeightKg === "number" && Number.isFinite(assumedItemWeightKg) && assumedItemWeightKg >= 0
      ? assumedItemWeightKg
      : null;
  let total = 0;
  let assumedWeight = false;
  for (const item of items) {
    const resolved = resolveItemShipping(item.product, item.variant);
    const qty = Math.max(1, Math.floor(item.quantity));
    if (resolved.weightKg === null) {
      if (fallback === null) return { actualWeightKg: null, missingWeight: true, assumedWeight: false };
      assumedWeight = true;
      total += fallback * qty;
      continue;
    }
    total += resolved.weightKg * qty;
  }
  const pkg = finiteNonNegOrNull(packagingWeightKg) ?? 0;
  return { actualWeightKg: roundWeight(total + pkg), missingWeight: false, assumedWeight };
}

function roundWeight(value: number): number {
  return Math.round(value * 1000) / 1000;
}

/** Calculates volumetric weight only when both positive box dimensions and volumetric divisor are present. */
export function calculateVolumetricWeight(
  dimensions: ShippingDimensions | null,
  volumetricDivisor: number | null,
): number | null {
  if (!dimensions || !volumetricDivisor || volumetricDivisor <= 0) return null;
  const { lengthCm, widthCm, heightCm } = dimensions;
  if (!(lengthCm > 0 && widthCm > 0 && heightCm > 0)) return null;
  return roundWeight((lengthCm * widthCm * heightCm) / volumetricDivisor);
}

/** Checks max_length_cm and max_length_girth_cm (longest + 2 * (w + h)). */
export function fitsSizeLimits(
  dimensions: ShippingDimensions | null,
  maxLengthCm: number | null,
  maxLengthGirthCm: number | null,
): boolean {
  if (!dimensions) return true;
  const sides = [dimensions.lengthCm, dimensions.widthCm, dimensions.heightCm].sort((a, b) => b - a);
  const longest = sides[0];
  const girth = longest + 2 * (sides[1] + sides[2]);
  if (maxLengthCm !== null && maxLengthCm > 0 && longest > maxLengthCm) return false;
  if (maxLengthGirthCm !== null && maxLengthGirthCm > 0 && girth > maxLengthGirthCm) return false;
  return true;
}

function destinationTokens(destination: DestinationInput): {
  country: string;
  county: string;
  places: string[];
  postcode: string;
} {
  const country = destination.country.trim().toUpperCase();
  const county = normalizePlace(destination.county ?? "");
  const postcode = normalizePlace(destination.postcode ?? "").replace(/\s+/g, "");
  const rawParts = [destination.town ?? "", destination.area ?? ""]
    .flatMap((part) => part.split(","))
    .flatMap((part) => [normalizePlace(part), ...kenyaPlaceAliases(part)])
    .filter(Boolean);
  const places = [...new Set(rawParts)];
  return { country, county, places, postcode };
}

/**
 * Matches destination to the most specific zone rule for a provider.
 * Specificity order: exact town/postcode > postcode/town prefix (longest wins) > county > country fallback.
 */
export function matchDestinationZone(
  zones: ZoneRule[],
  destination: DestinationInput,
): ZoneRule | null {
  if (zones.length === 0) return null;
  const tokens = destinationTokens(destination);
  if (!tokens.country && !tokens.county && tokens.places.length === 0 && !tokens.postcode) {
    return null;
  }

  let best: { rule: ZoneRule; score: number; prefixLen: number } | null = null;

  for (const rule of zones) {
    const ruleCountry = rule.country.trim().toUpperCase();
    if (ruleCountry && tokens.country && ruleCountry !== tokens.country) continue;

    const ruleCounty = normalizePlace(rule.county);
    const ruleTownOrPrefix = normalizePlace(rule.townOrPostcodePrefix);
    const compactPrefix = ruleTownOrPrefix.replace(/\s+/g, "");

    let score = -1;
    let prefixLen = 0;

    if (ruleTownOrPrefix) {
      // Exact town match
      if (tokens.places.includes(ruleTownOrPrefix)) {
        score = 400;
        prefixLen = ruleTownOrPrefix.length;
      } else if (tokens.postcode && tokens.postcode === compactPrefix) {
        score = 400;
        prefixLen = compactPrefix.length;
      } else if (tokens.postcode && compactPrefix.length >= 2 && tokens.postcode.startsWith(compactPrefix)) {
        score = 300;
        prefixLen = compactPrefix.length;
      } else if (
        compactPrefix.length >= 2 &&
        tokens.places.some((place) => place.replace(/\s+/g, "").startsWith(compactPrefix))
      ) {
        score = 250;
        prefixLen = compactPrefix.length;
      } else {
        continue;
      }
    } else if (ruleCounty) {
      const countyMatch =
        (tokens.county && tokens.county === ruleCounty) ||
        tokens.places.includes(ruleCounty);
      if (!countyMatch) continue;
      score = 200;
      prefixLen = ruleCounty.length;
    } else if (ruleCountry) {
      if (tokens.country !== ruleCountry) continue;
      score = 100;
      prefixLen = ruleCountry.length;
    } else {
      continue;
    }

    if (ruleCounty && tokens.county === ruleCounty) score += 10;
    if (ruleCountry && tokens.country === ruleCountry) score += 5;

    if (
      !best ||
      score > best.score ||
      (score === best.score && prefixLen > best.prefixLen)
    ) {
      best = { rule, score, prefixLen };
    }
  }

  return best?.rule ?? null;
}

export type NearestZoneResult = {
  rule: ZoneRule;
  distanceKm: number | null;
  matchedBy: "distance" | "similarity";
};

export type NearestZoneOptions = {
  /** Only consider zones backed by rate rows in the provider's active rate card. */
  allowedDestinationZones?: Set<string>;
  /** Optional maximum distance (km) for coordinate-based matching. */
  maxDistanceKm?: number;
};

function zonePoint(rule: ZoneRule): GeoPoint | null {
  if (
    typeof rule.latitude === "number" &&
    Number.isFinite(rule.latitude) &&
    typeof rule.longitude === "number" &&
    Number.isFinite(rule.longitude)
  ) {
    return { lat: rule.latitude, lng: rule.longitude };
  }
  for (const candidate of [rule.townOrPostcodePrefix, rule.county, rule.destinationZone]) {
    const place = lookupKenyaPlace(candidate ?? "");
    if (place) return { lat: place.lat, lng: place.lng };
  }
  return null;
}

function textSimilarity(left: string, right: string): number {
  const a = normalizeGeographyName(left);
  const b = normalizeGeographyName(right);
  if (!a || !b) return 0;
  if (a === b) return 1;
  if (a.includes(b) || b.includes(a)) {
    if (Math.min(a.length, b.length) >= 3) return 0.85;
  }
  const bigrams = (value: string) => {
    const set = new Set<string>();
    for (let i = 0; i < value.length - 1; i += 1) set.add(value.slice(i, i + 2));
    return set;
  };
  const x = bigrams(a);
  const y = bigrams(b);
  if (x.size === 0 || y.size === 0) return 0;
  let shared = 0;
  for (const gram of x) if (y.has(gram)) shared += 1;
  return (2 * shared) / (x.size + y.size);
}

/**
 * Fallback for destinations not listed verbatim in a zone card: picks the closest
 * covered zone by distance (using a pin or a known Kenya town/estate centroid),
 * or by name similarity when coordinates are unavailable.
 */
export function findNearestZone(
  zones: ZoneRule[],
  destination: DestinationInput,
  options: NearestZoneOptions = {},
): NearestZoneResult | null {
  if (zones.length === 0) return null;
  const tokens = destinationTokens(destination);
  if (!tokens.country && !tokens.county && tokens.places.length === 0 && !tokens.postcode) return null;

  const allowed = options.allowedDestinationZones;
  const candidates = zones.filter((rule) => {
    const ruleCountry = rule.country.trim().toUpperCase();
    if (ruleCountry && tokens.country && ruleCountry !== tokens.country) return false;
    if (allowed && allowed.size > 0 && !allowed.has(rule.destinationZone.trim().toLowerCase())) return false;
    return true;
  });
  if (candidates.length === 0) return null;

  if (tokens.country === "KE" || !tokens.country) {
    const destPoint = resolveKenyaDestinationPoint(destination);
    if (destPoint) {
      let best: { rule: ZoneRule; distanceKm: number; similarity: number } | null = null;
      for (const rule of candidates) {
        const point = zonePoint(rule);
        if (!point) continue;
        const distanceKm = haversineKm(destPoint, point);
        if (options.maxDistanceKm !== undefined && distanceKm > options.maxDistanceKm) continue;
        const similarity = Math.max(
          0,
          ...tokens.places.map((place) =>
            textSimilarity(place, rule.townOrPostcodePrefix || rule.county || rule.destinationZone),
          ),
        );
        if (
          !best ||
          distanceKm < best.distanceKm - 0.1 ||
          (Math.abs(distanceKm - best.distanceKm) <= 0.1 && similarity > best.similarity)
        ) {
          best = { rule, distanceKm, similarity };
        }
      }
      if (best) {
        return {
          rule: best.rule,
          distanceKm: Math.round(best.distanceKm * 10) / 10,
          matchedBy: "distance",
        };
      }
    }
  }

  const searchTexts = [...tokens.places, tokens.county].filter(Boolean);
  let bestText: { rule: ZoneRule; score: number } | null = null;
  for (const rule of candidates) {
    const ruleTexts = [rule.townOrPostcodePrefix, rule.county, rule.destinationZone]
      .map(normalizePlace)
      .filter(Boolean);
    const score = Math.max(0, ...searchTexts.flatMap((text) => ruleTexts.map((target) => textSimilarity(text, target))));
    if (score < 0.6) continue;
    if (!bestText || score > bestText.score) bestText = { rule, score };
  }
  return bestText ? { rule: bestText.rule, distanceKm: null, matchedBy: "similarity" } : null;
}

function isEffective(row: RateBandRow, todayYmd: string): boolean {
  if (!row.effectiveFrom) return true;
  const eff = row.effectiveFrom.trim();
  if (!eff) return true;
  return eff <= todayYmd;
}

function pickServiceBand(
  rows: RateBandRow[],
  chargeableWeightKg: number,
  todayYmd: string,
): { row: RateBandRow; extraWeightKg: number } | null {
  const effective = rows.filter((row) => isEffective(row, todayYmd));
  if (effective.length === 0) return null;

  // Deduplicate by weight band keeping the latest effectiveFrom date.
  const sorted = [...effective].sort((a, b) => {
    const minA = a.minWeightKg ?? 0;
    const minB = b.minWeightKg ?? 0;
    if (minA !== minB) return minA - minB;
    if (a.maxWeightKg !== b.maxWeightKg) return a.maxWeightKg - b.maxWeightKg;
    return (b.effectiveFrom ?? "").localeCompare(a.effectiveFrom ?? "");
  });

  // Exact band match (inclusive bounds, first matching band wins for exact boundary values like 1.0kg).
  for (const row of sorted) {
    const min = row.minWeightKg ?? 0;
    if (chargeableWeightKg >= min && chargeableWeightKg <= row.maxWeightKg) {
      return { row, extraWeightKg: 0 };
    }
  }

  // Above top band: allow only if top band specifies extraPerKgCents.
  const top = sorted.reduce((acc, row) => {
    if (!acc) return row;
    if (row.maxWeightKg > acc.maxWeightKg) return row;
    if (row.maxWeightKg === acc.maxWeightKg && (row.effectiveFrom ?? "") > (acc.effectiveFrom ?? "")) return row;
    return acc;
  }, null as RateBandRow | null);

  if (top && chargeableWeightKg > top.maxWeightKg && top.extraPerKgCents !== null && top.extraPerKgCents >= 0) {
    const excess = chargeableWeightKg - top.maxWeightKg;
    // Standard started-kg rounding avoids undercharging fractional excess weight.
    const extraWeightKg = Math.ceil(Math.max(0, excess - 1e-9));
    return { row: top, extraWeightKg };
  }

  return null;
}

/**
 * Pure price calculation for one matched rate row:
 * base + extra weight + fuel% (of base+extra) + remote surcharge -> VAT (if not included) -> handling fee.
 */
export function computeRateBreakdown(input: {
  row: RateBandRow;
  extraWeightKg: number;
  isRemote: boolean;
  vatRatePct: number | null;
  handlingFeeCents: number;
}): DeliveryPriceBreakdown {
  const { row, extraWeightKg, isRemote } = input;
  const baseCents = Math.max(0, Math.round(row.basePriceCents));
  const extraWeightCents =
    extraWeightKg > 0 && row.extraPerKgCents !== null ? Math.round(extraWeightKg * row.extraPerKgCents) : 0;
  const subtotal = baseCents + extraWeightCents;
  const fuelSurchargePct = row.fuelSurchargePct !== null && row.fuelSurchargePct > 0 ? row.fuelSurchargePct : 0;
  const fuelCents = fuelSurchargePct > 0 ? Math.round(subtotal * (fuelSurchargePct / 100)) : 0;
  const remoteCents =
    isRemote && row.remoteSurchargeCents !== null && row.remoteSurchargeCents > 0
      ? Math.round(row.remoteSurchargeCents)
      : 0;
  const preVatCents = subtotal + fuelCents + remoteCents;
  const vatRatePct = input.vatRatePct !== null && input.vatRatePct > 0 ? input.vatRatePct : 0;
  const vatCents = !row.vatIncluded && vatRatePct > 0 ? Math.round(preVatCents * (vatRatePct / 100)) : 0;
  const totalBeforeHandlingCents = preVatCents + vatCents;
  const handlingCents = Math.max(0, Math.round(input.handlingFeeCents || 0));
  const totalCents = totalBeforeHandlingCents + handlingCents;
  return {
    baseCents,
    extraWeightKg,
    extraWeightCents,
    fuelSurchargePct,
    fuelCents,
    remoteCents,
    vatRatePct,
    vatIncludedInCard: row.vatIncluded,
    vatCents,
    handlingCents,
    totalBeforeHandlingCents,
    totalCents,
  };
}

function computeDatesAndLabel(input: {
  minDays: number;
  maxDays: number;
  estimateConfig: DeliveryEstimateConfig | null;
  destinationText: string;
  now: Date;
  fallbackTimezone: string;
}): { minDate: string | null; maxDate: string | null; estimateLabel: string } {
  const daysLabel = formatEstimateDays(input.minDays, input.maxDays);
  const config = readDeliveryEstimateConfig(input.estimateConfig, input.fallbackTimezone);
  if (!config) return { minDate: null, maxDate: null, estimateLabel: daysLabel };
  const base = estimateDelivery(config, input.destinationText, input.now, input.fallbackTimezone);
  if (!base.configured) return { minDate: null, maxDate: null, estimateLabel: daysLabel };
  const holidays = new Set(config.holidays);
  const minDate = addDeliveryBusinessDays(base.dispatchDate, input.minDays, holidays);
  const maxDate = addDeliveryBusinessDays(base.dispatchDate, input.maxDays, holidays);
  const dateRange = formatEstimateDateRange(minDate, maxDate);
  return {
    minDate,
    maxDate,
    estimateLabel: dateRange ? `${daysLabel} (${dateRange})` : daysLabel,
  };
}

function applyFreeThreshold(rawFeeCents: number, subtotalCents: number, thresholdCents: number): { feeCents: number; applied: boolean } {
  if (subtotalCents > 0 && thresholdCents > 0 && subtotalCents >= thresholdCents) {
    return { feeCents: 0, applied: true };
  }
  return { feeCents: rawFeeCents, applied: false };
}

function todayYmdInTz(now: Date, timezone: string): string {
  try {
    const parts = new Intl.DateTimeFormat("en-GB", {
      timeZone: timezone || "UTC",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).formatToParts(now);
    const y = parts.find((p) => p.type === "year")?.value ?? "";
    const m = parts.find((p) => p.type === "month")?.value ?? "";
    const d = parts.find((p) => p.type === "day")?.value ?? "";
    if (y && m && d) return `${y}-${m}-${d}`;
  } catch {
    // Fall back to UTC date below.
  }
  return now.toISOString().slice(0, 10);
}

/** Indexes cards by lowercase providerId while preferring exact lowercase slug matches over legacy mixed-case duplicates. */
export function indexCardsByProvider<T extends { providerId: string }>(cards: T[]): Map<string, T> {
  const map = new Map<string, T>();
  for (const card of cards) {
    const key = canonicalProviderId(card.providerId);
    if (!key) continue;
    const existing = map.get(key);
    if (!existing) {
      map.set(key, card);
      continue;
    }
    const existingExact = existing.providerId === key;
    const candidateExact = card.providerId === key;
    if (candidateExact && !existingExact) {
      map.set(key, card);
    }
  }
  return map;
}

/** Finds the fastest valid delivery duration (minDays, maxDays) across active rate cards, providers, and shop estimate config. */
export function fastestDeliveryDuration(input: {
  rateCards?: ActiveRateCard[];
  providers?: Array<{ enabled?: boolean; minDays?: number; maxDays?: number }>;
  deliveryEstimateConfig?: DeliveryEstimateConfig | null;
  timezone?: string;
}): { minDays: number; maxDays: number } | null {
  const candidates: Array<{ minDays: number; maxDays: number }> = [];
  const pushRange = (minRaw: unknown, maxRaw: unknown) => {
    if (minRaw === null || minRaw === undefined || maxRaw === null || maxRaw === undefined) return;
    const min = Number(minRaw);
    const max = Number(maxRaw);
    if (!Number.isFinite(min) || !Number.isFinite(max) || min < 0 || max < min || max <= 0) return;
    candidates.push({ minDays: Math.floor(min), maxDays: Math.floor(max) });
  };

  for (const card of input.rateCards ?? []) {
    for (const row of card.rows) {
      pushRange(row.minDays, row.maxDays);
    }
  }
  for (const provider of input.providers ?? []) {
    if (provider.enabled === false) continue;
    pushRange(provider.minDays, provider.maxDays);
  }
  const est = readDeliveryEstimateConfig(input.deliveryEstimateConfig, input.timezone);
  if (est) {
    pushRange(est.localDays.min, est.localDays.max);
    if (est.majorTowns.length > 0) pushRange(est.majorDays.min, est.majorDays.max);
    pushRange(est.remoteDays.min, est.remoteDays.max);
  }

  if (candidates.length === 0) return null;
  candidates.sort((a, b) => a.minDays - b.minDays || a.maxDays - b.maxDays);
  return candidates[0];
}

/**
 * Quotes all eligible doorstep delivery services for a shop, basket, and destination.
 * Uses active rate cards automatically when available (even before manual provider settings are saved);
 * falls back to shop/provider flat fee labelled "Estimated".
 * Always sorts eligible options ascending by fee (least expensive -> most expensive).
 */
export function quoteDeliveryOptions(input: {
  shop: DeliveryQuoteShopContext;
  items: PricedBasketItem[];
  subtotalCents: number;
  destination: DestinationInput;
  packagingPresetId?: string | null;
  now?: Date;
}): DeliveryQuoteResult {
  const { shop, items, subtotalCents, destination, now = new Date() } = input;
  if (!shop.deliveryEnabled) {
    return { options: [], unavailable: true, message: "Delivery is not enabled for this shop" };
  }

  const preset = selectPackagingPreset(shop.packagingPresets, input.packagingPresetId);
  const packagingWeightKg = preset ? preset.weightKg : shop.defaultPackagingWeightKg;
  const presetDimensions: ShippingDimensions | null = preset
    ? { lengthCm: preset.lengthCm, widthCm: preset.widthCm, heightCm: preset.heightCm }
    : null;
  const { actualWeightKg, missingWeight, assumedWeight } = calculateParcelActualWeight(
    items,
    packagingWeightKg,
    DEFAULT_ASSUMED_ITEM_WEIGHT_KG,
  );
  const todayYmd = todayYmdInTz(now, shop.timezone);
  const destinationText = [destination.area, destination.town, destination.county, destination.postcode]
    .map((v) => (v ?? "").trim())
    .filter(Boolean)
    .join(", ");

  const estimateConfig = readDeliveryEstimateConfig(shop.deliveryEstimateConfig, shop.timezone);
  const baseEstimate = estimateConfig ? estimateDelivery(estimateConfig, destinationText, now, shop.timezone) : null;
  const legacyZone = baseEstimate?.configured ? baseEstimate.zone : null;

  const rateCardsByProvider = indexCardsByProvider(shop.rateCards);
  const zoneCardsByProvider = indexCardsByProvider(shop.zoneCards);

  const disabledIds = new Set((shop.disabledProviderIds ?? []).map((id) => id.trim().toLowerCase()));
  const configuredEnabled = shop.providers.filter((provider) => provider.enabled);
  const seenProviderIds = new Set(configuredEnabled.map((provider) => provider.id.toLowerCase()));
  const autoDiscoveredIds = new Set<string>();
  const effectiveProviders: ShopDeliveryProviderConfig[] = [...configuredEnabled];

  // Auto-discover active DB rate card providers for this shop's country even when Admin settings weren't saved yet.
  for (const [providerKey, card] of rateCardsByProvider.entries()) {
    if (card.rows.length === 0) continue;
    if (seenProviderIds.has(providerKey) || disabledIds.has(providerKey)) continue;
    const spec = catalogueProviderById(shop.country, providerKey);
    if (!spec) continue;
    seenProviderIds.add(spec.id);
    autoDiscoveredIds.add(spec.id);
    effectiveProviders.push({
      id: spec.id,
      name: spec.name,
      logoPath: spec.logoPath,
      enabled: true,
      feeCents: Number.isFinite(shop.deliveryFeeCents) && shop.deliveryFeeCents >= 0 ? shop.deliveryFeeCents : 0,
      minDays: baseEstimate?.configured ? baseEstimate.minDays : 0,
      maxDays: baseEstimate?.configured ? baseEstimate.maxDays : 0,
      zones: [],
      displayOrder: effectiveProviders.length,
      instructions: "",
    });
  }

  const options: QuotedDeliveryOption[] = [];

  if (effectiveProviders.length > 0 || shop.usesCatalogueProviders) {
    for (const provider of effectiveProviders) {
      const rateCard = rateCardsByProvider.get(provider.id.toLowerCase()) ?? null;
      const zoneCard = zoneCardsByProvider.get(provider.id.toLowerCase()) ?? null;
      const isAutoDiscovered = autoDiscoveredIds.has(provider.id);

      // Fallback helper for this specific catalogue provider.
      const pushFallback = (reason: string) => {
        if (!isProviderEligibleForZone(provider, legacyZone)) return;
        const fallbackFee = isAutoDiscovered
          ? Number.isFinite(shop.deliveryFeeCents) && shop.deliveryFeeCents >= 0
            ? shop.deliveryFeeCents
            : null
          : Number.isFinite(provider.feeCents) && provider.feeCents >= 0
            ? provider.feeCents
            : shop.deliveryFeeCents > 0
              ? shop.deliveryFeeCents
              : null;
        if (fallbackFee === null) return;
        const minDays = provider.minDays;
        const maxDays = provider.maxDays;
        const dates =
          maxDays > 0
            ? computeDatesAndLabel({
                minDays,
                maxDays,
                estimateConfig,
                destinationText,
                now,
                fallbackTimezone: shop.timezone,
              })
            : { minDate: null, maxDate: null, estimateLabel: "" };
        const applied = applyFreeThreshold(fallbackFee, subtotalCents, shop.freeDeliveryThresholdCents);
        options.push({
          optionKey: provider.id,
          providerId: provider.id,
          providerName: provider.name,
          logoPath: provider.logoPath,
          service: "Standard",
          zone: legacyZone,
          isRemote: legacyZone === "remote",
          rateCardId: null,
          rateCardVersion: null,
          zoneCardId: null,
          actualWeightKg,
          volumetricWeightKg: null,
          chargeableWeightKg: actualWeightKg,
          dimensions: presetDimensions,
          packagingPreset: preset?.name ?? null,
          rawFeeCents: fallbackFee,
          feeCents: applied.feeCents,
          freeThresholdApplied: applied.applied,
          isEstimated: true,
          estimateReason: reason,
          zoneMatch: null,
          nearestZoneDistanceKm: null,
          weightAssumed: assumedWeight,
          topBandApplied: false,
          breakdown: null,
          minDays,
          maxDays,
          minDate: dates.minDate,
          maxDate: dates.maxDate,
          estimateLabel: dates.estimateLabel,
          instructions: provider.instructions,
        });
      };

      // Missing product weight or no active rate card/zone card -> fallback labelled Estimated.
      if (missingWeight || actualWeightKg === null) {
        pushFallback("Missing product weight");
        continue;
      }
      if (!rateCard || rateCard.rows.length === 0 || !zoneCard || zoneCard.zones.length === 0) {
        pushFallback("No active rate card");
        continue;
      }

      const rateZoneNames = new Set(
        rateCard.rows.map((row) => row.destinationZone.trim().toLowerCase()).filter(Boolean),
      );
      const exactZone = matchDestinationZone(zoneCard.zones, destination);
      const nearest = exactZone
        ? null
        : findNearestZone(zoneCard.zones, destination, { allowedDestinationZones: rateZoneNames });
      const matchedZone = exactZone ?? nearest?.rule ?? null;
      const zoneMatch = exactZone ? "exact" : nearest ? "nearest" : null;
      if (!matchedZone) {
        pushFallback("Destination not mapped in zone card");
        continue;
      }

      const zoneRows = rateCard.rows.filter(
        (row) => row.destinationZone.trim().toLowerCase() === matchedZone.destinationZone.trim().toLowerCase(),
      );
      if (zoneRows.length === 0) {
        pushFallback("No rates for destination zone");
        continue;
      }

      // Group rows by service and evaluate each service independently.
      const byService = new Map<string, RateBandRow[]>();
      for (const row of zoneRows) {
        const key = row.service.trim() || "Standard";
        const bucket = byService.get(key) ?? [];
        bucket.push(row);
        byService.set(key, bucket);
      }

      for (const [service, serviceRows] of byService.entries()) {
        // Compute volumetric weight using service's divisor (only with packaging preset dimensions).
        const sampleDivisor =
          serviceRows.find((r) => r.volumetricDivisor !== null && r.volumetricDivisor > 0)?.volumetricDivisor ?? null;
        const volumetricWeightKg = calculateVolumetricWeight(presetDimensions, sampleDivisor);
        const chargeableWeightKg =
          volumetricWeightKg !== null ? Math.max(actualWeightKg, volumetricWeightKg) : actualWeightKg;

        let bandMatch = pickServiceBand(serviceRows, chargeableWeightKg, todayYmd);
        let topBandApplied = false;
        // A heavier multi-item parcel should stay on the card's top band (up to a safety cap)
        // rather than dropping to the shop's flat default fee when no extra-per-kg rate exists.
        if (!bandMatch) {
          const top = serviceRows
            .filter((row) => isEffective(row, todayYmd))
            .reduce<RateBandRow | null>((acc, row) => {
              if (!acc) return row;
              if (row.maxWeightKg > acc.maxWeightKg) return row;
              if (row.maxWeightKg === acc.maxWeightKg && (row.effectiveFrom ?? "") > (acc.effectiveFrom ?? "")) return row;
              return acc;
            }, null);
          if (
            top &&
            chargeableWeightKg > top.maxWeightKg &&
            chargeableWeightKg <= Math.min(MAX_TOP_BAND_WEIGHT_KG, top.maxWeightKg * 2)
          ) {
            bandMatch = { row: top, extraWeightKg: 0 };
            topBandApplied = true;
          } else {
            continue;
          }
        }
        const matchedRow = bandMatch.row;

        // Enforce size limits using preset dimensions if available.
        if (!fitsSizeLimits(presetDimensions, matchedRow.maxLengthCm, matchedRow.maxLengthGirthCm)) {
          continue;
        }

        const breakdown = computeRateBreakdown({
          row: matchedRow,
          extraWeightKg: bandMatch.extraWeightKg,
          isRemote: matchedZone.isRemote,
          vatRatePct: shop.vatRatePct,
          handlingFeeCents: shop.handlingFeeCents,
        });

        const minDays = matchedRow.minDays ?? provider.minDays;
        const maxDays = matchedRow.maxDays ?? Math.max(provider.maxDays, minDays);
        const dates =
          maxDays > 0
            ? computeDatesAndLabel({
                minDays,
                maxDays,
                estimateConfig,
                destinationText,
                now,
                fallbackTimezone: shop.timezone,
              })
            : { minDate: null, maxDate: null, estimateLabel: "" };
        const applied = applyFreeThreshold(breakdown.totalCents, subtotalCents, shop.freeDeliveryThresholdCents);

        options.push({
          optionKey: `${provider.id}:${service.toLowerCase().replace(/\s+/g, "-")}`,
          providerId: provider.id,
          providerName: provider.name,
          logoPath: provider.logoPath,
          service,
          zone: matchedZone.destinationZone,
          isRemote: matchedZone.isRemote,
          rateCardId: rateCard.id,
          rateCardVersion: rateCard.version,
          zoneCardId: zoneCard.id,
          actualWeightKg,
          volumetricWeightKg,
          chargeableWeightKg,
          dimensions: presetDimensions,
          packagingPreset: preset?.name ?? null,
          rawFeeCents: breakdown.totalCents,
          feeCents: applied.feeCents,
          freeThresholdApplied: applied.applied,
          isEstimated: false,
          estimateReason: null,
          zoneMatch,
          nearestZoneDistanceKm: nearest?.distanceKm ?? null,
          weightAssumed: assumedWeight,
          topBandApplied,
          breakdown,
          minDays,
          maxDays,
          minDate: dates.minDate,
          maxDate: dates.maxDate,
          estimateLabel: dates.estimateLabel,
          instructions: provider.instructions,
        });
      }
    }
  } else {
    // Legacy shop without catalogue provider entries: use shop flat fee if configured.
    if (shop.deliveryFeeCents >= 0 && Number.isFinite(shop.deliveryFeeCents)) {
      const minDays = baseEstimate?.configured ? baseEstimate.minDays : 1;
      const maxDays = baseEstimate?.configured ? baseEstimate.maxDays : 3;
      const dates = computeDatesAndLabel({
        minDays,
        maxDays,
        estimateConfig,
        destinationText,
        now,
        fallbackTimezone: shop.timezone,
      });
      const applied = applyFreeThreshold(shop.deliveryFeeCents, subtotalCents, shop.freeDeliveryThresholdCents);
      options.push({
        optionKey: "standard",
        providerId: "",
        providerName: "Standard delivery",
        logoPath: "",
        service: "Standard",
        zone: legacyZone,
        isRemote: legacyZone === "remote",
        rateCardId: null,
        rateCardVersion: null,
        zoneCardId: null,
        actualWeightKg,
        volumetricWeightKg: null,
        chargeableWeightKg: actualWeightKg,
        dimensions: presetDimensions,
        packagingPreset: preset?.name ?? null,
        rawFeeCents: shop.deliveryFeeCents,
        feeCents: applied.feeCents,
        freeThresholdApplied: applied.applied,
        isEstimated: true,
        estimateReason: "Flat shop fee",
        zoneMatch: null,
        nearestZoneDistanceKm: null,
        weightAssumed: assumedWeight,
        topBandApplied: false,
        breakdown: null,
        minDays,
        maxDays,
        minDate: dates.minDate,
        maxDate: dates.maxDate,
        estimateLabel: dates.estimateLabel,
        instructions: "",
      });
    }
  }

  // Render providers in ascending order from least expensive to most expensive.
  options.sort(
    (a, b) =>
      a.feeCents - b.feeCents ||
      a.rawFeeCents - b.rawFeeCents ||
      a.minDays - b.minDays ||
      a.providerName.localeCompare(b.providerName) ||
      a.service.localeCompare(b.service),
  );

  if (options.length === 0) {
    return { options: [], unavailable: true, message: "Delivery quote unavailable" };
  }

  return { options, unavailable: false, message: null };
}

/**
 * Recalculates delivery cost from a snapshotted rate card version for admin "Parcel details" overrides.
 * Never mutates the customer order total; returns the recalculated fee and variance (recalculated - charged).
 */
export function recalculateParcelOverride(input: {
  rateCard: ActiveRateCard;
  service: string | null;
  destinationZone: string;
  isRemote: boolean;
  actualWeightKg: number;
  dimensions: ShippingDimensions | null;
  vatRatePct: number | null;
  handlingFeeCents: number;
  chargedFeeCents: number;
  todayYmd?: string;
}):
  | {
      ok: true;
      chargeableWeightKg: number;
      volumetricWeightKg: number | null;
      recalculatedFeeCents: number;
      diffCents: number;
      breakdown: DeliveryPriceBreakdown;
    }
  | { ok: false; message: string } {
  const { rateCard, destinationZone, actualWeightKg, dimensions } = input;
  if (!Number.isFinite(actualWeightKg) || actualWeightKg <= 0) {
    return { ok: false, message: "Actual weight must be greater than 0 kg" };
  }
  const wantedZone = destinationZone.trim().toLowerCase();
  const wantedService = (input.service ?? "").trim().toLowerCase();
  const matchingRows = rateCard.rows.filter((row) => {
    if (row.destinationZone.trim().toLowerCase() !== wantedZone) return false;
    if (wantedService && row.service.trim().toLowerCase() !== wantedService) return false;
    return true;
  });
  if (matchingRows.length === 0) {
    return { ok: false, message: "Snapshot rate card has no rows for this zone and service" };
  }

  const divisor =
    matchingRows.find((r) => r.volumetricDivisor !== null && r.volumetricDivisor > 0)?.volumetricDivisor ?? null;
  const volumetricWeightKg = calculateVolumetricWeight(dimensions, divisor);
  const chargeableWeightKg =
    volumetricWeightKg !== null ? Math.max(actualWeightKg, volumetricWeightKg) : actualWeightKg;
  const today = input.todayYmd ?? new Date().toISOString().slice(0, 10);
  const bandMatch = pickServiceBand(matchingRows, chargeableWeightKg, today);
  if (!bandMatch) {
    return { ok: false, message: "Actual parcel weight exceeds the snapshotted rate card bands without extra per-kg pricing" };
  }
  if (!fitsSizeLimits(dimensions, bandMatch.row.maxLengthCm, bandMatch.row.maxLengthGirthCm)) {
    return { ok: false, message: "Actual parcel dimensions exceed the snapshotted rate card size limits" };
  }
  const breakdown = computeRateBreakdown({
    row: bandMatch.row,
    extraWeightKg: bandMatch.extraWeightKg,
    isRemote: input.isRemote,
    vatRatePct: input.vatRatePct,
    handlingFeeCents: input.handlingFeeCents,
  });
  return {
    ok: true,
    chargeableWeightKg: roundWeight(chargeableWeightKg),
    volumetricWeightKg,
    recalculatedFeeCents: breakdown.totalCents,
    diffCents: breakdown.totalCents - input.chargedFeeCents,
    breakdown,
  };
}
