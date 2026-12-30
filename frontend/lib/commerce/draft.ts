import { z } from "zod";
import { normalizeHex } from "@/lib/ai-studio/generation";
import { resolveCommerceColours } from "@/lib/commerce/colour-groups";
import {
  aiEnrichedDetailKeys,
  detailFields,
  isStrictSellerOnlyField,
  SELLER_ONLY_CORE_KEYS,
  sellerOnlyDetailKeys,
  variantRules,
  type VariantSelection,
} from "@/lib/industries";
import { DEMO_DELIVERY_RETURNS } from "@/lib/policy";
import { planOffer, productCap } from "@/lib/plans";
import {
  cleanGeneratedCaption,
  mergeSocialCaptionsWithoutOverwrite,
  SOCIAL_PLATFORM_IDS,
  type SocialCaptions,
  type SocialPlatform,
} from "@/lib/social-captions";

export type FieldSource = "provided" | "generated" | "verify" | "missing" | "approved" | "edited" | "defaulted";

export type SizeStock = { size: string; quantity: number | null };
export type ColourVariation = { id?: string; colour: string; sizes: SizeStock[] };

export type SellerInput = {
  notes: string;
  priceKes: number | null;
  sizes: string[];
  colours: string[];
  stockQuantity: number | null;
  variations: ColourVariation[];
  sku: string;
  /** Optional merchant-confirmed detail values keyed by industry detailFields key. */
  details?: Record<string, string>;
  /** Absent means the industry defaults apply; an explicit object is per-product. */
  attributes?: VariantSelection;
  /** Electronics: seller confirms an uploaded photo clearly identifies the product when brand/model are blank. */
  photoIdentifiesProduct?: boolean;
};

export type CommerceDraft = {
  name: string;
  subtitle: string;
  description: string;
  deliveryReturns: string;
  priceKes: number | null;
  compareAtKes: number | null;
  membersOnly: boolean;
  badge: string;
  gender: "men" | "women" | "unisex";
  kids: boolean;
  tags: string[];
  departments: { department: string; category: string }[];
  colours: { id?: string; name: string; hex: string }[];
  sizes: string[];
  stock: { colorName: string; sizeLabel: string; quantity: number }[];
  sku: string;
  barcode: string;
  weight: string;
  seoTitle: string;
  seoDescription: string;
  marketing: string;
  socialCaptions?: SocialCaptions;
  details: Record<string, string>;
  detailSources?: Record<string, FieldSource>;
  imageLinks: { colorName: string; links: string[] }[];
  fields: Record<string, FieldSource>;
  attributes?: VariantSelection;
};

/** Keeps only valid non-empty string detail values matching the industry's stable detailFields keys. */
export function sanitizeDetailsForIndustry(
  raw: unknown,
  industry = "apparel",
  options?: { excludeMerchantOnly?: boolean },
): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const fields = detailFields(industry);
  const record = raw as Record<string, unknown>;
  const cleaned: Record<string, string> = {};
  for (const field of fields) {
    if (options?.excludeMerchantOnly && isStrictSellerOnlyField(field)) continue;
    const rawValue = record[field.key];
    const stringValue =
      typeof rawValue === "string"
        ? rawValue
        : typeof rawValue === "number" && Number.isFinite(rawValue) && field.inputType === "number"
        ? String(rawValue)
        : "";
    const trimmed = stringValue.trim().slice(0, 2000);
    if (!trimmed) continue;
    if (isStrictSellerOnlyField(field) && field.inputType === "select" && field.options?.length) {
      const canonical = field.options.find((option) => option.toLowerCase() === trimmed.toLowerCase());
      if (!canonical) continue;
      cleaned[field.key] = canonical;
      continue;
    }
    if (field.inputType === "select" && field.options?.length) {
      const canonical = field.options.find((option) => option.toLowerCase() === trimmed.toLowerCase());
      cleaned[field.key] = canonical ?? trimmed;
      continue;
    }
    if (field.inputType === "number") {
      const num = Number(trimmed);
      if (!Number.isFinite(num)) continue;
      if (field.min !== undefined && num < field.min) continue;
      if (field.max !== undefined && num > field.max) continue;
    }
    cleaned[field.key] = trimmed;
  }
  return cleaned;
}

/** Validates submitted detail values for known industry fields and returns a user-friendly error message if invalid. */
export function validateDetailValue(
  key: string,
  value: string,
  industry = "apparel",
): string | null {
  const trimmed = value.trim();
  if (!trimmed) return null;
  if (trimmed.length > 2000) return "Keep each detail under 2000 characters.";
  const field = detailFields(industry).find((entry) => entry.key === key);
  if (!field) return null;
  if (field.inputType === "number") {
    const num = Number(trimmed);
    if (!Number.isFinite(num)) return `${field.label}: enter a valid number.`;
    if (field.min !== undefined && num < field.min) return `${field.label}: enter ${field.min} or more.`;
    if (field.max !== undefined && num > field.max) return `${field.label}: enter ${field.max} or less.`;
  }
  if (isStrictSellerOnlyField(field) && field.inputType === "select" && field.options?.length) {
    const match = field.options.some((option) => option.toLowerCase() === trimmed.toLowerCase());
    if (!match) return `${field.label}: choose one of the listed options.`;
  }
  return null;
}

/** Strips empty strings, nulls, and non-string entries from a details record. */
export function cleanProductDetails(raw: unknown): Record<string, string> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const cleaned: Record<string, string> = {};
  for (const [key, value] of Object.entries(raw as Record<string, unknown>)) {
    const trimmedKey = key.trim();
    if (!trimmedKey) continue;
    if (typeof value !== "string") continue;
    const trimmed = value.trim().slice(0, 2000);
    if (trimmed) cleaned[trimmedKey] = trimmed;
  }
  return cleaned;
}

/**
 * Merges incoming detail updates with existing stored details without dropping
 * untouched fields or legacy keys, and without saving empty/null values.
 * A known key explicitly passed as "" removes that key.
 */
export function mergeProductDetails(
  existing: unknown,
  incoming: unknown,
  industry = "apparel",
): Record<string, string> {
  const merged = cleanProductDetails(existing);
  if (!incoming || typeof incoming !== "object" || Array.isArray(incoming)) return merged;
  const fieldMap = new Map(detailFields(industry).map((field) => [field.key, field]));
  for (const [rawKey, rawValue] of Object.entries(incoming as Record<string, unknown>)) {
    const key = rawKey.trim();
    if (!key) continue;
    if (rawValue === null || rawValue === undefined) {
      delete merged[key];
      continue;
    }
    if (typeof rawValue !== "string") continue;
    const trimmed = rawValue.trim().slice(0, 2000);
    if (!trimmed) {
      delete merged[key];
      continue;
    }
    const field = fieldMap.get(key);
    if (field?.inputType === "select" && field.options?.length) {
      const canonical = field.options.find((option) => option.toLowerCase() === trimmed.toLowerCase());
      merged[key] = canonical ?? trimmed;
    } else {
      merged[key] = trimmed;
    }
  }
  return merged;
}

export const emptyVariation = (): ColourVariation => ({ colour: "", sizes: [{ size: "", quantity: 1 }] });

