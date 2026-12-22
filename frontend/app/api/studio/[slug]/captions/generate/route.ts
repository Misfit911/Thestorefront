import { z } from "zod";
import { generateSocialCaptions } from "@/lib/ai-studio/generate-captions";
import { authorizeStoreEditor } from "@/lib/commerce/editor-auth";
import { SOCIAL_PLATFORM_IDS } from "@/lib/social-captions";

export const runtime = "nodejs";

const bodySchema = z.object({
  listingKind: z.enum(["product", "service"]).default("product"),
  name: z.string().trim().max(160).optional().default(""),
  subtitle: z.string().trim().max(160).optional().default(""),
  description: z.string().trim().max(4000).optional().default(""),
  details: z.record(z.string().max(2000)).optional().default({}),
  notes: z.string().trim().max(2000).optional().default(""),
  priceMajor: z.number().finite().min(0).max(10_000_000).nullable().optional(),
  currency: z.string().trim().max(12).optional(),
  platforms: z.array(z.enum(SOCIAL_PLATFORM_IDS)).min(1).max(SOCIAL_PLATFORM_IDS.length).optional(),
  imageKey: z.string().trim().max(300).optional().nullable(),
});

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await authorizeStoreEditor(slug, "generate social captions");
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });

  const parsed = bodySchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) {
    return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the caption details" }, { status: 400 });
  }

  const result = await generateSocialCaptions({
    store: {
      id: access.store.id,
      industry: access.store.industry || "general-merchandise",
      companyName: access.store.companyName,
      description: access.store.description,
      currency: access.store.currency || "KES",
    },
    listingKind: parsed.data.listingKind,
    name: parsed.data.name,
    subtitle: parsed.data.subtitle,
    description: parsed.data.description,
    details: parsed.data.details,
    notes: parsed.data.notes,
    priceMajor: parsed.data.priceMajor,
    currency: parsed.data.currency,
    platforms: parsed.data.platforms,
    imageKey: parsed.data.imageKey,
  });

  if (!result.ok) {
    return Response.json({ error: result.error }, { status: result.status });
  }
  return Response.json({ captions: result.captions, provider: result.provider });
}
