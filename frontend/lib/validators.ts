import { z } from "zod";
import { GENDERS } from "@/lib/types";
import { normalizeGbPhone, normalizeKePhone } from "@/lib/phone";
import { COUNTRIES, INDUSTRIES, variantLabels, variantRules } from "@/lib/industries";
import { validateDetailValue } from "@/lib/commerce/draft";
import { isValidStoreSlug, MAX_PRODUCT_IMAGES } from "@/lib/stores";
import { serviceMetaSchema } from "@/lib/services";
import { socialCaptionsSchema } from "@/lib/social-captions";
import { isValidDateYmd, isValidTimeZone, WEEKDAY_KEYS } from "@/lib/delivery-estimate";
import { safeWebUrl } from "@/lib/web-url";

export const bagLineSchema = z.object({
  productId: z.string().min(1),
  size: z.string().trim().min(1).max(40).nullable(),
  color: z.string().trim().min(1).max(40).nullable(),
  quantity: z.number().int().min(1).max(10),
});

export const checkoutSchema = z
  .object({
    storeSlug: z.string().trim().min(2).max(40),
    items: z.array(bagLineSchema).min(1).max(30),
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(200),
    phone: z.string().trim().min(8).max(20),
    fulfillment: z.enum(["delivery", "pickup", "details", "mtaani"]),
    area: z.string().trim().max(200).optional().default(""),
    county: z.string().trim().max(120).optional().default(""),
    town: z.string().trim().max(120).optional().default(""),
    postcode: z.string().trim().max(32).optional().default(""),
    street: z.string().trim().max(200).optional().default(""),
    building: z.string().trim().max(160).optional().default(""),
    instructions: z.string().trim().max(300).optional().default(""),
    note: z.string().trim().max(300).optional().default(""),
    deliveryProvider: z.string().trim().max(80).optional().default(""),
    deliveryService: z.string().trim().max(120).optional().default(""),
    pickupLocationId: z.string().trim().max(80).optional().default(""),
    pickupPointId: z.string().trim().max(80).optional().default(""),
    lat: z.number().finite().min(-90).max(90).nullable().optional(),
    lng: z.number().finite().min(-180).max(180).nullable().optional(),
    idempotencyKey: z.string().trim().max(80).optional().default(""),
  })
  .superRefine((value, context) => {
    if (value.fulfillment === "delivery" || value.fulfillment === "details") {
      if (!value.area) context.addIssue({ code: "custom", path: ["area"], message: "Area or estate is required" });
      if (!value.street) context.addIssue({ code: "custom", path: ["street"], message: "Street or building is required" });
    }
    if (value.fulfillment === "mtaani") {
      if (!value.pickupPointId && !value.pickupLocationId) {
        context.addIssue({ code: "custom", path: ["pickupPointId"], message: "Choose a Pickup Mtaani point" });
      }
    }
    const hasLat = value.lat !== undefined && value.lat !== null;
    const hasLng = value.lng !== undefined && value.lng !== null;
    if (hasLat !== hasLng) {
      context.addIssue({ code: "custom", path: ["lat"], message: "Provide both latitude and longitude" });
    }
    if (!normalizeKePhone(value.phone) && !normalizeGbPhone(value.phone)) {
      context.addIssue({ code: "custom", path: ["phone"], message: "Enter a valid phone number" });
    }
  });