export const emptySeller = (): SellerInput => ({
  notes: "",
  priceKes: null,
  sizes: [],
  colours: [],
  stockQuantity: null,
  variations: [],
  sku: "",
});

export function readVariantAttributes(value: unknown): VariantSelection | undefined {
  if (!value || typeof value !== "object") return undefined;
  const record = value as Record<string, unknown>;
  if (!("colour" in record) && !("size" in record)) return undefined;
  return { colour: record.colour === true, size: record.size === true };
}

function filledOptionValues(values: readonly unknown[]) {
  return values.filter((value) => {
    if (typeof value === "string") return value.trim().length > 0;
    if (value && typeof value === "object" && "name" in value) return String((value as { name?: unknown }).name ?? "").trim().length > 0;
    if (value && typeof value === "object" && "label" in value) return String((value as { label?: unknown }).label ?? "").trim().length > 0;
    return Boolean(value);
  }).length;
}

/** Explicit selection wins. Filled options only turn axes on. A missing name never turns an industry default off. */
export function effectiveAttributes(
  value: { attributes?: VariantSelection; colours: readonly unknown[]; sizes: readonly unknown[] },
  industry = "apparel",
): VariantSelection | undefined {
  if (value.attributes) return value.attributes;
  const colourFilled = filledOptionValues(value.colours) > 0;
  const sizeFilled = filledOptionValues(value.sizes) > 0;
  if (!colourFilled && !sizeFilled) return undefined;
  const defaults = variantRules(industry);
  return {
    colour: defaults.colour || colourFilled,
    size: defaults.size || sizeFilled,
  };
}

function sumQuantities(rows: { quantity: number | null }[]): number | null {
  const quantities = rows.map((row) => row.quantity).filter((quantity): quantity is number => quantity != null);
  return quantities.length > 0 ? quantities.reduce((total, quantity) => total + quantity, 0) : null;
}

function scopedSizes(rows: SizeStock[], keepSize: boolean): SizeStock[] {
  if (!keepSize) return [{ size: "", quantity: sumQuantities(rows) }];
  const merged = new Map<string, SizeStock>();
  const blanks: SizeStock[] = [];
  for (const row of rows) {
    const key = row.size.trim().toLowerCase();
    if (!key) {
      blanks.push(row);
      continue;
    }
    const previous = merged.get(key);
    merged.set(key, previous ? { size: previous.size, quantity: sumQuantities([previous, row]) } : { ...row });
  }
  const out = [...merged.values(), ...blanks];
  return out.length > 0 ? out : [{ size: "", quantity: null }];
}

/** Narrow seller sections to the axes this product actually uses. */
export function scopeVariations(variations: ColourVariation[], rules: { colour: boolean; size: boolean }): ColourVariation[] {
  if (variations.length === 0) return [];
  if (!rules.colour) {
    return [{ colour: "", sizes: scopedSizes(variations.flatMap((section) => section.sizes), rules.size) }];
  }
  return variations.map((section) => ({
    ...(section.id ? { id: section.id } : {}),
    colour: section.colour,
    sizes: scopedSizes(section.sizes, rules.size),
  }));
}

function cleanVariations(value: unknown): ColourVariation[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 12).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const record = entry as Record<string, unknown>;
    const colour = typeof record.colour === "string" ? record.colour.trim().slice(0, 40) : "";
    const id = typeof record.id === "string" ? record.id.trim().slice(0, 80) : "";
    const sizes = Array.isArray(record.sizes) ? record.sizes.slice(0, 20).flatMap((row) => {
      if (!row || typeof row !== "object") return [];
      const sizeRow = row as Record<string, unknown>;
      const size = typeof sizeRow.size === "string" ? sizeRow.size.trim().slice(0, 40) : "";
      const quantity = typeof sizeRow.quantity === "number" && sizeRow.quantity >= 0 ? Math.floor(sizeRow.quantity) : null;
      return [{ size, quantity }];
    }) : [];
    return [{ ...(id ? { id } : {}), colour, sizes: sizes.length > 0 ? sizes : [{ size: "", quantity: null }] }];
  });
}

function legacyVariations(sizes: string[], colours: string[], stock: number | null): ColourVariation[] {
  if (colours.length === 0 && sizes.length === 0 && stock == null) return [];
  const names = colours.length > 0 ? colours : [""];
  const labels = sizes.length > 0 ? sizes : [""];
  return names.map((colour) => ({ colour, sizes: labels.map((size) => ({ size, quantity: stock })) }));
}

function listsFromVariations(variations: ColourVariation[]) {
  const colours = variations.map((entry) => entry.colour).filter(Boolean);
  const sizes = [...new Set(variations.flatMap((entry) => entry.sizes.map((row) => row.size).filter(Boolean)))];
  const quantities = variations.flatMap((entry) => entry.sizes.map((row) => row.quantity)).filter((quantity): quantity is number => quantity != null);
  const stockQuantity = quantities.length > 0 && quantities.every((quantity) => quantity === quantities[0]) ? quantities[0] : null;
  return { colours, sizes, stockQuantity };
}

export function readSellerInput(value: unknown): SellerInput {
  const record = value && typeof value === "object" ? (value as Record<string, unknown>) : {};
  const price = typeof record.priceKes === "number" && record.priceKes > 0 ? record.priceKes : null;
  const stock = typeof record.stockQuantity === "number" && record.stockQuantity >= 0 ? Math.floor(record.stockQuantity) : null;
  const list = (key: string) =>
    Array.isArray(record[key]) ? record[key].filter((item): item is string => typeof item === "string" && item.trim().length > 0).map((item) => item.trim()) : [];
  const sizes = list("sizes").slice(0, 20);
  const colours = list("colours").slice(0, 12);
  const parsed = cleanVariations(record.variations);
  const variations = parsed.length > 0 ? parsed : legacyVariations(sizes, colours, stock);
  const derived = listsFromVariations(variations);
  const attributes = readVariantAttributes(record.attributes);
  const rawDetails = record.details && typeof record.details === "object" && !Array.isArray(record.details)
    ? Object.fromEntries(
        Object.entries(record.details as Record<string, unknown>)
          .filter((entry): entry is [string, string] => typeof entry[1] === "string" && entry[1].trim().length > 0)
          .map(([key, value]) => [key, value.trim().slice(0, 2000)]),
      )
    : undefined;
  return {
    notes: typeof record.notes === "string" ? record.notes.slice(0, 2000) : "",
    priceKes: price,
    sizes: derived.sizes.length > 0 ? derived.sizes : sizes,
    colours: derived.colours.length > 0 ? derived.colours : colours,
    stockQuantity: derived.stockQuantity ?? stock,
    variations,
    sku: typeof record.sku === "string" ? record.sku.trim().slice(0, 80) : "",
    ...(rawDetails && Object.keys(rawDetails).length > 0 ? { details: rawDetails } : {}),
    ...(attributes ? { attributes } : {}),
    ...(record.photoIdentifiesProduct === true ? { photoIdentifiesProduct: true } : {}),
  };
}

export type SellerValidationResult = {
  ok: boolean;
  errors: Record<string, string>;
  messages: string[];
};

