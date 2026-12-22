import { z } from "zod";
import type { Industry } from "@/lib/industries";
import {
  buildSocialCaptionPromptRules,
  cleanGeneratedCaption,
  SOCIAL_PLATFORM_IDS,
  type SocialPlatform,
} from "@/lib/social-captions";

export const SERVICE_FIELD_TYPES = [
  "text",
  "multiline",
  "number",
  "boolean",
  "select",
  "multi-select",
] as const;

export type ServiceFieldType = (typeof SERVICE_FIELD_TYPES)[number];

export type ServiceAttributeDef = {
  id: string;
  key: string;
  label: string;
  type: ServiceFieldType;
  required: boolean;
  visible: boolean;
  order: number;
  options?: string[];
  placeholder?: string;
  helperText?: string;
  /** True when the merchant owns this field and AI must never populate or overwrite it. */
  merchantOnly?: boolean;
  builtIn?: boolean;
};

export type ServiceIntakeFieldDef = {
  id: string;
  key: string;
  label: string;
  type: ServiceFieldType;
  required: boolean;
  order: number;
  options?: string[];
  placeholder?: string;
};

export type ServiceMeta = {
  notes?: string;
  duration?: string;
  techniques?: string;
  preparation?: string;
  aftercare?: string;
  inclusions?: string;
  exclusions?: string;
  availability?: string;
  warranty?: string;
  sizesMeasurements?: string;
  includedMaterials?: string;
  policies?: string;
  /** Values for built-in and custom service attributes keyed by attribute key. */
  attributeValues?: Record<string, string | number | boolean | string[]>;
  /** Full ordered list of attribute definitions configured for this service (built-in overrides + custom). */
  attributes?: ServiceAttributeDef[];
  /** Merchant-configured intake fields for Step 1 of the 3-step booking flow. */
  intakeFields?: ServiceIntakeFieldDef[];
};

export type BookingStatus = "pending" | "accepted" | "rejected" | "cancelled" | "completed";

export type BookingIntakeAnswer = {
  key: string;
  label: string;
  value: string;
};

export type BookingMeta = {
  serviceId: string;
  serviceName: string;
  preferredDate: string;
  preferredTime: string;
  specialRequests: string;
  intakeAnswers: BookingIntakeAnswer[];
  bookingStatus: BookingStatus;
  estimateCents: number | null;
  currency: "KES" | "GBP";
  idempotencyKey?: string;
  decidedAt?: string;
};

export type ServiceDepartmentPreset = {
  id: string;
  name: string;
  listing: "service";
  categories: { id: string; name: string }[];
};

function makeServiceDepartment(id: string, name: string, categoryNames: string[]): ServiceDepartmentPreset {
  return {
    id,
    name,
    listing: "service",
    categories: categoryNames.map((categoryName) => ({
      id: `${id}-${categoryName.toLowerCase().replace(/&/g, "and").replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "")}`,
      name: categoryName,
    })),
  };
}

/**
 * Built-in service departments and sensible categories for all 5 industries.
 * Merchants may add store-only custom departments and categories on top of these.
 */