export const productInputSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(160),
  subtitle: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(4000),
  deliveryReturns: z.string().trim().min(1).max(4000),
  priceKes: z.number().min(0).max(10_000_000),
  compareAtKes: z.number().positive().max(10_000_000).nullable(),
  membersOnly: z.boolean(),
  badge: z.string().trim().max(40).nullable(),
  gender: z.enum(GENDERS),
  kids: z.boolean(),
  active: z.boolean(),
  tags: z.array(z.string().trim().min(1).max(40)).max(20).default([]),
  sku: z.string().trim().max(80).optional(),
  barcode: z.string().trim().max(80).optional(),
  weight: z.string().trim().max(40).optional(),
  weightKg: z.number().finite().positive("Weight must be greater than 0").max(1000, "Weight is too high").nullable().optional(),
  lengthCm: z.number().finite().positive("Length must be greater than 0").max(1000, "Length is too high").nullable().optional(),
  widthCm: z.number().finite().positive("Width must be greater than 0").max(1000, "Width is too high").nullable().optional(),
  heightCm: z.number().finite().positive("Height must be greater than 0").max(1000, "Height is too high").nullable().optional(),
  shippingCategory: z.string().trim().max(60).nullable().optional(),
  seoTitle: z.string().trim().max(160).optional(),
  seoDescription: z.string().trim().max(320).optional(),
  marketing: z.string().trim().max(2000).optional(),
  socialCaptions: socialCaptionsSchema.optional(),
  details: z.record(z.string().trim().max(2000)).optional(),
  listingKind: z.enum(["product", "service"]).default("product"),
  serviceMeta: serviceMetaSchema.optional(),
  industry: z.string().trim().optional(),
  variantAttributes: z.object({ colour: z.boolean(), size: z.boolean() }).optional(),
  departments: z
    .array(
      z.object({
        department: z.string().trim().min(1).max(40),
        category: z.string().trim().min(1).max(80),
      }),
    )
    .min(1),
  colors: z
    .array(
      z.object({
        name: z.string().trim().min(1).max(40),
        hex: z.string().trim().regex(/^#([0-9a-fA-F]{6})$/, "Use a hex colour like #111111"),
      }),
    )
    .min(0),
  sizes: z.array(
    z.object({
      label: z.string().trim().min(1).max(40),
    }),
  ),
  stock: z
    .array(
        z.object({
          colorName: z.string().trim().max(40).default(""),
          sizeLabel: z.string().trim().max(40).default(""),
          quantity: z.number().int().min(0).max(100_000),
          hidden: z.boolean().optional().default(false),
          weightKg: z.number().finite().positive().max(1000).nullable().optional(),
          lengthCm: z.number().finite().positive().max(1000).nullable().optional(),
          widthCm: z.number().finite().positive().max(1000).nullable().optional(),
          heightCm: z.number().finite().positive().max(1000).nullable().optional(),
          shippingCategory: z.string().trim().max(60).nullable().optional(),
        }),
    )
    .max(400),
  images: z
    .array(
      z.object({
        image: z.string().trim().min(1).max(500),
        alt: z.string().trim().max(160).default(""),
        colorName: z.string().trim().max(40).nullable(),
      }),
    )
    .min(0),
})
  .superRefine((value, context) => {
    if (value.listingKind === "service") return;
    const industry = value.industry || "apparel";
    const inferred = value.colors.length > 0 || value.sizes.length > 0
    ? { colour: value.colors.length > 0, size: value.sizes.length > 0 }
    : undefined;
    const rules = variantRules(industry, value.variantAttributes ?? inferred);
    const labels = variantLabels(industry);
    if (value.priceKes <= 0) {
      context.addIssue({ code: "custom", path: ["priceKes"], message: "Enter a price" });
    }
    if (rules.colour && value.colors.length < 1) {
      context.addIssue({ code: "custom", path: ["colors"], message: `Add a ${labels.colour.toLowerCase()}` });
    }
    if (rules.size && value.sizes.length < 1) {
      context.addIssue({ code: "custom", path: ["sizes"], message: `Add a ${labels.size.toLowerCase()}` });
    }
    if (value.images.length < 1) {
      context.addIssue({ code: "custom", path: ["images"], message: "Add a photo" });
    }
    const photosByColor = new Map<string, number>();
    for (const image of value.images) {
      const colorName = (image.colorName ?? "").trim().toLowerCase();
      photosByColor.set(colorName, (photosByColor.get(colorName) ?? 0) + 1);
    }
    for (const count of photosByColor.values()) {
      if (count > MAX_PRODUCT_IMAGES) {
        context.addIssue({ code: "custom", path: ["images"], message: "A colour can have at most 7 photos" });
        break;
      }
    }
    if (value.membersOnly) {
      if (value.compareAtKes == null) {
        context.addIssue({
          code: "custom",
          path: ["compareAtKes"],
          message: "Enter a compare-at price for members-only products",
        });
      } else if (value.compareAtKes <= value.priceKes) {
        context.addIssue({
          code: "custom",
          path: ["compareAtKes"],
          message: "Compare-at price must be higher than the set price",
        });
      }
    }
    const colorNames = value.colors.map((color) => color.name.trim().toLowerCase());
    const sizeLabels = value.sizes.map((size) => size.label.trim().toLowerCase());
    if (new Set(colorNames).size !== colorNames.length) {
      context.addIssue({ code: "custom", path: ["colors"], message: "Colour names must be unique" });
    }
    if (new Set(sizeLabels).size !== sizeLabels.length) {
      context.addIssue({ code: "custom", path: ["sizes"], message: "Size labels must be unique" });
    }
    if (value.details && typeof value.details === "object") {
      for (const [key, rawVal] of Object.entries(value.details)) {
        const message = validateDetailValue(key, rawVal, industry);
        if (message) {
          context.addIssue({ code: "custom", path: ["details", key], message });
        }
      }
    }
    const expectedColors = colorNames.length > 0 ? colorNames : [""];
    const expectedSizes = sizeLabels.length > 0 ? sizeLabels : [""];
    const stockKeys = new Set(
      value.stock.map((row) => `${row.colorName.trim().toLowerCase()}|${row.sizeLabel.trim().toLowerCase()}`),
    );
    for (const colorName of expectedColors) {
      for (const sizeLabel of expectedSizes) {
        if (!stockKeys.has(`${colorName}|${sizeLabel}`)) {
          context.addIssue({
            code: "custom",
            path: ["stock"],
            message: `Enter a quantity for every ${labels.size.toLowerCase()} and ${labels.colour.toLowerCase()}`,
          });
          return;
        }
      }
    }
  });