/**
 * Validates seller-supplied fields independently of AI output.
 * Price stays optional here so empty price continues to be generated as before.
 */
export function validateSellerFields(
  seller: SellerInput,
  industry = "apparel",
  options?: { photoCount?: number; requireForGeneration?: boolean },
): SellerValidationResult {
  const errors: Record<string, string> = {};
  const details = seller.details ?? {};

  for (const field of detailFields(industry)) {
    const raw = details[field.key];
    if (typeof raw !== "string" || !raw.trim()) continue;
    const message = validateDetailValue(field.key, raw, industry);
    if (message) errors[field.key] = message;
  }

  const rules = variantRules(industry, effectiveAttributes(seller, industry));
  if (rules.size) {
    const dup = duplicateSizeMessage(seller.variations);
    if (dup) errors.sizes = dup;
  }

  if (seller.stockQuantity != null && (!Number.isFinite(seller.stockQuantity) || seller.stockQuantity < 0)) {
    errors.stock = "Stock quantity must be 0 or more.";
  } else if (seller.variations.some((section) => section.sizes.some((row) => row.quantity != null && (!Number.isFinite(row.quantity) || row.quantity < 0)))) {
    errors.stock = "Stock quantity must be 0 or more.";
  }

  if (options?.requireForGeneration && industry === "electronics-gadgets") {
    const brand = (details.brand ?? "").trim();
    const model = (details.model ?? "").trim();
    const hasPhotoId = Boolean(seller.photoIdentifiesProduct && (options.photoCount ?? 0) > 0);
    if (!(brand && model) && !hasPhotoId) {
      const msg = "Enter Brand and Model, or confirm your photo clearly identifies the product before generating.";
      if (!brand) errors.brand = msg;
      if (!model) errors.model = msg;
      if (!errors.brand && !errors.model) errors.model = msg;
    }
  }

  const messages = [...new Set(Object.values(errors))];
  return { ok: messages.length === 0, errors, messages };
}

/** Validates seller-owned fields required before publishing (price validation remains unchanged in publish flows). */
export function validateSellerForPublishing(draft: CommerceDraft, industry = "apparel"): SellerValidationResult {
  const errors: Record<string, string> = {};
  const rules = variantRules(industry, effectiveAttributes(draft, industry));

  for (const field of detailFields(industry)) {
    const raw = draft.details?.[field.key];
    if (typeof raw !== "string" || !raw.trim()) continue;
    const message = validateDetailValue(field.key, raw, industry);
    if (message) errors[field.key] = message;
  }

  if (rules.size && !draft.colours.filter((c) => c.name.trim()).every((colour) => {
    const labels = [...new Set(draft.stock.filter((row) => row.colorName.trim().toLowerCase() === colour.name.trim().toLowerCase()).map((row) => row.sizeLabel.trim()))];
    return labels.some(Boolean);
  })) {
    errors.sizes = `${rules.labels.size} is required before publishing.`;
  }

  if (!stockIsSellable(draft, rules)) {
    errors.stock = "Enter a stock quantity above 0 before publishing.";
  }

  const messages = [...new Set(Object.values(errors))];
  return { ok: messages.length === 0, errors, messages };
}

export function sellerFromVariations(seller: SellerInput, variations: ColourVariation[]): SellerInput {
  const derived = listsFromVariations(variations);
  return { ...seller, variations, colours: derived.colours, sizes: derived.sizes, stockQuantity: derived.stockQuantity };
}

export function sectionsFromDraft(draft: Pick<CommerceDraft, "colours" | "stock">): ColourVariation[] {
  const grouped = new Map<string, { id?: string; sizes: SizeStock[] }>();
  for (const colour of draft.colours) grouped.set(colour.name, { id: colour.id, sizes: [] });
  for (const row of draft.stock) {
    const current = grouped.get(row.colorName) ?? { sizes: [] };
    current.sizes.push({ size: row.sizeLabel, quantity: row.quantity });
    grouped.set(row.colorName, current);
  }
  if (grouped.size === 0) return [emptyVariation()];
  return [...grouped.entries()].map(([colour, entry]) => ({ ...(entry.id ? { id: entry.id } : {}), colour, sizes: entry.sizes.length > 0 ? entry.sizes : [{ size: "", quantity: null }] }));
}

export function sizesForColour(stock: CommerceDraft["stock"], colorName: string, fallbackSizes: string[] = []) {
  const key = colorName.trim().toLowerCase();
  const rows = stock.filter((row) => row.colorName.trim().toLowerCase() === key);
  if (rows.length === 0) {
    const fallback = fallbackSizes.map((size) => size.trim()).filter(Boolean);
    return fallback;
  }
  const labels = [...new Set(rows.map((row) => row.sizeLabel.trim()))];
  return labels.some((label) => label) ? labels.filter(Boolean) : [""];
}

export function stockMatrix(colours: { name: string }[], sizes: string[], stock: CommerceDraft["stock"]) {
  const names = colours.map((colour) => colour.name.trim()).filter(Boolean);
  const colorNames = names.length > 0 ? names : [""];
  return colorNames.flatMap((colorName) => {
    const labels = sizesForColour(stock, colorName, sizes);
    const sizeLabels = labels.length > 0 ? labels : [""];
    return sizeLabels.map((sizeLabel) => {
      const row = stock.find(
        (item) =>
          item.colorName.trim().toLowerCase() === colorName.trim().toLowerCase() &&
          item.sizeLabel.trim().toLowerCase() === sizeLabel.trim().toLowerCase(),
      );
      return { colorName, sizeLabel, quantity: row?.quantity ?? 0 };
    });
  });
}

export function applySections(draft: CommerceDraft, sections: ColourVariation[], source: FieldSource): CommerceDraft {
  const colours = sections.filter((section) => section.colour.trim()).map((section) => {
    const previous = draft.colours.find((colour) => (section.id && colour.id === section.id) || colour.name.toLowerCase() === section.colour.trim().toLowerCase());
    return { ...(section.id || previous?.id ? { id: section.id || previous?.id } : {}), name: section.colour.trim(), hex: previous?.hex || "#111111" };
  });
  const stock = sections.flatMap((section) => {
    const rows = section.sizes.filter((row) => row.size.trim() || row.quantity != null);
    const normalized = rows.length > 0 ? rows : [{ size: "", quantity: null }];
    return normalized.map((row) => ({
      colorName: section.colour.trim(),
      sizeLabel: row.size.trim(),
      quantity: row.quantity ?? 0,
    }));
  });
  const sizes = [...new Set(stock.map((row) => row.sizeLabel).filter(Boolean))];
  return {
    ...draft,
    colours,
    sizes,
    stock,
    fields: { ...draft.fields, colours: colours.length > 0 ? source : "missing", sizes: sizes.length > 0 ? source : "missing", stock: stock.length > 0 ? source : "missing" },
  };
}

export function duplicateSizeMessage(variations: ColourVariation[]) {
  for (const section of variations) {
    const labels = section.sizes.map((row) => row.size.trim().toLowerCase()).filter(Boolean);
    if (new Set(labels).size !== labels.length) return `“${section.colour || "This colour"}” has the same size more than once.`;
  }
  return null;
}