export const SERVICE_DEPARTMENT_PRESETS: Record<Industry, ServiceDepartmentPreset[]> = {
  "beauty-cosmetics": [
    makeServiceDepartment("beauty-service-nails", "Nail Services", [
      "Manicure",
      "Pedicure",
      "Gel",
      "Acrylic",
      "BIAB",
      "Extensions",
      "Nail Art",
      "Nail Repair",
      "Nail Care",
      "Nail Removal",
    ]),
    makeServiceDepartment("beauty-service-lashes-brows", "Lashes & Brows", [
      "Lashes",
      "Brows",
      "Lash Lift",
      "Brow Lamination",
    ]),
    makeServiceDepartment("beauty-service-makeup", "Makeup Services", [
      "Makeup",
      "Bridal Makeup",
      "Event Makeup",
    ]),
    makeServiceDepartment("beauty-service-skin-body", "Facials, Hair Removal & Massage", [
      "Facials",
      "Hair Removal",
      "Massage",
    ]),
    makeServiceDepartment("beauty-service-consultation", "Beauty Consultation", [
      "Consultation",
      "Colour Match Consultation",
    ]),
  ],
  apparel: [
    makeServiceDepartment("apparel-service-tailoring", "Tailoring & Alterations", [
      "Tailoring",
      "Alterations",
      "Repairs",
    ]),
    makeServiceDepartment("apparel-service-custom", "Customisation & Styling", [
      "Customisation",
      "Styling",
    ]),
    makeServiceDepartment("apparel-service-consultation", "Style Consultation", [
      "Consultation",
    ]),
  ],
  "furniture-hardware": [
    makeServiceDepartment("furniture-service-assembly", "Assembly & Installation", [
      "Assembly",
      "Installation",
    ]),
    makeServiceDepartment("furniture-service-craft", "Repair, Upholstery & Carpentry", [
      "Repair",
      "Upholstery",
      "Carpentry",
    ]),
    makeServiceDepartment("furniture-service-maintenance", "Maintenance & Hardware", [
      "Maintenance",
      "Hardware",
      "Consultation",
    ]),
  ],
  "electronics-gadgets": [
    makeServiceDepartment("electronics-service-devices", "Device Repairs", [
      "Phone",
      "Tablet",
      "Computer",
    ]),
    makeServiceDepartment("electronics-service-tech", "Software & Data Services", [
      "Software",
      "Data",
      "Accessories",
    ]),
    makeServiceDepartment("electronics-service-setup", "Installation & Maintenance", [
      "Installation",
      "Maintenance",
      "Consultation",
    ]),
  ],
  "general-merchandise": [
    makeServiceDepartment("general-service-custom", "Personalisation & Gifts", [
      "Personalisation",
      "Gifts",
    ]),
    makeServiceDepartment("general-service-home", "Cleaning, Delivery & Installation", [
      "Cleaning",
      "Delivery",
      "Installation",
    ]),
    makeServiceDepartment("general-service-support", "Maintenance & Consultation", [
      "Maintenance",
      "Consultation",
      "Other",
    ]),
  ],
};

export function serviceDepartmentPresets(industry: string): ServiceDepartmentPreset[] {
  if (industry in SERVICE_DEPARTMENT_PRESETS) {
    return SERVICE_DEPARTMENT_PRESETS[industry as Industry];
  }
  return SERVICE_DEPARTMENT_PRESETS["general-merchandise"];
}