export type CheckoutInput = z.infer<typeof checkoutSchema>;
export type ProductInput = z.infer<typeof productInputSchema>;

export const memberSignupSchema = z.object({
  storeSlug: z.string().trim().min(2).max(40),
  fullName: z.string().trim().min(2, "Enter your full name").max(120),
  email: z.string().trim().email("Enter a valid email address").max(200),
  password: z.string().min(8, "Use at least 8 characters").max(200),
  remember: z.boolean().optional().default(false),
});

export const memberLoginSchema = z.object({
  storeSlug: z.string().trim().min(2).max(40),
  email: z.string().trim().email("Enter a valid email address").max(200),
  password: z.string().min(1, "Enter your password").max(200),
  remember: z.boolean().optional().default(false),
});

const profileFields = {
  storeId: z.string().min(1),
  companyName: z.string().trim().min(1, "Company name: enter a name").max(80, "Company name: use at most 80 characters"),
  logo: z.string().trim().max(500).default(""),
  description: z.string().trim().max(500, "Description: use at most 500 characters"),
  socialUrl: z.string().trim().max(500),
  facebookPageLink: z.string().trim().max(500).default(""),
  pickupAddress: z.string().trim().max(400, "Pickup address: use at most 400 characters").default(""),
  password: z.string().min(8, "Password: use at least 8 characters").max(200).optional().or(z.literal("")),
  phone: z.string().trim().max(30, "Phone: use at most 30 characters").default(""),
  email: z.string().trim().max(200).default(""),
  location: z.string().trim().max(200, "Location: use at most 200 characters").default(""),
  locationUrl: z.string().trim().max(500).default(""),
  hoursDays: z.string().trim().max(80, "Working days: use at most 80 characters").default("mon,tue,wed,thu,fri,sat"),
  hoursOpen: z.string().trim().regex(/^\d{2}:\d{2}$/, "Opens: use a time such as 09:00").default("09:00"),
  hoursClose: z.string().trim().regex(/^\d{2}:\d{2}$/, "Closes: use a time such as 18:00").default("18:00"),
};

const paymentFields = {
  storeId: z.string().min(1),
  deliveryFeeKes: z.number().min(0, "Delivery fee: enter 0 or more").max(100_000, "Delivery fee: that amount is too high"),
  freeDeliveryThresholdKes: z.number().min(0, "Free delivery from: enter 0 or more").max(10_000_000, "Free delivery from: that amount is too high"),
  pickupEnabled: z.boolean().default(false),
  deliveryEnabled: z.boolean().default(false),
  mtaaniAccount: z.string().trim().max(120).default(""),
  mpesaShortcode: z.string().trim().max(20, "Till or paybill number: use at most 20 characters").default(""),
  mpesaPasskey: z.string().trim().max(200).default(""),
  mpesaConsumerKey: z.string().trim().max(200).default(""),
  mpesaConsumerSecret: z.string().trim().max(200).default(""),
  stripePublishableKey: z.string().trim().max(200).default(""),
  stripeSecretKey: z.string().trim().max(200).default(""),
};

