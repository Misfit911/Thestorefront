import { formatKes } from "@/lib/money";
import { placeOf } from "@/lib/place";
import { unitPriceCents } from "@/lib/pricing";
import type { Product } from "@/lib/types";

export function compactKes(cents: number) {
  return formatKes(cents).replace("KES ", "KES");
}

type ShareProduct = Pick<Product, "name" | "subtitle" | "description" | "priceCents" | "compareAtPriceCents" | "membersOnly" | "sourceShop" | "seoTitle" | "seoDescription">;

export function productShareCopy(
  product: ShareProduct,
  fallback: { companyName: string; location: string; pickupAddress: string },
) {
  const price = compactKes(unitPriceCents(product, false));
  const location = placeOf(product.sourceShop, { ...fallback, locationUrl: "" }).location;
  const suffix = ` | ${price} • ${location}`;
  let name = (product.seoTitle?.trim() || product.name).replace(/\s+/g, " ").trim();
  if (name.length + suffix.length > 65) {
    const room = Math.max(1, 65 - suffix.length - 1);
    name = `${name.slice(0, room).trimEnd()}…`;
  }
  const title = `${name}${suffix}`;
  const prefix = `📍 Location: ${location} | Price: ${price}`;
  const summary = (product.seoDescription?.trim() || product.subtitle || product.description).replace(/\s+/g, " ").trim();
  let description = summary ? `${prefix} ${summary}` : prefix;
  if (description.length > 160) description = `${description.slice(0, 157).trimEnd()}…`;
  return { title, description, location, price };
}