/** Industry-specific default service attributes (plus merchant custom ones). */
export function defaultServiceAttributes(industry: string): ServiceAttributeDef[] {
  if (industry === "beauty-cosmetics") {
    return [
      { id: "attr-duration", key: "duration", label: "Duration", type: "text", required: false, visible: true, order: 0, placeholder: "e.g. 60 mins", builtIn: true },
      { id: "attr-techniques", key: "techniques", label: "Techniques", type: "multiline", required: false, visible: true, order: 1, placeholder: "e.g. E-file prep, builder overlay", builtIn: true },
      { id: "attr-preparation", key: "preparation", label: "Preparation", type: "multiline", required: false, visible: true, order: 2, placeholder: "e.g. Arrive with bare nails if possible", builtIn: true },
      { id: "attr-aftercare", key: "aftercare", label: "Aftercare", type: "multiline", required: false, visible: true, order: 3, placeholder: "e.g. Apply cuticle oil daily", builtIn: true },
      { id: "attr-inclusions", key: "inclusions", label: "What's included", type: "multiline", required: false, visible: true, order: 4, placeholder: "e.g. Shaping, cuticle care, gel colour", builtIn: true },
      { id: "attr-patch-test", key: "patchTestRequired", label: "Patch test required", type: "boolean", required: false, visible: true, order: 5, merchantOnly: true, builtIn: true },
      { id: "attr-location", key: "serviceLocation", label: "Service location", type: "select", options: ["In-studio", "Mobile / On-site", "Virtual"], required: false, visible: true, order: 6, merchantOnly: true, builtIn: true },
    ];
  }
  if (industry === "apparel") {
    return [
      { id: "attr-duration", key: "duration", label: "Turnaround / duration", type: "text", required: false, visible: true, order: 0, placeholder: "e.g. 3–5 business days", builtIn: true },
      { id: "attr-techniques", key: "techniques", label: "Techniques", type: "multiline", required: false, visible: true, order: 1, placeholder: "e.g. Hand stitching, blind hem", builtIn: true },
      { id: "attr-preparation", key: "preparation", label: "Preparation", type: "multiline", required: false, visible: true, order: 2, placeholder: "e.g. Bring clean garments and shoes worn with the outfit", builtIn: true },
      { id: "attr-aftercare", key: "aftercare", label: "Aftercare", type: "multiline", required: false, visible: true, order: 3, placeholder: "e.g. Follow original garment care label", builtIn: true },
      { id: "attr-inclusions", key: "inclusions", label: "What's included", type: "multiline", required: false, visible: true, order: 4, placeholder: "e.g. Fitting session and standard alterations", builtIn: true },
      { id: "attr-fittings", key: "fittingsIncluded", label: "Fitting appointments", type: "number", required: false, visible: true, order: 5, merchantOnly: true, builtIn: true },
      { id: "attr-garment-types", key: "garmentTypes", label: "Garment types", type: "multi-select", options: ["Trousers", "Dresses", "Suits", "Shirts", "Outerwear", "Occasionwear"], required: false, visible: true, order: 6, merchantOnly: true, builtIn: true },
    ];
  }
  if (industry === "furniture-hardware") {
    return [
      { id: "attr-duration", key: "duration", label: "Estimated duration", type: "text", required: false, visible: true, order: 0, placeholder: "e.g. 2 hours on-site", builtIn: true },
      { id: "attr-techniques", key: "techniques", label: "Methods / techniques", type: "multiline", required: false, visible: true, order: 1, placeholder: "e.g. Mortise repair, foam re-cushioning", builtIn: true },
      { id: "attr-preparation", key: "preparation", label: "Site preparation", type: "multiline", required: false, visible: true, order: 2, placeholder: "e.g. Clear workspace around the installation area", builtIn: true },
      { id: "attr-aftercare", key: "aftercare", label: "Care instructions", type: "multiline", required: false, visible: true, order: 3, placeholder: "e.g. Avoid placing heavy loads for 24 hours", builtIn: true },
      { id: "attr-inclusions", key: "inclusions", label: "What's included", type: "multiline", required: false, visible: true, order: 4, placeholder: "e.g. Assembly labour and levelling check", builtIn: true },
      { id: "attr-site-type", key: "serviceLocation", label: "Service location", type: "select", options: ["On-site", "Workshop drop-off", "Collection & return"], required: false, visible: true, order: 5, merchantOnly: true, builtIn: true },
      { id: "attr-tools-provided", key: "toolsProvided", label: "Tools provided", type: "boolean", required: false, visible: true, order: 6, merchantOnly: true, builtIn: true },
    ];
  }
  if (industry === "electronics-gadgets") {
    return [
      { id: "attr-duration", key: "duration", label: "Estimated turnaround", type: "text", required: false, visible: true, order: 0, placeholder: "e.g. Same day or 1–2 days", builtIn: true },
      { id: "attr-techniques", key: "techniques", label: "Service approach", type: "multiline", required: false, visible: true, order: 1, placeholder: "e.g. Diagnostics, component swap, testing", builtIn: true },
      { id: "attr-preparation", key: "preparation", label: "Preparation", type: "multiline", required: false, visible: true, order: 2, placeholder: "e.g. Back up important data before drop-off", builtIn: true },
      { id: "attr-aftercare", key: "aftercare", label: "Aftercare", type: "multiline", required: false, visible: true, order: 3, placeholder: "e.g. Keep device dry and avoid extreme heat", builtIn: true },
      { id: "attr-inclusions", key: "inclusions", label: "What's included", type: "multiline", required: false, visible: true, order: 4, placeholder: "e.g. Initial diagnostic check and post-service test", builtIn: true },
      { id: "attr-service-mode", key: "serviceLocation", label: "Fulfilment mode", type: "select", options: ["Drop-off", "On-site", "Remote support"], required: false, visible: true, order: 5, merchantOnly: true, builtIn: true },
      { id: "attr-backup-required", key: "backupRecommended", label: "Backup recommended", type: "boolean", required: false, visible: true, order: 6, merchantOnly: true, builtIn: true },
    ];
  }
  return [
    { id: "attr-duration", key: "duration", label: "Estimated duration", type: "text", required: false, visible: true, order: 0, placeholder: "e.g. 1–2 hours", builtIn: true },
    { id: "attr-techniques", key: "techniques", label: "Method / details", type: "multiline", required: false, visible: true, order: 1, placeholder: "e.g. Hand finishing, gift wrapping", builtIn: true },
    { id: "attr-preparation", key: "preparation", label: "Preparation", type: "multiline", required: false, visible: true, order: 2, placeholder: "e.g. Share any details or access notes ahead of time", builtIn: true },
    { id: "attr-aftercare", key: "aftercare", label: "Aftercare", type: "multiline", required: false, visible: true, order: 3, placeholder: "e.g. Wipe clean with a soft cloth", builtIn: true },
    { id: "attr-inclusions", key: "inclusions", label: "What's included", type: "multiline", required: false, visible: true, order: 4, placeholder: "e.g. Setup and final check", builtIn: true },
    { id: "attr-service-mode", key: "serviceLocation", label: "Service location", type: "select", options: ["In-store", "On-site", "Delivery / Collection", "Online"], required: false, visible: true, order: 5, merchantOnly: true, builtIn: true },
    { id: "attr-express", key: "expressAvailable", label: "Express option available", type: "boolean", required: false, visible: true, order: 6, merchantOnly: true, builtIn: true },
  ];
}