function isFacebookUrl(value: string) {
  const safe = safeWebUrl(value);
  if (!safe) return false;
  try {
    const host = new URL(safe).hostname.toLowerCase();
    return host === "facebook.com" || host.endsWith(".facebook.com") || host === "fb.com" || host.endsWith(".fb.com");
  } catch {
    return false;
  }
}

function refineProfile(value: { socialUrl: string; facebookPageLink?: string; locationUrl: string; email: string }, context: z.RefinementCtx) {
  if (value.socialUrl && !safeWebUrl(value.socialUrl)) {
    context.addIssue({ code: "custom", path: ["socialUrl"], message: "Social page: enter a web address" });
  }
  if (value.facebookPageLink && !isFacebookUrl(value.facebookPageLink)) {
    context.addIssue({ code: "custom", path: ["facebookPageLink"], message: "Facebook page link: enter a facebook.com link" });
  }
  if (value.locationUrl && !safeWebUrl(value.locationUrl)) {
    context.addIssue({ code: "custom", path: ["locationUrl"], message: "Google Maps link: enter a link" });
  }
  if (value.email && !z.string().email().safeParse(value.email).success) {
    context.addIssue({ code: "custom", path: ["email"], message: "Email: enter a valid email address" });
  }
}

export const profileSettingsSchema = z.object(profileFields).superRefine(refineProfile);

export const paymentSettingsSchema = z.object(paymentFields);

export const deliveryEstimateSettingsSchema = z
  .object({
    storeId: z.string().min(1),
    dispatchTown: z.string().trim().max(120, "Dispatch town: use at most 120 characters").default(""),
    dispatchCounty: z.string().trim().max(120, "Dispatch county/region: use at most 120 characters").default(""),
    timezone: z.string().trim().max(80, "Timezone: use a valid IANA timezone").default(""),
    localMinDays: z.number().int().min(0, "Local min days: enter 0 or more").max(365),
    localMaxDays: z.number().int().min(0, "Local max days: enter 0 or more").max(365),
    majorMinDays: z.number().int().min(0, "Major town min days: enter 0 or more").max(365),
    majorMaxDays: z.number().int().min(0, "Major town max days: enter 0 or more").max(365),
    remoteMinDays: z.number().int().min(0, "Remote min days: enter 0 or more").max(365),
    remoteMaxDays: z.number().int().min(0, "Remote max days: enter 0 or more").max(365),
    cutoffTime: z.string().trim().regex(/^([01]\d|2[0-3]):([0-5]\d)$/, "Cut-off time: use HH:MM (24-hour)").default("14:00"),
    dispatchDays: z.array(z.enum(WEEKDAY_KEYS)).default([]),
    holidays: z.array(z.string().trim()).max(200, "Holidays: add at most 200 dates").default([]),
    majorTowns: z.array(z.string().trim().min(1).max(120)).max(500, "Major towns: add at most 500 towns").default([]),
  })
  .superRefine((value, context) => {
    if (!value.dispatchTown) return; // empty dispatch town clears config (unconfigured)
    if (!value.timezone || !isValidTimeZone(value.timezone)) {
      context.addIssue({ code: "custom", path: ["timezone"], message: "Timezone: enter a valid IANA timezone" });
    }
    if (value.localMaxDays < value.localMinDays) {
      context.addIssue({ code: "custom", path: ["localMaxDays"], message: "Local max days must be at least min days" });
    }
    if (value.majorMaxDays < value.majorMinDays) {
      context.addIssue({ code: "custom", path: ["majorMaxDays"], message: "Major town max days must be at least min days" });
    }
    if (value.remoteMaxDays < value.remoteMinDays) {
      context.addIssue({ code: "custom", path: ["remoteMaxDays"], message: "Remote max days must be at least min days" });
    }
    if (value.dispatchDays.length === 0) {
      context.addIssue({ code: "custom", path: ["dispatchDays"], message: "Dispatch days: choose at least one day" });
    }
    const invalidHoliday = value.holidays.find((date) => date && !isValidDateYmd(date));
    if (invalidHoliday) {
      context.addIssue({ code: "custom", path: ["holidays"], message: `Holidays: invalid date "${invalidHoliday}" (use YYYY-MM-DD)` });
    }
  });

