import { desc, eq } from "drizzle-orm";
import { GenerationActionError, processGeneration, startCommerceGeneration } from "@/lib/ai-studio/run-generation";
import { saveGeneratedCatalogue } from "@/lib/ai-studio/save-generation";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import type { StaffContext, StudioContext } from "@/lib/ai-studio/guard";
import { readGeneration, saveGenerationEdits } from "@/lib/db/ai-generations";
import { db } from "@/lib/db";
import { aiGenerationJobs, productImages } from "@/lib/db/schema";
import { readUploadSession, replaceUploadDetails } from "@/lib/db/ai-uploads";
import { approveField, draftNeedsAttention, mergeGeneratedDraft, type CommerceDraft } from "@/lib/commerce/draft";
import { canPublish } from "@/lib/commerce/access";
import { publishInstagram, recordWebsitePost } from "@/lib/commerce/instagram";
import { kesToCents } from "@/lib/money";

type Gate = { studio: Extract<StudioContext, { kind: "store" }>; staff: StaffContext; slug: string };

function asDraft(value: unknown): CommerceDraft | null {
  if (!value || typeof value !== "object" || !("fields" in value) || !("name" in value)) return null;
  return value as CommerceDraft;
}

export async function readCommerceDraft(jobId: string) {
  const generation = await readGeneration(jobId);
  if (!generation?.output || typeof generation.output !== "object") return null;
  const output = generation.output as { commerce?: unknown };
  return { generation, draft: asDraft(output.commerce) };
}

export async function editDraft(gate: Gate, jobId: string, draft: CommerceDraft) {
  const current = await readCommerceDraft(jobId);
  if (!current || !canReadSession(gate, current.generation.storeId)) throw new GenerationActionError("Draft was not found", 404);
  const output = { ...(current.generation.output as Record<string, unknown>), commerce: draft };
  await saveGenerationEdits(jobId, output);
  return draft;
}

export async function approveDraftField(gate: Gate, jobId: string, key: string) {
  const current = await readCommerceDraft(jobId);
  if (!current?.draft) throw new GenerationActionError("Draft was not found", 404);
  return editDraft(gate, jobId, approveField(current.draft, key));
}

export async function regenerateDraft(gate: Gate, sessionId: string, scope: string, keys: string[], idempotencyKey: string) {
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new GenerationActionError("Draft was not found", 404);
  const [prior] = await db
    .select({ id: aiGenerationJobs.id })
    .from(aiGenerationJobs)
    .where(eq(aiGenerationJobs.sessionId, sessionId))
    .orderBy(desc(aiGenerationJobs.createdAt))
    .limit(1);
  const previous = prior ? (await readCommerceDraft(prior.id))?.draft ?? null : null;
  const started = await startCommerceGeneration(gate, sessionId, idempotencyKey);
  if (started.run) await processGeneration(started.job.id, "commerce");
  const next = await readCommerceDraft(started.job.id);
  if (!next?.draft) throw new GenerationActionError(started.job.errorMessage || "Generation did not return product details.", 502);
  if (!previous || scope === "all") {
    const merged = previous ? mergeGeneratedDraft(previous, next.draft, "all", []) : next.draft;
    if (previous) await editDraft(gate, started.job.id, merged);
    return { ...next, draft: merged };
  }
  const merged = mergeGeneratedDraft(previous, next.draft, scope, keys);
  await editDraft(gate, started.job.id, merged);
  return { ...next, draft: merged };
}

export async function publishDraft(gate: Gate, jobId: string, publish: boolean, instagram: boolean) {
  if (!canPublish(gate.staff.role)) throw new GenerationActionError("Only an owner or administrator can save this product.", 403);
  const current = await readCommerceDraft(jobId);
  if (!current?.draft || !canReadSession(gate, current.generation.storeId)) throw new GenerationActionError("Draft was not found", 404);
  const draft = current.draft;
  if (publish && draftNeedsAttention(draft)) {
    throw new GenerationActionError("Approve every field that needs verification, and fill any missing field, before publishing.", 400);
  }
  if (!draft.name || !draft.subtitle || !draft.description || !draft.priceKes || draft.colours.length === 0 || draft.departments.length === 0) {
    throw new GenerationActionError("Name, subtitle, description, price, colour, and category are required.", 400);
  }
  const session = await readUploadSession(current.generation.sessionId);
  if (!session) throw new GenerationActionError("Draft was not found", 404);
  const sizes = draft.sizes.length > 0 ? draft.sizes : ["One size"];
  const colours = draft.colours;
  const stock = colours.flatMap((colour) =>
    sizes.map((size) => {
      const row = draft.stock.find((item) => item.colorName.toLowerCase() === colour.name.toLowerCase() && item.sizeLabel.toLowerCase() === size.toLowerCase());
      return { colourName: colour.name, sizeLabel: size, quantity: row?.quantity ?? 0, hidden: false };
    }),
  );
  await replaceUploadDetails(session.id, {
    sellingPriceCents: kesToCents(draft.priceKes),
    additionalPrompt: session.additionalPrompt,
    colours: colours.map((colour, index) => ({ id: session.colours[index]?.id, name: colour.name, hex: colour.hex })),
    sizes: sizes.map((label) => ({ label })),
    stock,
  });
  const saved = await saveGeneratedCatalogue(gate, jobId, {
    publish,
    copy: {
      name: draft.name,
      subtitle: draft.subtitle,
      description: draft.description,
      category: draft.departments[0]?.category || "General",
      gender: draft.gender,
      kids: draft.kids,
      departments: draft.departments.map((entry) => entry.department),
      tags: draft.tags,
    },
    departments: draft.departments.map((entry) => ({ department: entry.department, category: entry.category || "General" })),
    deliveryReturns: draft.deliveryReturns,
    compareAtKes: draft.compareAtKes,
    membersOnly: draft.membersOnly,
    badge: draft.badge,
    sku: draft.sku,
    barcode: draft.barcode,
    weight: draft.weight,
    seoTitle: draft.seoTitle,
    seoDescription: draft.seoDescription,
    marketing: draft.marketing || undefined,
  });
  if (saved.alreadySaved) return { productId: saved.productId, instagram: { skipped: true }, alreadySaved: true };
  await recordWebsitePost(gate.studio.storeId, saved.productId, publish ? "published" : "draft", "", `website:${jobId}`);
  let instagramResult: { ok?: boolean; skipped?: boolean; detail?: string } = { skipped: true };
  if (publish && instagram) {
    const [image] = await db.select({ image: productImages.image }).from(productImages).where(eq(productImages.productId, saved.productId)).limit(1);
    const imageKey = image?.image;
    if (imageKey) {
      const caption = (draft.marketing ?? "").trim() || [draft.name, draft.subtitle, draft.description, `KES ${draft.priceKes.toLocaleString("en-KE")}`].filter(Boolean).join("\n\n");
      instagramResult = await publishInstagram({ storeId: gate.studio.storeId, productId: saved.productId, imageKey, caption, operationKey: `instagram:${jobId}` });
    }
  }
  return { productId: saved.productId, instagram: instagramResult };
}