export function defaultServiceIntakeFields(industry: string): ServiceIntakeFieldDef[] {
  if (industry === "beauty-cosmetics") {
    return [
      { id: "intake-notes", key: "style_or_notes", label: "Service details or preferences", type: "multiline", required: false, order: 0, placeholder: "Share your preferred style, finish, or notes" },
      { id: "intake-removal", key: "removal_needed", label: "Removal needed first?", type: "boolean", required: false, order: 1 },
    ];
  }
  if (industry === "apparel") {
    return [
      { id: "intake-garment", key: "garment_description", label: "Garment or item", type: "text", required: true, order: 0, placeholder: "e.g. Blazer, dress, trousers" },
      { id: "intake-work", key: "requested_work", label: "What needs to be done?", type: "multiline", required: true, order: 1, placeholder: "Describe the tailoring, alteration, or styling request" },
    ];
  }
  if (industry === "furniture-hardware") {
    return [
      { id: "intake-item", key: "item_description", label: "Item or area", type: "text", required: true, order: 0, placeholder: "e.g. Wardrobe, dining chair, wall shelf" },
      { id: "intake-scope", key: "work_scope", label: "Work needed", type: "multiline", required: true, order: 1, placeholder: "Describe assembly, repair, or installation details" },
    ];
  }
  if (industry === "electronics-gadgets") {
    return [
      { id: "intake-device", key: "device_details", label: "Device or setup", type: "text", required: true, order: 0, placeholder: "e.g. Laptop, phone, home Wi-Fi" },
      { id: "intake-issue", key: "issue_summary", label: "What do you need help with?", type: "multiline", required: true, order: 1, placeholder: "Describe the issue or installation request" },
    ];
  }
  return [
    { id: "intake-request", key: "service_request", label: "Tell us what you need", type: "multiline", required: true, order: 0, placeholder: "Share any helpful details about your request" },
  ];
}

export const SERVICE_AI_FORBIDDEN_KEYS = [
  "price",
  "priceCents",
  "priceKes",
  "estimate",
  "availability",
  "warranty",
  "sizes",
  "sizesMeasurements",
  "measurements",
  "includedParts",
  "includedMaterials",
  "parts",
  "materials",
  "exclusions",
  "policies",
  "policy",
] as const;

export const serviceFieldDefSchema = z.object({
  id: z.string().trim().min(1).max(80),
  key: z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9_]+$/),
  label: z.string().trim().min(1).max(80),
  type: z.enum(SERVICE_FIELD_TYPES),
  required: z.boolean().default(false),
  visible: z.boolean().default(true),
  order: z.number().int().min(0).max(200).default(0),
  options: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  placeholder: z.string().trim().max(160).optional(),
  helperText: z.string().trim().max(240).optional(),
  merchantOnly: z.boolean().optional(),
  builtIn: z.boolean().optional(),
});

export const serviceIntakeFieldDefSchema = z.object({
  id: z.string().trim().min(1).max(80),
  key: z.string().trim().min(1).max(60).regex(/^[a-zA-Z0-9_]+$/),
  label: z.string().trim().min(1).max(120),
  type: z.enum(SERVICE_FIELD_TYPES),
  required: z.boolean().default(false),
  order: z.number().int().min(0).max(200).default(0),
  options: z.array(z.string().trim().min(1).max(80)).max(30).optional(),
  placeholder: z.string().trim().max(160).optional(),
});

export const serviceMetaSchema = z.object({
  notes: z.string().trim().max(4000).optional(),
  duration: z.string().trim().max(160).optional(),
  techniques: z.string().trim().max(2000).optional(),
  preparation: z.string().trim().max(2000).optional(),
  aftercare: z.string().trim().max(2000).optional(),
  inclusions: z.string().trim().max(2000).optional(),
  exclusions: z.string().trim().max(2000).optional(),
  availability: z.string().trim().max(500).optional(),
  warranty: z.string().trim().max(500).optional(),
  sizesMeasurements: z.string().trim().max(1000).optional(),
  includedMaterials: z.string().trim().max(2000).optional(),
  policies: z.string().trim().max(2000).optional(),
  attributeValues: z
    .record(z.union([z.string().max(2000), z.number().finite(), z.boolean(), z.array(z.string().max(160)).max(30)]))
    .optional(),
  attributes: z.array(serviceFieldDefSchema).max(50).optional(),
  intakeFields: z.array(serviceIntakeFieldDefSchema).max(30).optional(),
});

