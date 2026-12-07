import { unitPriceCents } from "@/lib/pricing";
import { compareSizeLabels } from "@/lib/sizes";
import type { Department, FilterState, Gender, PriceBand, Product, StorefrontPayload } from "@/lib/types";

export function shopDepartments(data: Pick<StorefrontPayload, "departments" | "products">) {
  return data.departments.filter((department) =>
    data.products.some((product) => product.departments.some((entry) => entry.department === department.slug)),
  );
}

export function priceBand(cents: number): PriceBand {
  const shillings = cents / 100;
  if (shillings < 5000) return "under-5000";
  if (shillings < 10000) return "5000-10000";
  if (shillings <= 20000) return "10000-20000";
  return "over-20000";
}

export const PRICE_LABELS: Record<PriceBand, string> = {
  "under-5000": "Under KES 5,000",
  "5000-10000": "KES 5,000 – 10,000",
  "10000-20000": "KES 10,000 – 20,000",
  "over-20000": "Over KES 20,000",
};

export function categoryFor(product: Product, department: Department) {
  return product.departments.find((entry) => entry.department === department)?.category ?? null;
}

function sameCategory(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

export function productInCategory(product: Product, department: Department, category: string) {
  return product.departments.some((entry) => entry.department === department && sameCategory(entry.category, category));
}

export function categoriesForDepartment(data: Pick<StorefrontPayload, "categories" | "products">, department: string) {
  const seen = new Map<string, StorefrontPayload["categories"][number]>();
  for (const category of data.categories) {
    if (category.department !== department) continue;
    const key = category.name.trim().toLowerCase();
    if (key && !seen.has(key)) seen.set(key, category);
  }
  for (const product of data.products) {
    for (const entry of product.departments) {
      if (entry.department !== department) continue;
      const name = entry.category.trim();
      const key = name.toLowerCase();
      if (!key || seen.has(key)) continue;
      seen.set(key, { id: `${department}:${key}`, name, department, sort: 1000 + seen.size });
    }
  }
  return [...seen.values()]
    .filter((category) => data.products.some((product) => productInCategory(product, department, category.name)))
    .sort((left, right) => left.sort - right.sort || left.name.localeCompare(right.name));
}

export function onSale(product: Product) {
  if (product.membersOnly) return false;
  return product.compareAtPriceCents != null && product.compareAtPriceCents > product.priceCents;
}

function genderMatches(product: Product, genders: Gender[]) {
  if (genders.length === 0) return true;
  if (genders.includes(product.gender)) return true;
  return product.gender === "unisex" && genders.some((gender) => gender === "men" || gender === "women");
}

export function applyFilters(
  products: Product[],
  department: Department,
  filters: FilterState,
  query: string,
  member = false,
) {
  const needle = query.trim().toLowerCase();
  return products.filter((product) => {
    const inDepartment = product.departments.some((entry) => entry.department === department);
    if (!needle && !inDepartment) return false;
    const category = categoryFor(product, department);
    if (!needle && filters.category && !productInCategory(product, department, filters.category)) return false;
    if (!genderMatches(product, filters.genders)) return false;
    if (filters.kids.length === 1) {
      const wantsKids = filters.kids[0] === "kids";
      if (product.kids !== wantsKids) return false;
    }
    if (filters.prices.length > 0 && !filters.prices.includes(priceBand(unitPriceCents(product, member)))) return false;
    if (filters.sale && !onSale(product)) return false;
    if (filters.sizes.length > 0 && !product.sizes.some((size) => filters.sizes.includes(size.label))) return false;
    if (
      filters.colors.length > 0 &&
      !product.colors.some((color) => filters.colors.some((selected) => selected.toLowerCase() === color.name.toLowerCase()))
    ) {
      return false;
    }
    if (
      filters.tags.length > 0 &&
      !product.tags.some((tag) => filters.tags.some((selected) => selected.toLowerCase() === tag.toLowerCase()))
    ) {
      return false;
    }
    if (!needle) return true;
    const haystack = [
      product.name,
      product.subtitle,
      product.badge ?? "",
      category ?? "",
      ...product.departments.flatMap((entry) => [entry.department, entry.category]),
      ...product.colors.map((color) => color.name),
      ...product.tags,
    ]
      .join(" ")
      .toLowerCase();
    return haystack.includes(needle);
  });
}

export type FilterOptions = {
  genders: Gender[];
  kids: boolean;
  adults: boolean;
  prices: PriceBand[];
  sale: boolean;
  sizes: string[];
  colors: string[];
  tags: string[];
};

export function filterOptions(
  products: Product[],
  department: Department,
  category: string | null,
  member = false,
): FilterOptions {
  const inDepartment = products.filter((product) => product.departments.some((entry) => entry.department === department));
  const pool = inDepartment.filter((product) => !category || productInCategory(product, department, category));
  const genders = new Set<Gender>();
  const prices = new Set<PriceBand>();
  const sizes = new Set<string>();
  const colors = new Set<string>();
  const tags = new Map<string, string>();
  let kids = false;
  let adults = false;
  let sale = false;
  for (const product of pool) {
    genders.add(product.gender);
    if (product.kids) kids = true;
    else adults = true;
    prices.add(priceBand(unitPriceCents(product, member)));
    if (onSale(product)) sale = true;
    for (const size of product.sizes) sizes.add(size.label);
    for (const color of product.colors) colors.add(color.name);
  }
  for (const product of inDepartment) {
    for (const tag of product.tags) {
      const key = tag.toLowerCase();
      if (!tags.has(key)) tags.set(key, tag);
    }
  }
  const genderOrder: Gender[] = ["men", "women", "unisex"];
  const priceOrder: PriceBand[] = ["under-5000", "5000-10000", "10000-20000", "over-20000"];
  return {
    genders: genderOrder.filter((gender) => genders.has(gender)),
    kids,
    adults,
    prices: priceOrder.filter((band) => prices.has(band)),
    sale,
    sizes: [...sizes].sort(compareSizeLabels),
    colors: [...colors],
    tags: [...tags.values()].sort((left, right) => left.localeCompare(right)),
  };
}

export function filtersActive(filters: FilterState) {
  return (
    filters.genders.length > 0 ||
    filters.kids.length > 0 ||
    filters.prices.length > 0 ||
    filters.sale ||
    filters.sizes.length > 0 ||
    filters.colors.length > 0 ||
    filters.tags.length > 0
  );
}