const LOCKED = new Set(["priceKes", "colours", "sizes", "stock", "sku", "compareAtKes", "barcode", "weight"]);

export function fieldLocked(draft: CommerceDraft, key: string) {
  const source = draft.fields[key];
  return LOCKED.has(key) && (source === "provided" || source === "edited" || source === "approved");
}

export function generatedBadge(source: FieldSource | undefined, value: string) {
  return source === "generated" && value.trim().length > 0;
}

const modelSchema = z.object({
  name: z.string().trim().max(160).optional().default(""),
  subtitle: z.string().trim().max(160).optional().default(""),
  description: z.string().trim().max(4000).optional().default(""),
  category: z.string().trim().max(80).optional().default(""),
  gender: z.enum(["men", "women", "unisex"]).optional().default("unisex"),
  kids: z.boolean().optional().default(false),
  departments: z.array(z.string().trim().min(1).max(40)).max(5).optional().default([]),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
    colours: z
    .array(z.object({ id: z.string().trim().max(80).optional().default(""), name: z.string().trim().min(1).max(40), hex: z.string().optional().default("") }))
    .max(5)
    .optional()
    .default([]),
  sizes: z.array(z.string().trim().min(1).max(40)).max(20).optional().default([]),
  priceKes: z.number().positive().max(10_000_000).nullable().optional(),
  compareAtKes: z.number().positive().max(10_000_000).nullable().optional(),
  membersOnly: z.boolean().optional().default(false),
  badge: z.string().trim().max(40).optional().default(""),
  seoTitle: z.string().trim().max(160).optional().default(""),
  seoDescription: z.string().trim().max(300).optional().default(""),
  marketing: z.string().trim().max(2000).optional().default(""),
  socialCaptions: z
    .object({
      instagram: z.string().trim().max(2200).optional(),
      facebook: z.string().trim().max(63206).optional(),
    })
    .optional()
    .default({}),
  details: z.record(z.string().trim().max(2000)).optional().default({}),
  barcode: z.string().trim().max(80).optional().default(""),
  weight: z.string().trim().max(40).optional().default(""),
  sku: z.string().trim().max(80).optional().default(""),
  stock: z
    .array(
      z.object({
        colorName: z.string().trim().max(40).optional().default(""),
        sizeLabel: z.string().trim().max(40).optional().default(""),
        quantity: z.number().int().min(0).max(100_000),
      }),
    )
    .max(100)
    .optional()
    .default([]),
});

function text(value: string) {
  return value.trim();
}

function sourceFor(_key: string, filled: boolean, provided: boolean): FieldSource {
  if (provided) return "provided";
  if (!filled) return "missing";
  return "generated";
}

/** When the seller supplies no stock, default every variant to one unit. */
function defaultStock(colours: { name: string }[], sizes: string[]): CommerceDraft["stock"] {
  return alignDefaultStock(colours, sizes, []);
}

function alignDefaultStock(colours: { name: string }[], sizes: string[], rows: CommerceDraft["stock"]): CommerceDraft["stock"] {
  const names = colours.map((colour) => colour.name.trim()).filter(Boolean);
  const fallback = sizes.map((size) => size.trim()).filter(Boolean);
  const colorNames = names.length > 0 ? names : [""];
  const blank = rows.find((row) => !row.colorName.trim() && !row.sizeLabel.trim());
  return colorNames.flatMap((colorName) => {
    const owned = rows.filter((row) => row.colorName.trim().toLowerCase() === colorName.trim().toLowerCase());
    const ownedLabels = [...new Set(owned.map((row) => row.sizeLabel.trim()))];
    const labels = owned.length > 0 ? (ownedLabels.some((label) => label) ? ownedLabels.filter(Boolean) : [""]) : (fallback.length > 0 ? fallback : [""]);
    return labels.map((sizeLabel) => {
      const exact = rows.find((row) => row.colorName.trim().toLowerCase() === colorName.toLowerCase() && row.sizeLabel.trim().toLowerCase() === sizeLabel.toLowerCase());
      if (exact) return { colorName, sizeLabel, quantity: exact.quantity };
      if (blank && (colorName || sizeLabel)) return { colorName, sizeLabel, quantity: blank.quantity };
      return { colorName, sizeLabel, quantity: 1 };
    });
  });
}

function clip(value: unknown, limit: number) {
  if (typeof value === "number" && Number.isFinite(value)) return String(value).slice(0, limit);
  if (typeof value !== "string") return "";
  return value.trim().slice(0, limit);
}

function labelList(value: unknown, limit: number): string[] {
  if (typeof value === "string" || typeof value === "number") {
    const text = clip(value, limit);
    return text ? [text] : [];
  }
  if (Array.isArray(value)) {
    const names: string[] = [];
    for (const item of value) {
      for (const name of labelList(item, limit)) {
        if (names.some((existing) => existing.toLowerCase() === name.toLowerCase())) continue;
        names.push(name);
        if (names.length >= 5) return names;
      }
    }
    return names;
  }
  if (value && typeof value === "object") {
    const row = value as Record<string, unknown>;
    return labelList(row.category ?? row.name, limit);
  }
  return [];
}

function listingRecord(raw: unknown): Record<string, unknown> | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  if (!("departments" in record) && !("category" in record) && !("categories" in record) && record.product && typeof record.product === "object") {
    return listingRecord(record.product);
  }
  return record;
}

function pushPair(rows: { department: string; category: string }[], department: string, category: string) {
  if (rows.length >= 5) return;
  const nextDepartment = department.trim().slice(0, 40);
  const nextCategory = category.trim().slice(0, 80);
  if (!nextDepartment && !nextCategory) return;
  const duplicate = rows.some(
    (item) => item.department.toLowerCase() === nextDepartment.toLowerCase() && item.category.toLowerCase() === nextCategory.toLowerCase(),
  );
  if (duplicate) return;
  rows.push({ department: nextDepartment, category: nextCategory });
}

export function readAssignments(raw: unknown) {
  const record = listingRecord(raw);
  if (!record) return [];
  const rows: { department: string; category: string }[] = [];
  const loose = labelList(record.categories, 80);
  for (const name of labelList(record.category, 80)) {
    if (!loose.some((item) => item.toLowerCase() === name.toLowerCase())) loose.push(name);
  }
  const items = Array.isArray(record.departments) ? record.departments : record.departments ? [record.departments] : [];
  if (items.length === 0) {
    for (const category of loose) pushPair(rows, "", category);
    return rows.map((row) => ({ ...row, category: row.category || "General" }));
  }
  let cursor = 0;
  for (const item of items) {
    if (rows.length >= 5) break;
    if (typeof item === "string" || typeof item === "number") {
      const category = loose[cursor] ?? loose[0] ?? "";
      if (loose[cursor]) cursor += 1;
      pushPair(rows, clip(item, 40), category);
      continue;
    }
    if (!item || typeof item !== "object") continue;
    const row = item as Record<string, unknown>;
    const department = clip(row.department ?? row.slug ?? row.name, 40);
    const own = labelList(row.categories, 80);
    for (const name of labelList(row.category, 80)) {
      if (!own.some((entry) => entry.toLowerCase() === name.toLowerCase())) own.push(name);
    }
    if (own.length === 0) {
      const category = loose[cursor] ?? loose[0] ?? "";
      if (loose[cursor]) cursor += 1;
      pushPair(rows, department, category);
      continue;
    }
    for (const category of own) pushPair(rows, department, category);
  }
  const used = new Set(rows.map((row) => row.category.toLowerCase()).filter(Boolean));
  const onlyDepartment = rows.length === 1 ? (rows[0]?.department ?? "") : "";
  for (const category of loose) {
    if (used.has(category.toLowerCase())) continue;
    pushPair(rows, onlyDepartment, category);
  }
  return rows.map((row) => ({ ...row, category: row.category || (row.department ? "General" : "") }));
}