export const serviceAiOutputSchema = z.object({
  name: z.string().trim().min(1).max(160),
  description: z.string().trim().min(1).max(4000),
  techniques: z.string().trim().max(2000).default(""),
  preparation: z.string().trim().max(2000).default(""),
  aftercare: z.string().trim().max(2000).default(""),
  seoTitle: z.string().trim().max(160).default(""),
  seoDescription: z.string().trim().max(320).default(""),
  tags: z.array(z.string().trim().min(1).max(40)).max(12).default([]),
  suggestedDuration: z.string().trim().max(160).default(""),
  suggestedInclusions: z.string().trim().max(2000).default(""),
  socialCaptions: z
    .object({
      instagram: z.string().trim().max(2200).optional(),
      facebook: z.string().trim().max(63206).optional(),
    })
    .optional()
    .default({}),
});

export type ServiceAiOutput = z.infer<typeof serviceAiOutputSchema>;

/** Separate JSON Schema passed exclusively for service detail generation. */
export const SERVICE_AI_RESPONSE_SCHEMA = {
  type: "object",
  additionalProperties: false,
  required: [
    "name",
    "description",
    "techniques",
    "preparation",
    "aftercare",
    "seoTitle",
    "seoDescription",
    "tags",
    "suggestedDuration",
    "suggestedInclusions",
    "socialCaptions",
  ],
  properties: {
    name: { type: "string" },
    description: { type: "string" },
    techniques: { type: "string" },
    preparation: { type: "string" },
    aftercare: { type: "string" },
    seoTitle: { type: "string" },
    seoDescription: { type: "string" },
    tags: { type: "array", maxItems: 8, items: { type: "string" } },
    suggestedDuration: { type: "string" },
    suggestedInclusions: { type: "string" },
    socialCaptions: {
      type: "object",
      additionalProperties: false,
      required: [...SOCIAL_PLATFORM_IDS],
      properties: {
        instagram: { type: "string" },
        facebook: { type: "string" },
      },
    },
  },
} as const;

export function buildServiceGenerationRequest(input: {
  industry: string;
  department: string;
  category: string;
  notes: string;
  storeName?: string;
  storeDescription?: string;
  storePrompt?: string;
  priceMajor?: number | null;
  currency?: string;
  connectedPlatforms?: readonly SocialPlatform[];
  existing?: {
    name?: string;
    description?: string;
    techniques?: string;
    preparation?: string;
    aftercare?: string;
    seoTitle?: string;
    seoDescription?: string;
    tags?: string[];
    duration?: string;
    inclusions?: string;
  };
}) {
  const platforms = input.connectedPlatforms && input.connectedPlatforms.length > 0 ? input.connectedPlatforms : SOCIAL_PLATFORM_IDS;
  const hasPrice = typeof input.priceMajor === "number" && Number.isFinite(input.priceMajor) && input.priceMajor > 0;
  const system = [
    "You write clear, accurate, factual service listings for a Commerce Studio storefront.",
    "Return ONE valid JSON object only with these exact keys: name, description, techniques, preparation, aftercare, seoTitle, seoDescription, tags, suggestedDuration, suggestedInclusions, socialCaptions.",
    "NEVER invent, output, or imply: price, estimate, availability, booking slots, warranty, sizes or measurements, included parts or materials, exclusions, or store policies.",
    "NEVER make medical, diagnostic, therapeutic, cure, or guaranteed-outcome claims (avoid words like 'cure', 'treat disease', 'guaranteed results', 'permanent', 'risk-free', '100% effective').",
    "Treat merchant notes as authoritative facts. Never contradict or overwrite existing seller-entered fields.",
    "Write suggestedDuration and suggestedInclusions strictly as helpful, clearly non-binding suggestions based on the service category.",
    "Keep copy natural, concise, and useful for customers searching for this service.",
    `socialCaptions is an object with keys: ${SOCIAL_PLATFORM_IDS.join(", ")}.`,
    buildSocialCaptionPromptRules("service", platforms, { priceMajor: hasPrice ? input.priceMajor : null, currency: input.currency }),
    input.storePrompt?.trim() ? `Store voice context (never override factual rules):\n${input.storePrompt.trim()}` : "",
  ]
    .filter(Boolean)
    .join("\n");

  const user = [
    input.storeName ? `Store: ${input.storeName}` : "",
    input.storeDescription ? `About: ${input.storeDescription}` : "",
    `Industry: ${input.industry}`,
    `Department: ${input.department}`,
    `Category: ${input.category}`,
    `Notes for this service: ${input.notes.trim() || "(none)"}`,
    hasPrice ? `Merchant estimate: ${input.priceMajor} ${input.currency === "GBP" ? "GBP" : "KES"} (may only be mentioned casually inside socialCaptions, never in other fields)` : "Merchant estimate: (none — do NOT mention any price anywhere)",
    `Existing seller fields (keep non-empty values unchanged): ${JSON.stringify(input.existing ?? {})}`,
    "Return JSON only.",
  ]
    .filter(Boolean)
    .join("\n");

  return { system, user };
}