export const deliveryProviderSettingSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    enabled: z.boolean(),
    fee: z.number().finite().min(0, "Provider fee cannot be negative").max(1_000_000),
    minDays: z.number().int().min(0, "Min days cannot be negative").max(365),
    maxDays: z.number().int().min(0, "Max days cannot be negative").max(365),
    zones: z.array(z.enum(["local", "major", "remote"])).max(3).default([]),
    displayOrder: z.number().int().min(0).max(1000).default(0),
    instructions: z.string().trim().max(300).optional().default(""),
  })
  .superRefine((value, context) => {
    if (value.minDays > value.maxDays) {
      context.addIssue({ code: "custom", path: ["maxDays"], message: `${value.id}: max days must be at least min days` });
    }
  });

export const mtaaniPointSettingSchema = z
  .object({
    id: z.string().trim().min(1).max(80),
    name: z.string().trim().min(1, "Point name is required").max(120),
    town: z.string().trim().min(1, "Point town is required").max(100),
    county: z.string().trim().max(100).optional().default(""),
    address: z.string().trim().min(1, "Point address is required").max(240),
    landmark: z.string().trim().max(200).optional().default(""),
    lat: z.number().finite().min(-90).max(90).nullable().optional(),
    lng: z.number().finite().min(-180).max(180).nullable().optional(),
    contact: z.string().trim().max(80).optional().default(""),
    fee: z.number().finite().min(0, "Point fee cannot be negative").max(1_000_000),
    availabilityEstimate: z.string().trim().max(120).optional().default(""),
    active: z.boolean().default(true),
    displayOrder: z.number().int().min(0).max(1000).default(0),
  })
  .superRefine((value, context) => {
    const hasLat = value.lat !== undefined && value.lat !== null;
    const hasLng = value.lng !== undefined && value.lng !== null;
    if (hasLat !== hasLng) {
      context.addIssue({ code: "custom", path: ["lat"], message: `${value.name}: enter both latitude and longitude or leave both blank` });
    }
  });

export const packagingPresetSchema = z.object({
  id: z.string().trim().min(1).max(80),
  name: z.string().trim().min(1, "Preset name is required").max(80),
  lengthCm: z.number().finite().positive("Preset length must be greater than 0").max(500),
  widthCm: z.number().finite().positive("Preset width must be greater than 0").max(500),
  heightCm: z.number().finite().positive("Preset height must be greater than 0").max(500),
  weightKg: z.number().finite().min(0, "Preset weight cannot be negative").max(100),
  isDefault: z.boolean().default(false),
});

export const deliveryCollectionSettingsSchema = z
  .object({
    storeId: z.string().min(1),
    deliveryEnabled: z.boolean(),
    pickupEnabled: z.boolean(),
    pickupAddress: z.string().trim().max(400).optional(),
    freeDeliveryThreshold: z.number().finite().min(0, "Free delivery threshold cannot be negative").max(10_000_000).optional(),
    vatInclusiveLabel: z.boolean().default(false),
    mtaaniEnabled: z.boolean().default(false),
    providers: z.array(deliveryProviderSettingSchema).max(20).default([]),
    mtaaniPoints: z.array(mtaaniPointSettingSchema).max(200).default([]),
    packagingPresets: z.array(packagingPresetSchema).max(30).optional(),
    defaultPackagingWeightKg: z.number().finite().min(0, "Packaging weight cannot be negative").max(100).nullable().optional(),
    handlingFee: z.number().finite().min(0, "Handling fee cannot be negative").max(100_000).optional(),
    vatRatePct: z.number().finite().min(0, "VAT rate cannot be negative").max(100, "VAT rate cannot exceed 100%").nullable().optional(),
  });

export const settingsInputSchema = z.object({
  ...profileFields,
  ...paymentFields,
  announcement: z.string().trim().min(1, "Announcement: write an announcement").max(2000, "Announcement: keep it under 2000 characters"),
}).superRefine((value, context) => {
  refineProfile(value, context);
  if (value.pickupEnabled && !value.pickupAddress) {
    context.addIssue({ code: "custom", path: ["pickupAddress"], message: "Pickup address: add a pickup address" });
  }
});

export const platformInputSchema = z.object({
  companyName: z.string().trim().min(1).max(80),
  logo: z.string().trim().min(1).max(500),
});