function coerceModel(raw: unknown) {
  if (!raw || typeof raw !== "object") return {};
  const record = { ...(raw as Record<string, unknown>) };
  for (const key of ["name", "subtitle", "description", "category", "seoTitle", "seoDescription", "marketing", "barcode", "weight", "sku"]) {
    if (key === "category" && typeof record.category !== "string") {
      record.category = labelList(record.category, 80)[0] ?? labelList(record.categories, 80)[0] ?? "";
    }
    if (record[key] == null) record[key] = "";
    else if (typeof record[key] === "number") record[key] = String(record[key]);
  }
  for (const key of ["tags", "sizes"]) {
    if (!Array.isArray(record[key])) record[key] = [];
    record[key] = (record[key] as unknown[]).filter((item) => typeof item === "string" && item.trim()).slice(0, key === "tags" ? 20 : 20);
  }
  if (!Array.isArray(record.departments)) record.departments = [];
  record.departments = (record.departments as unknown[]).slice(0, 5).flatMap((item) => {
    if (typeof item === "string" && item.trim()) return [item.trim()];
    if (item && typeof item === "object" && "department" in item) {
      const slug = String((item as { department?: unknown }).department ?? "").trim();
      return slug ? [slug] : [];
    }
    return [];
  });
  if (!Array.isArray(record.colours)) record.colours = [];
  record.colours = (record.colours as unknown[]).slice(0, 5).flatMap((colour) => {
    if (typeof colour === "string" && colour.trim()) return [{ name: colour.trim(), hex: "" }];
    if (!colour || typeof colour !== "object") return [];
    const named = colour as { id?: unknown; name?: unknown; colour?: unknown; color?: unknown; hex?: unknown };
    const name = String(named.name ?? named.colour ?? named.color ?? "").trim();
    if (!name) return [];
    const id = typeof named.id === "string" ? named.id.trim().slice(0, 80) : "";
    return [{ id, name, hex: String((colour as { hex?: unknown }).hex ?? "") }];
  });
  if (!Array.isArray(record.stock)) record.stock = [];
  record.stock = (record.stock as unknown[]).slice(0, 100).flatMap((row) => {
    if (!row || typeof row !== "object") return [];
    const entry = row as { colorName?: unknown; colour?: unknown; color?: unknown; sizeLabel?: unknown; size?: unknown; quantity?: unknown };
    const quantity = typeof entry.quantity === "number" ? entry.quantity : Number(entry.quantity);
    if (!Number.isFinite(quantity)) return [];
    return [{ colorName: String(entry.colorName ?? entry.colour ?? entry.color ?? ""), sizeLabel: String(entry.sizeLabel ?? entry.size ?? ""), quantity: Math.max(0, Math.round(quantity)) }];
  });
  if (typeof record.priceKes === "string") record.priceKes = Number(record.priceKes);
  if (typeof record.priceKes !== "number" || !(record.priceKes > 0)) delete record.priceKes;
  if (typeof record.compareAtKes === "string") record.compareAtKes = Number(record.compareAtKes);
  if (typeof record.compareAtKes !== "number" || !(record.compareAtKes > 0)) delete record.compareAtKes;
  if (typeof record.membersOnly !== "boolean") delete record.membersOnly;
  const badge = String(record.badge ?? "").trim().toLowerCase();
  record.badge = badge === "new" || badge === "sale" || badge === "rare" ? badge : "";
  if (typeof record.kids !== "boolean") delete record.kids;
  if (record.gender !== "men" && record.gender !== "women" && record.gender !== "unisex") delete record.gender;
  if (record.details && typeof record.details === "object" && !Array.isArray(record.details)) {
    const clean: Record<string, string> = {};
    for (const [key, value] of Object.entries(record.details as Record<string, unknown>)) {
      if (typeof value === "string") clean[key] = value.trim().slice(0, 2000);
      else if (typeof value === "number" && Number.isFinite(value)) clean[key] = String(value).slice(0, 2000);
    }
    record.details = clean;
  } else {
    record.details = {};
  }
  if (record.socialCaptions && typeof record.socialCaptions === "object" && !Array.isArray(record.socialCaptions)) {
    const cleanCaptions: Partial<Record<SocialPlatform, string>> = {};
    const rawCaptions = record.socialCaptions as Record<string, unknown>;
    for (const platform of SOCIAL_PLATFORM_IDS) {
      const value = rawCaptions[platform];
      if (typeof value === "string" && value.trim()) {
        cleanCaptions[platform] = cleanGeneratedCaption(platform, value);
      } else if (value && typeof value === "object" && "text" in value && typeof (value as { text?: unknown }).text === "string") {
        const text = (value as { text: string }).text;
        if (text.trim()) cleanCaptions[platform] = cleanGeneratedCaption(platform, text);
      }
    }
    record.socialCaptions = cleanCaptions;
  } else {
    record.socialCaptions = {};
  }
  const limits: Record<string, number> = { name: 160, subtitle: 160, description: 4000, category: 80, seoTitle: 160, seoDescription: 300, marketing: 2000, barcode: 80, weight: 40, sku: 80 };
  for (const [key, limit] of Object.entries(limits)) {
    if (typeof record[key] === "string") record[key] = record[key].trim().slice(0, limit);
  }
  if (!record.name && record.product && typeof record.product === "object") return coerceModel(record.product);
  return record;
}