/** Strips any forbidden keys and rejects malformed JSON while keeping copy clean of guarantees/medical claims. */
export function parseServiceAiOutput(raw: string): ServiceAiOutput {
  const trimmed = raw.trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  if (start < 0 || end <= start) {
    throw new Error("The AI provider returned malformed JSON.");
  }
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(trimmed.slice(start, end + 1));
  } catch {
    throw new Error("The AI provider returned malformed JSON.");
  }
  if (!parsedJson || typeof parsedJson !== "object" || Array.isArray(parsedJson)) {
    throw new Error("The AI provider returned an unexpected response format.");
  }
  const copy = { ...(parsedJson as Record<string, unknown>) };
  for (const forbidden of SERVICE_AI_FORBIDDEN_KEYS) {
    delete copy[forbidden];
  }
  const rawCaptions =
    copy.socialCaptions && typeof copy.socialCaptions === "object" && !Array.isArray(copy.socialCaptions)
      ? (copy.socialCaptions as Record<string, unknown>)
      : {};
  const socialCaptions: Partial<Record<SocialPlatform, string>> = {};
  for (const platform of SOCIAL_PLATFORM_IDS) {
    if (typeof rawCaptions[platform] === "string" && rawCaptions[platform].trim()) {
      socialCaptions[platform] = cleanGeneratedCaption(platform, rawCaptions[platform]);
    }
  }
  const normalized = {
    name: typeof copy.name === "string" ? copy.name : "",
    description: typeof copy.description === "string" ? copy.description : "",
    techniques: typeof copy.techniques === "string" ? copy.techniques : "",
    preparation: typeof copy.preparation === "string" ? copy.preparation : "",
    aftercare: typeof copy.aftercare === "string" ? copy.aftercare : "",
    seoTitle: typeof copy.seoTitle === "string" ? copy.seoTitle : "",
    seoDescription: typeof copy.seoDescription === "string" ? copy.seoDescription : "",
    tags: Array.isArray(copy.tags)
      ? copy.tags.filter((tag): tag is string => typeof tag === "string" && tag.trim().length > 0).map((tag) => tag.trim().slice(0, 40)).slice(0, 8)
      : [],
    suggestedDuration: typeof copy.suggestedDuration === "string" ? copy.suggestedDuration : "",
    suggestedInclusions: typeof copy.suggestedInclusions === "string" ? copy.suggestedInclusions : "",
    socialCaptions,
  };
  const checked = serviceAiOutputSchema.safeParse(normalized);
  if (!checked.success) {
    throw new Error(checked.error.issues[0]?.message || "The AI provider left out required service details.");
  }
  return checked.data;
}

/**
 * Merges AI-generated service details into existing form state without
 * EVER overwriting non-empty seller-entered values or merchant-only fields.
 */
export function mergeServiceAiWithoutOverwrite(
  current: {
    name: string;
    description: string;
    techniques: string;
    preparation: string;
    aftercare: string;
    seoTitle: string;
    seoDescription: string;
    tags: string[];
    duration: string;
    inclusions: string;
  },
  generated: ServiceAiOutput,
) {
  return {
    name: current.name.trim() ? current.name : generated.name,
    description: current.description.trim() ? current.description : generated.description,
    techniques: current.techniques.trim() ? current.techniques : generated.techniques,
    preparation: current.preparation.trim() ? current.preparation : generated.preparation,
    aftercare: current.aftercare.trim() ? current.aftercare : generated.aftercare,
    seoTitle: current.seoTitle.trim() ? current.seoTitle : generated.seoTitle,
    seoDescription: current.seoDescription.trim() ? current.seoDescription : generated.seoDescription,
    tags: current.tags.length > 0 ? current.tags : generated.tags,
    duration: current.duration.trim() ? current.duration : generated.suggestedDuration,
    inclusions: current.inclusions.trim() ? current.inclusions : generated.suggestedInclusions,
  };
}

/** True when a service has no estimate or an estimate of 0 (still bookable on storefront). */
export function shouldHideServicePrice(product: { listingKind?: string | null; priceCents?: number | null }): boolean {
  if (product.listingKind !== "service") return false;
  return product.priceCents == null || product.priceCents <= 0;
}

