/**
 * Coordinates for Kenyan towns, estates and counties used to match a customer's
 * entered location to the closest covered delivery zone when no exact zone rule
 * exists in a provider's zone card.
 *
 * These are approximate place centroids (adequate for nearest-zone selection,
 * not for street-level navigation). A pinned location always takes precedence.
 */

export type GeoPoint = { lat: number; lng: number };

export type KenyaPlace = GeoPoint & {
  name: string;
  county: string | null;
  isCounty: boolean;
};

export const KENYA_BOUNDS = {
  minLat: -4.9,
  maxLat: 5.5,
  minLng: 33.8,
  maxLng: 42.1,
} as const;

// [name, latitude, longitude, county, isCounty]
const PLACE_ROWS: ReadonlyArray<readonly [string, number, number, string, boolean?]> = [
  // Nairobi city & estates
  ["Nairobi", -1.2921, 36.8219, "Nairobi", true],
  ["CBD", -1.283, 36.821, "Nairobi"],
  ["Nairobi CBD", -1.283, 36.821, "Nairobi"],
  ["Westlands", -1.2644, 36.8019, "Nairobi"],
  ["Parklands", -1.26, 36.82, "Nairobi"],
  ["Kilimani", -1.2876, 36.7871, "Nairobi"],
  ["Kileleshwa", -1.2765, 36.778, "Nairobi"],
  ["Lavington", -1.271, 36.766, "Nairobi"],
  ["Karen", -1.324, 36.716, "Nairobi"],
  ["Langata", -1.309, 36.75, "Nairobi"],
  ["Upper Hill", -1.3, 36.817, "Nairobi"],
  ["Eastleigh", -1.28, 36.84, "Nairobi"],
  ["Buruburu", -1.285, 36.885, "Nairobi"],
  ["Donholm", -1.29, 36.875, "Nairobi"],
  ["Umoja", -1.28, 36.89, "Nairobi"],
  ["Kasarani", -1.225, 36.9, "Nairobi"],
  ["Roysambu", -1.23, 36.89, "Nairobi"],
  ["Zimmermann", -1.235, 36.88, "Nairobi"],
  ["Githurai", -1.199, 36.91, "Nairobi"],
  ["Kahawa", -1.19, 36.92, "Nairobi"],
  ["Kahawa West", -1.19, 36.92, "Nairobi"],
  ["Kitisuru", -1.25, 36.78, "Nairobi"],
  ["Muthaiga", -1.255, 36.82, "Nairobi"],
  ["Ridgeways", -1.24, 36.84, "Nairobi"],
  ["Spring Valley", -1.265, 36.805, "Nairobi"],
  ["Loresho", -1.252, 36.77, "Nairobi"],
  ["Runda", -1.232, 36.795, "Nairobi"],
  ["Gigiri", -1.24, 36.83, "Nairobi"],
  ["South B", -1.312, 36.83, "Nairobi"],
  ["South C", -1.321, 36.81, "Nairobi"],
  ["Kibera", -1.312, 36.79, "Nairobi"],
  ["Mathare", -1.267, 36.845, "Nairobi"],
  ["Embakasi", -1.32, 36.93, "Nairobi"],
  ["JKIA", -1.3192, 36.9278, "Nairobi"],
  ["Pipeline", -1.335, 36.92, "Nairobi"],
  ["Kayole", -1.285, 36.92, "Nairobi"],
  ["Kariobangi", -1.262, 36.88, "Nairobi"],
  ["Dandora", -1.27, 36.89, "Nairobi"],
  ["Njiru", -1.275, 36.91, "Nairobi"],
  ["Mwiki", -1.26, 36.93, "Nairobi"],
  ["Ruaka", -1.215, 36.81, "Kiambu"],
  ["Kikuyu", -1.25, 36.66, "Kiambu"],
  ["Limuru", -1.1, 36.64, "Kiambu"],
  ["Kiambu", -1.17, 36.83, "Kiambu", true],
  ["Ruiru", -1.09, 36.96, "Kiambu"],
  ["Juja", -1.095, 37.02, "Kiambu"],
  ["Thika", -1.0332, 37.0692, "Kiambu"],
  ["Githunguri", -1.08, 36.82, "Kiambu"],
  ["Gatundu", -1.06, 36.9, "Kiambu"],
  ["Athi River", -1.45, 36.9, "Machakos"],
  ["Syokimau", -1.39, 36.89, "Machakos"],
  ["Kitengela", -1.418, 36.9, "Kajiado"],
  ["Ongata Rongai", -1.399, 36.76, "Kajiado"],
  ["Rongai", -1.399, 36.76, "Kajiado"],
  ["Ngong", -1.35, 36.65, "Kajiado"],
  ["Kajiado", -1.852, 36.78, "Kajiado", true],

  // Rift Valley & Western
  ["Nakuru", -0.3031, 36.08, "Nakuru", true],
  ["Naivasha", -0.717, 36.433, "Nakuru"],
  ["Gilgil", -0.66, 36.34, "Nakuru"],
  ["Eldama Ravine", -0.87, 36.04, "Baringo"],
  ["Molo", -0.47, 35.74, "Nakuru"],
  ["Elburgon", -0.75, 35.75, "Nakuru"],
  ["Njoro", -0.33, 35.93, "Nakuru"],
  ["Narok", -1.08, 35.28, "Narok", true],
  ["Kilgoris", -1.18, 34.87, "Narok"],
  ["Eldoret", 0.5143, 35.2698, "Uasin Gishu", true],
  ["Iten", 0.67, 35.43, "Keiyo"],
  ["Kabarnet", 0.5, 35.75, "Baringo"],
  ["Kapsabet", 0.2, 35.1, "Nandi"],
  ["Nandi Hills", 0.3, 35.18, "Nandi"],
  ["Baraton", 0.25, 35.05, "Nandi"],
  ["Burnt Forest", 0.34, 35.32, "Uasin Gishu"],
  ["Engineer", 0.16, 35.35, "Uasin Gishu"],
  ["Moi's Bridge", 0.64, 35.18, "Uasin Gishu"],
  ["Mois Bridge", 0.64, 35.18, "Uasin Gishu"],
  ["Kericho", -0.37, 35.28, "Kericho", true],
  ["Bomet", -0.77, 35.34, "Bomet", true],
  ["Sotik", -0.74, 35.12, "Bomet"],
  ["Kisumu", -0.0917, 34.768, "Kisumu", true],
  ["Bungoma", 0.56, 34.56, "Bungoma", true],
  ["Busia", 0.46, 34.11, "Busia", true],
  ["Kakamega", 0.2827, 34.7519, "Kakamega", true],
  ["Mumias", 0.34, 34.52, "Kakamega"],
  ["Homa Bay", -0.53, 34.46, "Homa Bay", true],
  ["Homabay", -0.53, 34.46, "Homa Bay"],
  ["Migori", -1.06, 34.47, "Migori", true],
  ["Awendo", -1.02, 34.42, "Migori"],
  ["Isebania", -1.16, 34.48, "Migori"],
  ["Kisii", -0.67, 34.79, "Kisii", true],
  ["Bondo", 0.23, 34.11, "Siaya"],
  ["Siaya", 0.06, 34.29, "Siaya", true],
  ["Kapenguria", 1.78, 35.12, "West Pokot"],
  ["Lodwar", 3.1189, 35.6026, "Turkana"],
  ["Lokichogio", 3.72, 34.82, "Turkana"],
  ["Turkana", 3.1189, 35.6026, "Turkana", true],
  ["Maralal", 1.1, 36.7, "Samburu"],
  ["Isiolo", 0.355, 37.58, "Isiolo", true],
  ["Marsabit", 2.33, 37.99, "Marsabit", true],
  ["Moyale", 3.53, 38.47, "Marsabit"],

  // Eastern, Coast & Nyanza
  ["Embu", -0.53, 37.45, "Embu", true],
  ["Meru", 0.0463, 37.6578, "Meru", true],
  ["Chuka", -0.32, 37.64, "Tharaka Nithi"],
  ["Chogoria", -0.28, 37.73, "Tharaka Nithi"],
  ["Igoji", -0.05, 37.6, "Meru"],
  ["Nyeri", -0.42, 36.95, "Nyeri", true],
  ["Murang'a", -0.71, 37.15, "Muranga", true],
  ["Muranga", -0.71, 37.15, "Muranga"],
  ["Kagio", -0.48, 37.5, "Kirinyaga"],
  ["Machakos", -1.52, 37.26, "Machakos", true],
  ["Mwala", -1.46, 37.4, "Machakos"],
  ["Emali", -1.5, 37.55, "Makueni"],
  ["Kitui", -1.37, 38.01, "Kitui", true],
  ["Mwingi", -0.95, 38.05, "Kitui"],
  ["Garissa", -0.45, 39.66, "Garissa", true],
  ["Hola", -1.18, 40.02, "Tana River"],
  ["Garsen", -1.2, 40.1, "Tana River"],
  ["Mombasa", -4.0435, 39.6682, "Mombasa", true],
  ["Nyali", -4.03, 39.71, "Mombasa"],
  ["Bamburi", -4.03, 39.74, "Mombasa"],
  ["Kisauni", -4.02, 39.76, "Mombasa"],
  ["Likoni", -4.07, 39.67, "Mombasa"],
  ["Changamwe", -4.05, 39.63, "Mombasa"],
  ["Kilifi", -3.63, 39.85, "Kilifi", true],
  ["Malindi", -3.217, 40.117, "Kilifi"],
  ["Watamu", -3.35, 40.02, "Kilifi"],
  ["Diani", -4.28, 39.58, "Kwale"],
  ["Ukunda", -4.29, 39.57, "Kwale"],
  ["Kwale", -4.18, 39.46, "Kwale", true],
  ["Voi", -3.4, 38.57, "Taita Taveta"],
  ["Wundanyi", -3.4, 38.36, "Taita Taveta"],
  ["Taveta", -3.09, 37.67, "Taita Taveta"],
  ["Mtito Andei", -2.69, 38.15, "Makueni"],
  ["Lamu", -2.27, 40.9, "Lamu", true],
];