export function draftFromModel(raw: unknown, seller: SellerInput, industry = "apparel"): CommerceDraft {
  const rules = variantRules(industry, seller.attributes);
  const assignments = readAssignments(raw);
  const parsed = modelSchema.safeParse(coerceModel(raw));
  const model = parsed.success
    ? parsed.data
    : {
        name: "",
        subtitle: "",
        description: "",
        category: "",
        gender: "unisex" as const,
        kids: false,
        departments: [],
        tags: [],
        colours: [],
        sizes: [],
        stock: [],
        priceKes: null,
        compareAtKes: null,
        membersOnly: false,
        badge: "",
        seoTitle: "",
        seoDescription: "",
        marketing: "",
        socialCaptions: {},
        details: {},
        barcode: "",
        weight: "",
        sku: "",
      };
  const rawRecord = raw && typeof raw === "object" ? (raw as Record<string, unknown>) : {};
  const supplied = seller.variations.filter((section) => section.id || section.colour.trim() || section.sizes.some((row) => row.size.trim() || row.quantity != null));
  const ownedVariations = scopeVariations(supplied, rules);
  const providedPrice = seller.priceKes != null;
  const modelPrice = typeof model.priceKes === "number" && model.priceKes > 0 ? model.priceKes : null;
  const priceKes = providedPrice ? seller.priceKes : modelPrice;
  const providedSizes = rules.size && (ownedVariations.length > 0 ? ownedVariations.some((section) => section.sizes.some((row) => row.size.trim())) : seller.sizes.length > 0);
  const providedColours = rules.colour && (ownedVariations.length > 0 ? ownedVariations.some((section) => section.colour.trim()) : seller.colours.length > 0);
  const sizes = rules.size && providedSizes
    ? (ownedVariations.length > 0 ? [...new Set(ownedVariations.flatMap((section) => section.sizes.map((row) => row.size).filter(Boolean)))] : seller.sizes)
    : [];
  const groupedColours = rules.colour ? resolveCommerceColours(ownedVariations, model.colours) : [];
  const hasColourGroups = rules.colour && ownedVariations.some((section) => section.id);
  const colourSource = !rules.colour
    ? []
    : hasColourGroups
    ? groupedColours
    : providedColours
    ? (ownedVariations.length > 0 ? ownedVariations.filter((section) => section.colour.trim()) : seller.colours.map((name) => ({ colour: name }))).map((section) => {
        const name = "colour" in section ? section.colour : "";
        const match = model.colours.find((colour) => colour.name.toLowerCase() === name.toLowerCase());
        return { name, hex: normalizeHex(match?.hex ?? "") ?? "#111111" };
      })
    : (seller.colours.length >= 2 ? model.colours : model.colours.slice(0, 1)).flatMap((colour) => {
        const hex = normalizeHex(colour.hex);
        return colour.name ? [{ name: colour.name, hex: hex ?? "#111111" }] : [];
      });
  const colours: CommerceDraft["colours"] = colourSource.length > 0 ? colourSource : [];
  const colourNameById = new Map(colours.flatMap((colour) => (colour.id ? [[colour.id, colour.name] as const] : [])));
  const providedStock = ownedVariations.some((section) => section.sizes.some((row) => row.quantity != null)) || seller.stockQuantity != null;
  let providedRows: CommerceDraft["stock"] = [];
  if (providedStock && ownedVariations.length > 0) {
    providedRows = ownedVariations.flatMap((section) =>
      section.sizes.filter((row) => row.size.trim() || row.quantity != null).map((row) => ({
        colorName: (section.id && colourNameById.get(section.id)) || section.colour,
        sizeLabel: row.size,
        quantity: row.quantity ?? 1,
      })),
    );
  } else if (providedStock) {
    const names = colours.length > 0 ? colours.map((colour) => colour.name) : [""];
    const labels = sizes.length > 0 ? sizes : [""];
    providedRows = names.flatMap((colorName) => labels.map((sizeLabel) => ({ colorName, sizeLabel, quantity: seller.stockQuantity ?? 1 })));
  }
  const scopedRows = providedRows.map((row) => ({
    colorName: rules.colour ? row.colorName : "",
    sizeLabel: rules.size ? row.sizeLabel : "",
    quantity: row.quantity,
  }));
  const rowsByKey = new Map<string, CommerceDraft["stock"][number]>();
  for (const row of scopedRows) {
    const key = `${row.colorName.trim().toLowerCase()}|${row.sizeLabel.trim().toLowerCase()}`;
    const previous = rowsByKey.get(key);
    if (!previous || previous.quantity <= 0) rowsByKey.set(key, row);
  }
  const stock = alignDefaultStock(colours, sizes, providedStock ? [...rowsByKey.values()] : defaultStock(colours, sizes));
  const departments = assignments.slice(0, 5);
  const providedSku = seller.sku.trim().length > 0;
  const rawModelDetails = sanitizeDetailsForIndustry(model.details, industry, { excludeMerchantOnly: true });
  const sellerDetails = sanitizeDetailsForIndustry(seller.details, industry);
  // Electronics: enrich specs only from a confidently identified model; otherwise leave ai_enriched specs blank.
  const modelDetails: Record<string, string> = { ...rawModelDetails };
  if (industry === "electronics-gadgets") {
    const confidentModel = Boolean(
      (sellerDetails.brand && sellerDetails.model) ||
      (sellerDetails.brand && modelDetails.model) ||
      (seller.photoIdentifiesProduct && modelDetails.brand && modelDetails.model),
    );
    if (!confidentModel) {
      for (const specKey of aiEnrichedDetailKeys(industry)) {
        delete modelDetails[specKey];
      }
    }
  }
  const details: Record<string, string> = { ...modelDetails, ...sellerDetails };
  const detailSources: Record<string, FieldSource> = {};
  for (const key of Object.keys(modelDetails)) detailSources[key] = "generated";
  for (const key of Object.keys(sellerDetails)) detailSources[key] = "provided";
  const hasSellerDetails = Object.keys(sellerDetails).length > 0;
  const hasAnyDetails = Object.keys(details).length > 0;
  const fields: Record<string, FieldSource> = {
    name: sourceFor("name", Boolean(text(model.name)), false),
    subtitle: sourceFor("subtitle", Boolean(text(model.subtitle)), false),
    description: sourceFor("description", Boolean(text(model.description)), false),
    deliveryReturns: "defaulted",
    priceKes: sourceFor("priceKes", priceKes != null && priceKes > 0, providedPrice),
    gender: typeof rawRecord.gender === "string" ? "generated" : "defaulted",
    kids: typeof rawRecord.kids === "boolean" ? "generated" : "defaulted",
    tags: model.tags.length > 0 ? "generated" : "missing",
    departments: departments.length > 0 ? "generated" : "missing",
    colours: rules.colour ? sourceFor("colours", colours.length > 0, providedColours) : "defaulted",
    sizes: rules.size ? sourceFor("sizes", sizes.length > 0, providedSizes) : "defaulted",
    stock: providedStock ? "provided" : "defaulted",
    badge: "missing",
    compareAtKes: "missing",
    membersOnly: "defaulted",
    sku: providedSku ? "provided" : "missing",
    barcode: "missing",
    weight: "missing",
    seoTitle: text(model.seoTitle).length > 0 ? "generated" : "missing",
    seoDescription: text(model.seoDescription).length > 0 ? "generated" : "missing",
    marketing: text(model.marketing).length > 0 ? "generated" : "missing",
    details: hasSellerDetails ? "provided" : hasAnyDetails ? "generated" : "missing",
  };
  const socialCaptions: SocialCaptions = {};
  for (const platform of SOCIAL_PLATFORM_IDS) {
    const captionText = model.socialCaptions?.[platform]?.trim();
    if (captionText) {
      socialCaptions[platform] = { text: cleanGeneratedCaption(platform, captionText), edited: false };
    }
  }
  const hasSocialCaptions = Object.keys(socialCaptions).length > 0;
  fields.socialCaptions = hasSocialCaptions ? "generated" : "missing";
  return {
    name: text(model.name),
    subtitle: text(model.subtitle),
    description: text(model.description),
    deliveryReturns: DEMO_DELIVERY_RETURNS,
    priceKes,
    compareAtKes: null,
    membersOnly: false,
    badge: "",
    gender: model.gender,
    kids: model.kids,
    tags: model.tags,
    departments,
    colours,
    sizes,
    stock,
    sku: providedSku ? seller.sku.trim() : "",
    barcode: "",
    weight: "",
    seoTitle: text(model.seoTitle),
    seoDescription: text(model.seoDescription),
    marketing: text(model.marketing),
    ...(hasSocialCaptions ? { socialCaptions } : { socialCaptions: {} }),
    details,
    ...(hasAnyDetails ? { detailSources } : {}),
    imageLinks: [],
    fields,
    attributes: { colour: rules.colour, size: rules.size },
  };
}