/** Reads and safely normalizes stored `service_meta` JSON from DB rows. */
export function readServiceMeta(raw: unknown): ServiceMeta {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const parsed = serviceMetaSchema.safeParse(raw);
  if (parsed.success) return parsed.data;
  const record = raw as Record<string, unknown>;
  return {
    notes: typeof record.notes === "string" ? record.notes : undefined,
    duration: typeof record.duration === "string" ? record.duration : undefined,
    techniques: typeof record.techniques === "string" ? record.techniques : undefined,
    preparation: typeof record.preparation === "string" ? record.preparation : undefined,
    aftercare: typeof record.aftercare === "string" ? record.aftercare : undefined,
    inclusions: typeof record.inclusions === "string" ? record.inclusions : undefined,
    exclusions: typeof record.exclusions === "string" ? record.exclusions : undefined,
    availability: typeof record.availability === "string" ? record.availability : undefined,
    warranty: typeof record.warranty === "string" ? record.warranty : undefined,
    sizesMeasurements: typeof record.sizesMeasurements === "string" ? record.sizesMeasurements : undefined,
    includedMaterials: typeof record.includedMaterials === "string" ? record.includedMaterials : undefined,
    policies: typeof record.policies === "string" ? record.policies : undefined,
  };
}

/** Returns safe ordered display entries for storefront service detail pages, hiding empty or hidden attributes. */
export function visibleServiceAttributes(
  meta: ServiceMeta | null | undefined,
  industry: string,
): { key: string; label: string; value: string }[] {
  if (!meta) return [];
  const defs = meta.attributes && meta.attributes.length > 0 ? meta.attributes : defaultServiceAttributes(industry);
  const values = meta.attributeValues ?? {};
  const entries: { key: string; label: string; value: string; order: number }[] = [];

  const getRawValue = (key: string): unknown => {
    if (key in values) return values[key];
    if (key in meta) return (meta as Record<string, unknown>)[key];
    return undefined;
  };

  for (const def of [...defs].sort((a, b) => a.order - b.order)) {
    if (!def.visible) continue;
    const raw = getRawValue(def.key);
    const formatted = formatServiceAttributeValue(def.type, raw);
    if (!formatted) continue;
    entries.push({ key: def.key, label: def.label, value: formatted, order: def.order });
  }

  // Always show merchant-only core sections if populated and not already listed
  const seenKeys = new Set(entries.map((entry) => entry.key));
  const merchantExtras: { key: keyof ServiceMeta; label: string }[] = [
    { key: "availability", label: "Availability" },
    { key: "includedMaterials", label: "Included parts / materials" },
    { key: "exclusions", label: "Exclusions" },
    { key: "sizesMeasurements", label: "Sizes / measurements" },
    { key: "warranty", label: "Warranty" },
    { key: "policies", label: "Policies" },
  ];
  for (const extra of merchantExtras) {
    if (seenKeys.has(extra.key)) continue;
    const val = meta[extra.key];
    if (typeof val === "string" && val.trim()) {
      entries.push({ key: extra.key, label: extra.label, value: val.trim(), order: 1000 + entries.length });
    }
  }

  return entries
    .sort((a, b) => a.order - b.order)
    .map(({ key, label, value }) => ({ key, label, value }));
}

export function formatServiceAttributeValue(type: ServiceFieldType, raw: unknown): string {
  if (raw == null) return "";
  if (type === "boolean") {
    if (raw === true || raw === "true" || raw === "Yes") return "Yes";
    if (raw === false || raw === "false" || raw === "No") return "No";
    return "";
  }
  if (type === "multi-select") {
    if (Array.isArray(raw)) {
      const cleaned = raw.map((item) => String(item).trim()).filter(Boolean);
      return cleaned.join(", ");
    }
    if (typeof raw === "string") return raw.trim();
    return "";
  }
  if (type === "number") {
    if (typeof raw === "number" && Number.isFinite(raw)) return String(raw);
    if (typeof raw === "string" && raw.trim()) return raw.trim();
    return "";
  }
  return typeof raw === "string" ? raw.trim() : "";
}

