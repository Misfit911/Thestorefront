export function shopLocationText(shop: { companyName: string; location: string; pickupAddress: string }) {
  return shop.location.trim() || shop.pickupAddress.trim() || shop.companyName;
}

export function placeOf(
  shop: { name: string; location: string; locationUrl: string; pickupAddress: string } | null | undefined,
  fallback: { companyName: string; location: string; locationUrl: string; pickupAddress: string },
) {
  const source = shop
    ? { companyName: shop.name, location: shop.location, locationUrl: shop.locationUrl, pickupAddress: shop.pickupAddress }
    : fallback;
  const location = shopLocationText(source);
  return { name: source.companyName, location, href: mapsHref(location, source.locationUrl) };
}

export function mapsHref(location: string, locationUrl: string) {
  const direct = locationUrl.trim();
  if (/^https?:\/\//i.test(direct)) return direct;
  const query = location.trim();
  if (!query) return "";
  return `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(query)}`;
}

export function pickupLines(stops: { name: string; location: string }[], grouped: boolean) {
  const seen = new Set<string>();
  const lines: string[] = [];
  for (const stop of stops) {
    const line = grouped && stop.name ? `${stop.name}: ${stop.location}` : stop.location;
    if (!line || seen.has(line)) continue;
    seen.add(line);
    lines.push(line);
  }
  return lines;
}