const COPY_KEYS = ["name", "subtitle", "description", "seoTitle", "seoDescription", "marketing", "socialCaptions", "badge", "tags", "gender", "kids", "membersOnly", "departments", "compareAtKes", "barcode", "weight", "priceKes", "colours", "sizes", "stock", "sku", "details"] as const;

function mergeColourRows(previous: CommerceDraft["colours"], incoming: CommerceDraft["colours"]) {
  const claimed = new Set<string>();
  return incoming.map((colour) => {
    const match = colour.id
      ? previous.find((row) => row.id === colour.id)
      : previous.find((row) => row.name.trim().toLowerCase() === colour.name.trim().toLowerCase() && !claimed.has(row.id ?? row.name));
    const key = match?.id ?? match?.name.trim().toLowerCase();
    if (!match || !key || claimed.has(key)) {
      if (colour.id) claimed.add(colour.id);
      return colour;
    }
    claimed.add(key);
    return { ...colour, id: colour.id ?? match.id, hex: colour.hex || match.hex };
  });
}

function isConfirmedSource(source: FieldSource | undefined) {
  return source === "provided" || source === "edited" || source === "approved";
}

export function mergeGeneratedDraft(
  previous: CommerceDraft,
  next: CommerceDraft,
  scope: string,
  keys: string[],
  industry?: string,
  options?: { overwriteCaptions?: boolean },
) {
  const requested = scope === "all" ? [...COPY_KEYS] : scope === "selected" ? keys : [scope === "description" ? "description" : scope];
  const draft: CommerceDraft = { ...previous, fields: { ...previous.fields } };
  const record = draft as unknown as Record<string, unknown>;
  const incoming = next as unknown as Record<string, unknown>;
  const merchantOnlyKeys = new Set(
    industry
      ? sellerOnlyDetailKeys(industry)
      : ["condition", "spf", "ingredients", "expiry", "warranty", "dimensions", "weight", "capacity", "quantityPerPack", "numberOfPieces", "contents", "volume", "storageCapacity"],
  );
  const sellerOnlyCore = new Set<string>(SELLER_ONLY_CORE_KEYS);
  for (const key of requested) {
    if (!(key in next) || fieldLocked(previous, key)) continue;
    // Never overwrite or erase seller-only core fields with AI output/retries.
    if (sellerOnlyCore.has(key)) {
      const prevVal = (previous as unknown as Record<string, unknown>)[key];
      const hasPrev =
        typeof prevVal === "string"
          ? prevVal.trim().length > 0
          : typeof prevVal === "number"
          ? Number.isFinite(prevVal)
          : Array.isArray(prevVal)
          ? prevVal.length > 0
          : prevVal != null;
      if (hasPrev || isConfirmedSource(previous.fields[key])) continue;
      if (next.fields[key] !== "provided") continue;
    }
    if (key === "details") {
      const prevDetails = previous.details ?? {};
      const nextDetails = next.details ?? {};
      const prevSources = previous.detailSources ?? {};
      const nextSources = next.detailSources ?? {};
      const mergedDetails: Record<string, string> = {};
      const mergedSources: Record<string, FieldSource> = {};
      const allKeys = new Set([...Object.keys(prevDetails), ...Object.keys(nextDetails)]);
      for (const detailKey of allKeys) {
        const prevVal = (prevDetails[detailKey] ?? "").trim();
        const nextVal = (nextDetails[detailKey] ?? "").trim();
        const prevDetailSource = prevSources[detailKey] ?? (prevVal ? previous.fields.details : undefined);
        const isMerchantOnly = merchantOnlyKeys.has(detailKey);
        const keepConfirmed = Boolean(prevVal) && (isConfirmedSource(prevDetailSource) || isMerchantOnly);
        if (keepConfirmed) {
          mergedDetails[detailKey] = prevVal;
          mergedSources[detailKey] = prevDetailSource ?? "provided";
        } else if (nextVal && nextSources[detailKey] === "provided") {
          mergedDetails[detailKey] = nextVal;
          mergedSources[detailKey] = "provided";
        } else if (nextVal && !isMerchantOnly) {
          mergedDetails[detailKey] = nextVal;
          mergedSources[detailKey] = "generated";
        } else if (prevVal && (scope === "all" || !nextVal)) {
          mergedDetails[detailKey] = prevVal;
          if (prevDetailSource) mergedSources[detailKey] = prevDetailSource;
        }
      }
      draft.details = mergedDetails;
      draft.detailSources = mergedSources;
      const sourceList = Object.values(mergedSources);
      draft.fields.details = sourceList.some(isConfirmedSource)
        ? (sourceList.includes("edited") ? "edited" : sourceList.includes("approved") ? "approved" : "provided")
        : Object.keys(mergedDetails).length > 0
        ? "generated"
        : "missing";
      continue;
    }
    if (key === "socialCaptions") {
      const incomingCaptions: Partial<Record<SocialPlatform, string>> = {};
      for (const platform of SOCIAL_PLATFORM_IDS) {
        const entry = next.socialCaptions?.[platform];
        if (entry?.text?.trim()) incomingCaptions[platform] = entry.text;
      }
      const merged = mergeSocialCaptionsWithoutOverwrite(previous.socialCaptions, incomingCaptions, {
        overwriteEdited: options?.overwriteCaptions === true,
      });
      draft.socialCaptions = merged;
      const hasAny = SOCIAL_PLATFORM_IDS.some((platform) => Boolean(merged[platform]?.text?.trim()));
      const hasEdited = SOCIAL_PLATFORM_IDS.some((platform) => Boolean(merged[platform]?.edited && merged[platform]?.text?.trim()));
      draft.fields.socialCaptions = hasEdited ? "edited" : hasAny ? "generated" : "missing";
      continue;
    }
    // Never erase an existing price with null on retry/regeneration.
    if (key === "priceKes" && previous.priceKes != null && next.priceKes == null) continue;
    // On full regeneration, protect any field the merchant already provided, edited, or approved.
    if (scope === "all" && isConfirmedSource(previous.fields[key])) continue;
    record[key] = key === "colours" ? mergeColourRows(previous.colours, next.colours) : incoming[key];
    const source = next.fields[key];
    draft.fields[key] = source === "provided" ? "generated" : (source ?? "generated");
    if (next.attributes && (scope === "all" || requested.some((item) => item === "colours" || item === "sizes" || item === "stock"))) {
      draft.attributes = next.attributes;
    }
  }
  if (draft.colours !== previous.colours && draft.stock === previous.stock) {
    const rename = new Map<string, string>();
    for (const nextColour of draft.colours) {
      const oldColour = nextColour.id
        ? previous.colours.find((item) => item.id === nextColour.id)
        : undefined;
      const oldName = oldColour?.name.trim() ?? "";
      const newName = nextColour.name.trim();
      if (oldName && newName && oldName.toLowerCase() !== newName.toLowerCase()) {
        rename.set(oldName.toLowerCase(), newName);
      }
    }
    if (
      rename.size === 0 &&
      previous.colours.length === 1 &&
      draft.colours.length === 1 &&
      (!previous.colours[0]?.id || !draft.colours[0]?.id || previous.colours[0].id === draft.colours[0].id)
    ) {
      const oldName = previous.colours[0]?.name.trim() ?? "";
      const newName = draft.colours[0]?.name.trim() ?? "";
      if (oldName && newName && oldName.toLowerCase() !== newName.toLowerCase()) {
        rename.set(oldName.toLowerCase(), newName);
      }
    }
    if (rename.size > 0) {
      draft.stock = draft.stock.map((row) => {
        const mapped = rename.get(row.colorName.trim().toLowerCase());
        return mapped ? { ...row, colorName: mapped } : row;
      });
    }
  }
  return draft;
}