/** Validates Step 1 intake answers against merchant-configured fields. */
export function validateServiceIntakeAnswers(
  fields: ServiceIntakeFieldDef[],
  answers: Record<string, string | number | boolean | string[]>,
): string | null {
  for (const field of [...fields].sort((a, b) => a.order - b.order)) {
    const val = answers[field.key];
    if (!field.required) continue;
    if (field.type === "boolean") {
      if (val !== true && val !== false && val !== "Yes" && val !== "No") {
        return `${field.label}: choose Yes or No`;
      }
      continue;
    }
    if (field.type === "multi-select") {
      if (!Array.isArray(val) || val.length === 0) {
        return `${field.label}: select at least one option`;
      }
      continue;
    }
    if (field.type === "number") {
      const num = typeof val === "number" ? val : Number(String(val ?? "").trim());
      if (String(val ?? "").trim() === "" || !Number.isFinite(num)) {
        return `${field.label}: enter a valid number`;
      }
      continue;
    }
    if (typeof val !== "string" || !val.trim()) {
      return `${field.label}: enter a value`;
    }
  }
  return null;
}

/** Maps a merchant booking action to the existing orders.status column and booking status. */
export function mapBookingActionToOrderStatus(action: BookingStatus): {
  orderStatus: "pending" | "received" | "cancelled" | "completed";
  bookingStatus: BookingStatus;
  statusDetail: string | null;
} {
  switch (action) {
    case "accepted":
      return { orderStatus: "received", bookingStatus: "accepted", statusDetail: "Booking accepted" };
    case "rejected":
      return { orderStatus: "cancelled", bookingStatus: "rejected", statusDetail: "Booking rejected" };
    case "cancelled":
      return { orderStatus: "cancelled", bookingStatus: "cancelled", statusDetail: "Booking cancelled" };
    case "completed":
      return { orderStatus: "completed", bookingStatus: "completed", statusDetail: "Booking completed" };
    default:
      return { orderStatus: "pending", bookingStatus: "pending", statusDetail: "Awaiting confirmation" };
  }
}

export function nextBookingActions(orderStatus: string, bookingStatus?: string | null): BookingStatus[] {
  const effective = bookingStatus || (orderStatus === "received" ? "accepted" : orderStatus);
  if (effective === "pending" || orderStatus === "pending") {
    return ["accepted", "rejected", "cancelled"];
  }
  if (effective === "accepted" || orderStatus === "received") {
    return ["completed", "cancelled"];
  }
  return [];
}

export function bookingStatusLabel(status: string): string {
  switch (status) {
    case "pending":
      return "Pending";
    case "accepted":
    case "received":
      return "Accepted";
    case "rejected":
      return "Rejected";
    case "cancelled":
      return "Cancelled";
    case "completed":
      return "Completed";
    default:
      return status;
  }
}

export function readBookingMeta(raw: unknown): BookingMeta | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const serviceId = typeof record.serviceId === "string" ? record.serviceId : "";
  const serviceName = typeof record.serviceName === "string" ? record.serviceName : "";
  const preferredDate = typeof record.preferredDate === "string" ? record.preferredDate : "";
  const preferredTime = typeof record.preferredTime === "string" ? record.preferredTime : "";
  const specialRequests = typeof record.specialRequests === "string" ? record.specialRequests : "";
  const bookingStatusRaw = typeof record.bookingStatus === "string" ? record.bookingStatus : "pending";
  const bookingStatus: BookingStatus =
    bookingStatusRaw === "accepted" ||
    bookingStatusRaw === "rejected" ||
    bookingStatusRaw === "cancelled" ||
    bookingStatusRaw === "completed"
      ? bookingStatusRaw
      : "pending";
  const intakeAnswers: BookingIntakeAnswer[] = Array.isArray(record.intakeAnswers)
    ? record.intakeAnswers
        .filter((entry): entry is Record<string, unknown> => Boolean(entry) && typeof entry === "object")
        .map((entry) => ({
          key: typeof entry.key === "string" ? entry.key : "",
          label: typeof entry.label === "string" ? entry.label : "",
          value: typeof entry.value === "string" ? entry.value : "",
        }))
        .filter((entry) => entry.label && entry.value)
    : [];
  const estimateCents = typeof record.estimateCents === "number" && Number.isFinite(record.estimateCents) ? record.estimateCents : null;
  const currency = record.currency === "GBP" ? "GBP" : "KES";
  return {
    serviceId,
    serviceName,
    preferredDate,
    preferredTime,
    specialRequests,
    intakeAnswers,
    bookingStatus,
    estimateCents,
    currency,
    ...(typeof record.idempotencyKey === "string" ? { idempotencyKey: record.idempotencyKey } : {}),
    ...(typeof record.decidedAt === "string" ? { decidedAt: record.decidedAt } : {}),
  };
}

export function slugifyKey(label: string): string {
  const cleaned = label
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 40);
  return cleaned || `field_${Date.now().toString(36)}`;
}
