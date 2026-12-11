import { z } from "zod";
import { STAFF_ROLES } from "@/lib/ai-studio/roles";
import { missingStockRows } from "@/lib/ai-studio/uploads";

export const providerKinds = ["gemini", "openai", "openai_compatible", "local"] as const;
export type ProviderKind = (typeof providerKinds)[number];

export const LOCAL_MODEL_ID = "HuggingFaceTB/SmolVLM-Instruct";

export function providerReady(provider: { kind: string; hasKey: boolean }) {
  return provider.kind === "local" || provider.hasKey;
}

const endpointSchema = z
  .string()
  .trim()
  .max(300)
  .refine((value) => value === "" || /^https:\/\/[^\s]+$/.test(value), "Enter an https endpoint");

function refineProvider(value: { kind: string; endpoint?: string; apiKey?: string }, context: z.RefinementCtx, requireKey: boolean) {
  if (value.kind === "openai_compatible" && !value.endpoint) {
    context.addIssue({ code: "custom", path: ["endpoint"], message: "A compatible provider needs an https endpoint" });
  }
  if (requireKey && value.kind !== "local" && (value.apiKey ?? "").trim().length < 8) {
    context.addIssue({ code: "custom", path: ["apiKey"], message: "Enter an API key" });
  }
}

const providerShape = {
  kind: z.enum(providerKinds),
  label: z.string().trim().min(1).max(80),
  endpoint: endpointSchema.default(""),
  model: z.string().trim().min(1).max(120),
  enabled: z.boolean().default(false),
  isDefault: z.boolean().default(false),
  isFallback: z.boolean().default(false),
};

export const providerInputSchema = z
  .object({
    ...providerShape,
    apiKey: z.string().max(500).optional().or(z.literal("")),
  })
  .superRefine((value, context) => refineProvider(value, context, true));

export const providerPatchSchema = z
  .object({
    ...providerShape,
    apiKey: z.string().max(500).optional().or(z.literal("")),
  })
  .superRefine((value, context) => refineProvider(value, context, false));

export const promptInputSchema = z.object({
  body: z.string().trim().min(20).max(8000),
  storeId: z.string().trim().max(80).optional().or(z.literal("")),
});

export const limitsInputSchema = z.object({
  maxColours: z.number().int().min(1).max(5),
  maxPhotosPerColour: z.number().int().min(1).max(7),
  maxPhotosPerProduct: z.number().int().min(1).max(35),
  maxImageBytes: z.number().int().min(1).max(3_145_728),
  maxConcurrentUploads: z.number().int().min(1).max(5),
  maxMonthlyUploadBytes: z.number().int().min(1).max(20_000_000_000),
  maxStorageBytes: z.number().int().min(1).max(50_000_000_000),
  maxGenerationsPerHour: z.number().int().min(1).max(100),
  maxRegenerationsPerHour: z.number().int().min(1).max(20),
  storeId: z.string().trim().max(80).optional().or(z.literal("")),
  plan: z.enum(["link", "growth", "custom"]).optional(),
  reset: z.boolean().optional(),
});

export const staffInviteSchema = z
  .object({
    fullName: z.string().trim().min(2).max(120),
    email: z.string().trim().email().max(200),
    role: z.enum(STAFF_ROLES),
    storeId: z.string().trim().max(80).optional().or(z.literal("")),
  })
  .superRefine((value, context) => {
    if (value.role === "owner" && value.storeId) {
      context.addIssue({ code: "custom", path: ["storeId"], message: "An owner is not tied to one store" });
    }
    if (value.role !== "owner" && !value.storeId) {
      context.addIssue({ code: "custom", path: ["storeId"], message: "Choose the store for this account" });
    }
  });

export const staffLoginSchema = z.object({
  email: z.string().trim().email().max(200),
  password: z.string().min(1).max(200),
  remember: z.boolean().optional().default(false),
  storeId: z.string().trim().max(80).optional().or(z.literal("")),
});

export const bootstrapSchema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200),
});

export const passwordResetRequestSchema = z.object({
  email: z.string().trim().email().max(200),
});

const colourSchema = z.object({
  id: z.string().min(1).optional(),
  name: z.string().trim().min(1).max(40),
  hex: z.string().trim().regex(/^#[0-9a-fA-F]{6}$/, "Use a hex colour like #111111"),
});

export const uploadSessionSchema = z
  .object({
    storeId: z.string().trim().min(1).max(80).optional(),
    sellingPriceKes: z.number().positive().max(10_000_000),
    additionalPrompt: z.string().trim().max(2000).default(""),
    colours: z.array(colourSchema).min(1).max(5),
    sizes: z.array(z.object({ label: z.string().trim().min(1).max(40) })).max(40),
    stock: z
      .array(
        z.object({
          colourName: z.string().trim().min(1).max(40),
          sizeLabel: z.string().trim().min(1).max(40),
          quantity: z.number().int().min(0).max(100_000),
          hidden: z.boolean().optional().default(false),
        }),
      )
      .max(400),
  })
  .superRefine((value, context) => {
    const colourNames = value.colours.map((colour) => colour.name.toLowerCase());
    const sizeLabels = value.sizes.map((size) => size.label.toLowerCase());
    if (new Set(colourNames).size !== colourNames.length) {
      context.addIssue({ code: "custom", path: ["colours"], message: "Colour names must be unique" });
    }
    if (new Set(sizeLabels).size !== sizeLabels.length) {
      context.addIssue({ code: "custom", path: ["sizes"], message: "Size labels must be unique" });
    }
    if (missingStockRows(value.colours.map((colour) => colour.name), value.sizes.map((size) => size.label), value.stock)) {
      context.addIssue({ code: "custom", path: ["stock"], message: "Enter a quantity for every size and colour" });
    }
  });