const storeFields = {
  slug: z.string().trim().min(2).max(40),
  companyName: z.string().trim().min(1).max(80),
  logo: z.string().trim().max(500).default(""),
  description: z.string().trim().max(500).default(""),
  socialUrl: z.string().trim().max(500).default(""),
  facebookPageLink: z.string().trim().max(500).default(""),
  announcement: z.string().trim().max(400).default(""),
  pickupAddress: z.string().trim().max(400).default(""),
  deliveryFeeKes: z.number().min(0).max(100_000).default(0),
  freeDeliveryThresholdKes: z.number().min(0).max(10_000_000).default(0),
  subscriptionStatus: z.enum(["trial", "active", "past_due", "cancelled"]).default("trial"),
  adminAccessEnabled: z.boolean().default(true),
  directoryVisible: z.boolean().default(true),
  plan: z.enum(["link", "growth", "custom"]).default("link"),
  phone: z.string().trim().max(30).default(""),
  email: z.string().trim().max(200).default(""),
  location: z.string().trim().max(200).default(""),
  hoursDays: z.string().trim().max(80).default("mon,tue,wed,thu,fri,sat"),
  hoursOpen: z.string().trim().default("09:00"),
  hoursClose: z.string().trim().default("18:00"),
  setupPaid: z.boolean().default(false),
  industry: z.enum(INDUSTRIES).default("apparel"),
  country: z.enum(COUNTRIES).default("KE"),
  instagramUserId: z.string().trim().max(200).default(""),
  instagramAccessToken: z.string().trim().max(500).default(""),
  facebookPageId: z.string().trim().max(120).default(""),
  facebookAccessToken: z.string().trim().max(500).default(""),
};

function refineStore(value: { slug?: string; socialUrl?: string; facebookPageLink?: string; password?: string }, context: z.RefinementCtx) {
  if (value.slug !== undefined && !isValidStoreSlug(value.slug)) {
    context.addIssue({ code: "custom", path: ["slug"], message: "Use a path of letters, numbers, hyphens, or underscores" });
  }
  if (value.socialUrl && !safeWebUrl(value.socialUrl)) {
    context.addIssue({ code: "custom", path: ["socialUrl"], message: "Enter a web address" });
  }
  if (value.facebookPageLink && !isFacebookUrl(value.facebookPageLink)) {
    context.addIssue({ code: "custom", path: ["facebookPageLink"], message: "Enter a facebook.com link" });
  }
}

export const storeCreateSchema = z
  .object({
    ...storeFields,
    password: z.string().min(8, "Use at least 8 characters").max(200),
  })
  .superRefine(refineStore);

export const storeUpdateSchema = z
  .object({
    id: z.string().min(1),
    ...z.object(storeFields).partial().shape,
    password: z.string().max(200).optional().or(z.literal("")),
  })
  .superRefine((value, context) => {
    refineStore(value, context);
    if (value.password && value.password.length < 8) {
      context.addIssue({ code: "custom", path: ["password"], message: "Use at least 8 characters" });
    }
  });

export const heroInputSchema = z.object({
  storeId: z.string().min(1),
  id: z.string().min(1),
  eyebrow: z.string().trim().max(120, "Eyebrow: use at most 120 characters").default(""),
  headline: z.string().trim().max(200, "Headline: use at most 200 characters").default(""),
  image: z.string().trim().min(1, "Background image: add an image").max(500),
  buttonLabel: z.string().trim().max(40, "Button: use at most 40 characters").default(""),
});

export const heroCreateSchema = z.object({
  storeId: z.string().min(1),
  department: z.string().trim().max(40).nullable(),
  eyebrow: z.string().trim().max(120, "Eyebrow: use at most 120 characters").default(""),
  headline: z.string().trim().max(200, "Headline: use at most 200 characters").default(""),
  image: z.string().trim().min(1, "Background image: add an image").max(500),
  buttonLabel: z.string().trim().max(40, "Button: use at most 40 characters").default(""),
});

export const departmentInputSchema = z.object({
  storeId: z.string().min(1),
  name: z.string().trim().min(1, "Main category: enter a name").max(40, "Main category: use at most 40 characters"),
  listing: z.enum(["product", "service"]).optional(),
});

export const categoryInputSchema = z.object({
  storeId: z.string().min(1),
  name: z.string().trim().min(1, "Category: enter a name").max(80, "Category: use at most 80 characters"),
  department: z.string().trim().min(1, "Category: choose a main category").max(40),
});