export function normalizeGeographyName(value: string): string {
  return value
    .replace(/['’`]/g, "")
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();
}

const PLACE_BY_KEY = new Map<string, KenyaPlace>();
for (const [name, lat, lng, county, isCounty] of PLACE_ROWS) {
  const key = normalizeGeographyName(name);
  if (key && !PLACE_BY_KEY.has(key)) {
    PLACE_BY_KEY.set(key, { name, lat, lng, county, isCounty: Boolean(isCounty) });
  }
}

export function lookupKenyaPlace(value: string): KenyaPlace | null {
  const key = normalizeGeographyName(value);
  if (!key) return null;
  const direct = PLACE_BY_KEY.get(key);
  if (direct) return direct;
  const trimmed = key.replace(/\s+(town|county|estate|area|city)$/g, "").trim();
  return trimmed !== key ? PLACE_BY_KEY.get(trimmed) ?? null : null;
}

/** Returns the normalized place plus its parent town/county for exact-rule aliasing. */
export function kenyaPlaceAliases(value: string): string[] {
  const out: string[] = [];
  for (const part of value.split(",")) {
    const normalized = normalizeGeographyName(part);
    if (!normalized) continue;
    out.push(normalized);
    const place = lookupKenyaPlace(part);
    if (place?.county) {
      const countyKey = normalizeGeographyName(place.county);
      if (countyKey) out.push(countyKey);
    }
  }
  return [...new Set(out)];
}

export function coordinatesInKenya(lat: number, lng: number): boolean {
  return (
    Number.isFinite(lat) &&
    Number.isFinite(lng) &&
    lat >= KENYA_BOUNDS.minLat &&
    lat <= KENYA_BOUNDS.maxLat &&
    lng >= KENYA_BOUNDS.minLng &&
    lng <= KENYA_BOUNDS.maxLng
  );
}

export type ResolvedDestinationPoint = GeoPoint & {
  source: "pin" | "place";
  placeName: string | null;
};

/** Uses an exact pin when available, otherwise resolves the most specific known Kenya place. */
export function resolveKenyaDestinationPoint(input: {
  lat?: number | null;
  lng?: number | null;
  town?: string | null;
  area?: string | null;
  county?: string | null;
}): ResolvedDestinationPoint | null {
  const lat = input.lat;
  const lng = input.lng;
  if (typeof lat === "number" && typeof lng === "number" && coordinatesInKenya(lat, lng)) {
    return { lat, lng, source: "pin", placeName: null };
  }
  const candidates = [input.town ?? "", input.area ?? "", input.county ?? ""]
    .flatMap((part) => part.split(","))
    .map((part) => part.trim())
    .filter(Boolean);
  for (const candidate of candidates) {
    const place = lookupKenyaPlace(candidate);
    if (place) return { lat: place.lat, lng: place.lng, source: "place", placeName: place.name };
  }
  return null;
}

export function haversineKm(a: GeoPoint, b: GeoPoint): number {
  const toRad = (deg: number) => (deg * Math.PI) / 180;
  const dLat = toRad(b.lat - a.lat);
  const dLng = toRad(b.lng - a.lng);
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const h =
    Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 6371 * 2 * Math.asin(Math.min(1, Math.sqrt(h)));
}
