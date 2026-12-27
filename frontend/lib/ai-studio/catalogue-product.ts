import type { VariantSelection } from "@/lib/industries";
import { DEMO_DELIVERY_RETURNS } from "@/lib/policy";
import type { ProductInput } from "@/lib/validators";
import type { GeneratedProductCopy } from "@/lib/ai-studio/generation";
import type { SocialCaptions } from "@/lib/social-captions";

export function catalogueProductInput(input: {
  id: string;
  copy: GeneratedProductCopy;
  sellingPriceCents: number;
  colours: { name: string; hex: string }[];
  sizes: { label: string }[];
  stock: { colourName: string; sizeLabel: string; quantity: number; hidden: boolean }[];
  images: { key: string; colourName: string }[];
  departments: { department: string; category: string }[];
  active?: boolean;
  deliveryReturns?: string;
  compareAtKes?: number | null;
  membersOnly?: boolean;
  badge?: string | null;
  sku?: string;
  barcode?: string;
  weight?: string;
  weightKg?: number | null;
  lengthCm?: number | null;
  widthCm?: number | null;
  heightCm?: number | null;
  shippingCategory?: string | null;
  seoTitle?: string;
  seoDescription?: string;
  marketing?: string;
  socialCaptions?: SocialCaptions;
  details?: Record<string, string>;
  variantAttributes?: VariantSelection;
}): ProductInput {
  return {
    id: input.id,
    listingKind: "product",
    variantAttributes: input.variantAttributes,
    name: input.copy.name,
    subtitle: input.copy.subtitle,
    description: input.copy.description,
    deliveryReturns: input.deliveryReturns?.trim() || DEMO_DELIVERY_RETURNS,
    priceKes: input.sellingPriceCents / 100,
    compareAtKes: input.compareAtKes ?? null,
    membersOnly: input.membersOnly === true,
    badge: input.badge?.trim() || null,
    gender: input.copy.gender,
    kids: input.copy.kids,
    active: input.active === true,
    departments: input.departments,
    colors: input.colours.map((colour) => ({ name: colour.name, hex: colour.hex })),
    sizes: input.sizes.map((size) => ({ label: size.label })),
    stock: input.stock.map((row) => ({
      colorName: row.colourName,
      sizeLabel: row.sizeLabel,
      quantity: row.quantity,
      hidden: row.hidden,
    })),
    images: input.images.map((image) => ({
      image: image.key,
      alt: input.copy.name,
      colorName: image.colourName,
    })),
    tags: input.copy.tags,
    sku: input.sku,
    barcode: input.barcode,
    weight: input.weight,
    weightKg: input.weightKg ?? input.copy.weightKg ?? null,
    lengthCm: input.lengthCm ?? null,
    widthCm: input.widthCm ?? null,
    heightCm: input.heightCm ?? null,
    shippingCategory: input.shippingCategory ?? input.copy.shippingCategory ?? null,
    seoTitle: input.seoTitle,
    seoDescription: input.seoDescription,
    marketing: input.marketing,
    ...(input.socialCaptions !== undefined ? { socialCaptions: input.socialCaptions } : {}),
    ...(input.details !== undefined ? { details: input.details } : {}),
  };
}

export function checkedDepartments(
  chosen: { department: string; category: string }[],
  catalogue: { slug: string; name?: string; categories: string[] }[],
) {
  if (chosen.length === 0) throw new Error("Choose a department");
  const assigned = new Map<string, { department: string; category: string }>();
  for (const entry of chosen) {
    const department = catalogue.find((item) => item.slug === entry.department || item.name?.toLowerCase() === entry.department.toLowerCase());
    if (!department) throw new Error("Assign the product to a main category this store has");
    const category = entry.category.trim();
    if (!category) throw new Error("Choose a category");
    const known = department.categories.find((name) => name.toLowerCase() === category.toLowerCase());
    const label = known ?? category;
    assigned.set(`${department.slug}\0${label.toLowerCase()}`, { department: department.slug, category: label });
  }
  return [...assigned.values()];
}