export function extractModelJson(raw: string) {
  const trimmed = raw.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) return {};
  try {
    return JSON.parse(trimmed.slice(start, end + 1)) as unknown;
  } catch {
    return {};
  }
}

const OPTIONAL_FIELDS = new Set(["badge", "compareAtKes", "membersOnly", "barcode", "weight", "sku", "seoTitle", "seoDescription", "marketing", "socialCaptions", "tags", "deliveryReturns", "gender", "kids", "details"]);

/**
 * Builds the complete colour × size stock payload expected by `productInputSchema`
 * while preserving per-colour sizes (unavailable cross-colour pairs are marked `hidden: true`).
 */
export function buildPublishVariants(
  draft: Pick<CommerceDraft, "colours" | "sizes" | "stock">,
  rules: { colour: boolean; size: boolean },
) {
  const colours = rules.colour
    ? draft.colours.filter((colour) => colour.name.trim()).map((colour) => ({ ...colour, name: colour.name.trim() }))
    : [];
  const fallbackSizes = rules.size ? draft.sizes.map((size) => size.trim()).filter(Boolean) : [];
  const sizesForColourName = (name: string) => {
    if (!rules.size) return [""];
    const key = name.trim().toLowerCase();
    const rows = draft.stock.filter((row) => row.colorName.trim().toLowerCase() === key);
    const labels = [...new Set(rows.map((row) => row.sizeLabel.trim()).filter(Boolean))];
    if (labels.length > 0) return labels;
    if (rows.some((row) => !row.sizeLabel.trim())) return [""];
    return fallbackSizes;
  };
  const variantColours = rules.colour ? colours : [{ name: "", hex: "#111111" }];
  const unionSizes = rules.size
    ? [...new Set(variantColours.flatMap((colour) => sizesForColourName(colour.name)).filter(Boolean))]
    : [];
  const sizes = rules.size ? (unionSizes.length > 0 ? unionSizes : fallbackSizes) : [];
  const stockSizeKeys = sizes.length > 0 ? sizes : [""];
  const stock = variantColours.flatMap((colour) => {
    const colorKey = colour.name.trim().toLowerCase();
    const owned = new Set(sizesForColourName(colour.name).map((label) => label.trim().toLowerCase()));
    return stockSizeKeys.map((size) => {
      const sizeKey = size.trim().toLowerCase();
      if (rules.size && sizes.length > 0 && !owned.has(sizeKey)) {
        return { colourName: colour.name, sizeLabel: size, quantity: 0, hidden: true };
      }
      const exact = draft.stock.find(
        (item) => item.colorName.trim().toLowerCase() === colorKey && item.sizeLabel.trim().toLowerCase() === sizeKey,
      );
      let quantity = exact?.quantity;
      if (quantity === undefined && !rules.size) {
        const matchingRows = draft.stock.filter((item) => item.colorName.trim().toLowerCase() === colorKey);
        if (matchingRows.length > 0) {
          quantity = matchingRows.reduce((total, item) => total + item.quantity, 0);
        }
      }
      return { colourName: colour.name, sizeLabel: size, quantity: quantity ?? 0, hidden: false };
    });
  });
  return { colours, fallbackSizes, variantColours, unionSizes, sizes, stock, sizesForColourName };
}

export function stockIsSellable(
  draft: Pick<CommerceDraft, "colours" | "sizes" | "stock">,
  rules: { colour: boolean; size: boolean } = { colour: true, size: true },
) {
  const colours = rules.colour ? draft.colours.filter((colour) => colour.name.trim()) : [];
  if (rules.colour && colours.length === 0) return false;
  const colourKeys = colours.length > 0 ? colours.map((colour) => colour.name.trim()) : [""];
  return colourKeys.every((colour) => {
    const colorKey = colour.toLowerCase();
    if (!rules.size) {
      const exact = draft.stock.find(
        (item) => item.colorName.trim().toLowerCase() === colorKey && item.sizeLabel.trim() === "",
      );
      if (exact) return exact.quantity > 0;
      const matchingRows = draft.stock.filter((item) => item.colorName.trim().toLowerCase() === colorKey);
      return matchingRows.length > 0 && matchingRows.reduce((total, item) => total + item.quantity, 0) > 0;
    }
    const labels = sizesForColour(draft.stock, colour, draft.sizes);
    const sizeKeys = labels.length > 0 ? labels : [""];
    if (!sizeKeys.some((size) => size.trim())) return false;
    return sizeKeys.every((size) => {
      const sizeKey = size.trim().toLowerCase();
      const row = draft.stock.find(
        (item) => item.colorName.trim().toLowerCase() === colorKey && item.sizeLabel.trim().toLowerCase() === sizeKey,
      );
      return Boolean(row && row.quantity > 0);
    });
  });
}

export function draftNeedsAttention(draft: CommerceDraft, rules: { colour: boolean; size: boolean } = { colour: true, size: true }) {
  const optional = new Set(OPTIONAL_FIELDS);
  if (!rules.colour) optional.add("colours");
  if (!rules.size) optional.add("sizes");
  return Object.entries(draft.fields).some(([key, source]) => !optional.has(key) && (source === "verify" || source === "missing"));
}

export function approveField(draft: CommerceDraft, key: string): CommerceDraft {
  if (draft.fields[key] !== "verify") return draft;
  return { ...draft, fields: { ...draft.fields, [key]: "approved" } };
}

export function productSlotMessage(plan: string, active: number) {
  const cap = productCap(plan);
  const name = planOffer(plan).name;
  if (cap == null) return "Unlimited products.";
  const left = Math.max(0, cap - Math.max(0, active));
  if (left === 0) return `You have no product slots left on the ${name} plan.`;
  return `You can add ${left} more product${left === 1 ? "" : "s"}.`;
}

export function slotsLeft(plan: string, active: number) {
  const cap = productCap(plan);
  if (cap == null) return null;
  return Math.max(0, cap - Math.max(0, active));
}
