import { desc, eq } from "drizzle-orm";
import { decryptSecret } from "@/lib/ai-studio/crypto";
import { providerFailureMessage } from "@/lib/ai-studio/fallback";
import { createAiProvider } from "@/lib/ai-studio/providers";
import { GenerationActionError, processGeneration, startCommerceGeneration } from "@/lib/ai-studio/run-generation";
import { saveGeneratedCatalogue } from "@/lib/ai-studio/save-generation";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import type { ProviderKind } from "@/lib/ai-studio/validators";
import { providerReady } from "@/lib/ai-studio/validators";
import type { StaffContext, StudioContext } from "@/lib/ai-studio/guard";
import { activeGeneration, failGenerationJob, readGeneration, saveGenerationEdits } from "@/lib/db/ai-generations";
import { listProviders, providerSecret } from "@/lib/db/ai-studio";
import { db } from "@/lib/db";
import { aiGenerationJobs, productImages } from "@/lib/db/schema";
import { applyNamedColourGroups, readUploadSession, replaceUploadDetails, retagOrphanPhotos } from "@/lib/db/ai-uploads";
import { approveField, buildPublishVariants, draftNeedsAttention, effectiveAttributes, mergeGeneratedDraft, stockIsSellable, type CommerceDraft } from "@/lib/commerce/draft";
import { canPublish } from "@/lib/commerce/access";
import { publishFacebook, publishInstagram, recordWebsitePost } from "@/lib/commerce/instagram";
import { variantRules } from "@/lib/industries";
import { kesToCents } from "@/lib/money";
import { getStoreById } from "@/lib/db/queries";
import { productPath, siteOrigin } from "@/lib/site";
import { finalizeCaptionForPublish, socialCaptionText } from "@/lib/social-captions";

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
  if (draft.colours.some((colour) => colour.id)) {
    await applyNamedColourGroups(current.generation.sessionId, draft.colours);
  }
  return draft;
}

export async function approveDraftField(gate: Gate, jobId: string, key: string) {
  const current = await readCommerceDraft(jobId);
  if (!current?.draft) throw new GenerationActionError("Draft was not found", 404);
  return editDraft(gate, jobId, approveField(current.draft, key));
}

async function assertModelConnected() {
  const providers = await listProviders();
  const primary = providers.find((provider) => provider.enabled && provider.isDefault && providerReady(provider));
  if (!primary) throw new GenerationActionError("The model is not connected.", 400);
  const row = await providerSecret(primary.id);
  if (!row) throw new GenerationActionError("The model is not connected.", 400);
  try {
    const provider = await createAiProvider({
      kind: row.kind as ProviderKind,
      apiKey: decryptSecret(row),
      model: row.model,
      endpoint: row.endpoint,
    });
    const result = await provider.testConnection();
    if (!result.ok) throw new GenerationActionError(providerFailureMessage(result.category), 400);
  } catch (error) {
    if (error instanceof GenerationActionError) throw error;
    throw new GenerationActionError("The model is not connected.", 400);
  }
}

export async function retryFailedDraft(gate: Gate, sessionId: string, idempotencyKey: string) {
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new GenerationActionError("Draft was not found", 404);
  await assertModelConnected();
  const running = await activeGeneration(sessionId);
  if (running) await failGenerationJob(running.id, "cancelled", "Stopped so this product can be generated again.", running.startedAt);
  return regenerateDraft(gate, sessionId, "all", [], idempotencyKey);
}

export function resolveGenerationFailureMessage(
  next: { generation?: { errorMessage?: string | null } | null } | null,
  freshJob: { errorMessage?: string | null } | null,
  fallbackJob?: { errorMessage?: string | null } | null,
) {
  return next?.generation?.errorMessage || freshJob?.errorMessage || fallbackJob?.errorMessage || "Generation did not return product details.";
}

export async function regenerateDraft(
  gate: Gate,
  sessionId: string,
  scope: string,
  keys: string[],
  idempotencyKey: string,
  options?: { overwriteCaptions?: boolean },
) {
  const session = await readUploadSession(sessionId);
  if (!session || !canReadSession(gate, session.storeId)) throw new GenerationActionError("Draft was not found", 404);
  const shop = await getStoreById(session.storeId);
  const industry = shop?.industry ?? "apparel";
  const [prior] = await db
    .select({ id: aiGenerationJobs.id })
    .from(aiGenerationJobs)
    .where(eq(aiGenerationJobs.sessionId, sessionId))
    .orderBy(desc(aiGenerationJobs.createdAt))
    .limit(1);
  const previous = prior ? (await readCommerceDraft(prior.id))?.draft ?? null : null;
  const started = await startCommerceGeneration(gate, sessionId, idempotencyKey);
  const existingCopy = previous
    ? {
        ...(previous.fields.name === "edited" || previous.fields.name === "approved" || previous.fields.name === "provided" ? { name: previous.name } : {}),
        ...(previous.fields.subtitle === "edited" || previous.fields.subtitle === "approved" || previous.fields.subtitle === "provided" ? { subtitle: previous.subtitle } : {}),
        ...(previous.fields.description === "edited" || previous.fields.description === "approved" || previous.fields.description === "provided" ? { description: previous.description } : {}),
        ...(previous.fields.seoTitle === "edited" || previous.fields.seoTitle === "approved" || previous.fields.seoTitle === "provided" ? { seoTitle: previous.seoTitle } : {}),
        ...(previous.fields.seoDescription === "edited" || previous.fields.seoDescription === "approved" || previous.fields.seoDescription === "provided" ? { seoDescription: previous.seoDescription } : {}),
        ...(Object.keys(previous.details ?? {}).length > 0 ? { details: previous.details } : {}),
      }
    : undefined;
  if (started.run) await processGeneration(started.job.id, "commerce", existingCopy);
  const next = await readCommerceDraft(started.job.id);
  if (!next?.draft) {
    const freshJob = await readGeneration(started.job.id);
    throw new GenerationActionError(resolveGenerationFailureMessage(next, freshJob, started.job), 502);
  }
  if (!previous || scope === "all") {
    const merged = previous
      ? mergeGeneratedDraft(previous, next.draft, "all", [], industry, options)
      : next.draft;
    if (previous) await editDraft(gate, started.job.id, merged);
    return { ...next, draft: merged };
  }
  const merged = mergeGeneratedDraft(previous, next.draft, scope, keys, industry, options);
  await editDraft(gate, started.job.id, merged);
  return { ...next, draft: merged };
}

export async function publishDraft(gate: Gate, jobId: string, channel: "draft" | "website" | "instagram" | "facebook" | "all") {
  if (!canPublish(gate.staff.role)) throw new GenerationActionError("Only an owner or administrator can save this product.", 403);
  const current = await readCommerceDraft(jobId);
  if (!current?.draft || !canReadSession(gate, current.generation.storeId)) throw new GenerationActionError("Draft was not found", 404);
  const shop = await getStoreById(current.generation.storeId);
  const rules = variantRules(shop?.industry ?? "apparel", effectiveAttributes(current.draft, shop?.industry ?? "apparel"));
  const draft = channel === "draft"
    ? {
        ...current.draft,
        name: current.draft.name.trim() || "Untitled draft",
        subtitle: current.draft.subtitle.trim() || "Draft",
        description: current.draft.description.trim() || "Saved from Product Studio.",
        priceKes: current.draft.priceKes && current.draft.priceKes > 0 ? current.draft.priceKes : 1,
      }
    : current.draft;
  const website = channel === "website" || channel === "all";
  const instagram = channel === "instagram" || channel === "all";
  const facebook = channel === "facebook" || channel === "all";
  if ((instagram || facebook) && !website) {
    throw new GenerationActionError("Publish this product to the shop first before posting to social channels.", 400);
  }
  if (channel !== "draft" && draftNeedsAttention(draft, rules)) {
    throw new GenerationActionError("Review every field marked verify before publishing.", 400);
  }
  const departments = draft.departments.filter((entry) => entry.department.trim() && entry.category.trim());
  const built = buildPublishVariants(draft, rules);
  const { colours, variantColours, unionSizes, sizes, sizesForColourName } = built;
  if (channel !== "draft") {
    const missingCore = !draft.name.trim() || !draft.subtitle.trim() || !draft.description.trim() || !draft.priceKes || departments.length === 0;
    const missingColour = rules.colour && colours.length === 0;
    const missingSize = rules.size && variantColours.every((colour) => sizesForColourName(colour.name).length === 0);
    if (missingCore || missingColour || missingSize) {
      throw new GenerationActionError("Name, subtitle, description, price, department, and a stock quantity are required.", 400);
    }
    if (!stockIsSellable({ colours, sizes, stock: draft.stock }, rules)) {
      throw new GenerationActionError("Enter a stock quantity above 0 before publishing.", 400);
    }
  }
  let session = await readUploadSession(current.generation.sessionId);
  if (!session) throw new GenerationActionError("Draft was not found", 404);
  if (draft.colours.some((colour) => colour.id)) {
    session = (await applyNamedColourGroups(session.id, draft.colours)) ?? session;
  }
  await retagOrphanPhotos(session.id, colours.map((colour) => colour.name));
  const colourRows = colours.length > 0 ? colours : [];
  let stock = built.stock;
  if (channel === "draft" && stock.every((row) => row.quantity <= 0)) {
    stock = [{ colourName: colourRows[0]?.name ?? "", sizeLabel: sizesForColourName(colourRows[0]?.name ?? "")[0] ?? "", quantity: 1, hidden: false }];
  }
  if (colours.length > 0) {
    const sessionSizes = (unionSizes.length > 0 ? unionSizes : ["One size"]);
    await replaceUploadDetails(session.id, {
      sellingPriceCents: kesToCents(draft.priceKes ?? 0),
      additionalPrompt: session.additionalPrompt,
      colours: colours.map((colour) => {
        const match = session.colours.find((item) => item.id === colour.id) ?? session.colours.find((item) => item.name.trim().toLowerCase() === colour.name.trim().toLowerCase());
        return { id: match?.id, name: colour.name, hex: /^#[0-9a-fA-F]{6}$/.test(colour.hex) ? colour.hex : "#111111" };
      }),
      sizes: sessionSizes.map((label) => ({ label })),
      stock: colours.flatMap((colour) => {
        const labels = sizesForColourName(colour.name);
        const owned = new Set((labels.length > 0 ? labels : [""]).map((label) => label.trim().toLowerCase()));
        return sessionSizes.map((size) => {
          const sizeKey = size.trim().toLowerCase();
          const row = stock.find(
            (item) =>
              item.colourName.trim().toLowerCase() === colour.name.trim().toLowerCase() &&
              (item.sizeLabel.trim().toLowerCase() === sizeKey || (!item.sizeLabel.trim() && size === "One size")),
          );
          const hidden = row ? row.hidden : unionSizes.length > 0 && !owned.has(sizeKey);
          return { colourName: colour.name, sizeLabel: size, quantity: hidden ? 0 : (row?.quantity ?? 0), hidden };
        });
      }),
    });
  }
  const saved = await saveGeneratedCatalogue(gate, jobId, {
    publish: website,
    copy: {
      name: draft.name,
      subtitle: draft.subtitle,
      description: draft.description,
      category: departments[0]?.category || "General",
      gender: draft.gender,
      kids: draft.kids,
      departments: departments.map((entry) => entry.department),
      tags: draft.tags,
    },
    departments,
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
    socialCaptions: draft.socialCaptions,
    details: draft.details,
    imageLinks: draft.imageLinks ?? [],
    priceCents: kesToCents(draft.priceKes ?? 1),
    variants: {
      colours: colourRows.map((colour) => ({ name: colour.name, hex: /^#[0-9a-fA-F]{6}$/.test(colour.hex) ? colour.hex : "#111111" })),
      sizes: unionSizes.map((label) => ({ label })),
      stock,
    },
    variantAttributes: effectiveAttributes(draft, shop?.industry ?? "apparel"),
  });
  if (saved.alreadySaved) return { productId: saved.productId, results: [{ channel: "Shop", provider: "website", ok: true, detail: "Already saved." }], alreadySaved: true };
  await recordWebsitePost(gate.studio.storeId, saved.productId, website ? "published" : "draft", "", `website:${jobId}`);
  const results: { channel: string; provider: string; ok: boolean; skipped?: boolean; detail: string }[] = [
    { channel: "Shop", provider: "website", ok: true, detail: website ? "Published on the shop." : "Saved as a draft." },
  ];
  if (instagram || facebook) {
    const images = await db.select({ image: productImages.image }).from(productImages).where(eq(productImages.productId, saved.productId));
    const imageKeys = images.map((row) => row.image).filter(Boolean);
    const shopUrl = `${siteOrigin()}${productPath(gate.slug, saved.productId)}`;
    const fallback = {
      listingKind: "product" as const,
      name: draft.name,
      subtitle: draft.subtitle,
      description: draft.description,
      priceMajor: draft.priceKes && draft.priceKes > 0 ? draft.priceKes : null,
      currency: shop?.currency || "KES",
    };
    if (instagram) {
      if (!imageKeys.length) {
        results.push({ channel: "Instagram", provider: "instagram", ok: false, detail: "Instagram needs a photograph." });
      } else {
        const finalized = finalizeCaptionForPublish("instagram", socialCaptionText(draft.socialCaptions, "instagram"), shopUrl, fallback);
        if (!finalized.ok) {
          results.push({ channel: "Instagram", provider: "instagram", ok: false, detail: finalized.errors.join(" ") });
        } else {
          const posted = await publishInstagram({ storeId: gate.studio.storeId, productId: saved.productId, imageKeys, caption: finalized.caption, operationKey: `instagram:${jobId}` });
          const skipped = "skipped" in posted && posted.skipped === true;
          results.push({ channel: "Instagram", provider: "instagram", ok: posted.ok === true, ...(skipped ? { skipped: true } : {}), detail: "detail" in posted && posted.detail ? posted.detail : posted.ok ? "Posted to Instagram." : "Instagram is not connected." });
        }
      }
    }
    if (facebook) {
      if (!imageKeys.length) {
        results.push({ channel: "Facebook", provider: "facebook", ok: false, detail: "Facebook needs a photograph." });
      } else {
        const finalized = finalizeCaptionForPublish("facebook", socialCaptionText(draft.socialCaptions, "facebook"), shopUrl, fallback);
        if (!finalized.ok) {
          results.push({ channel: "Facebook", provider: "facebook", ok: false, detail: finalized.errors.join(" ") });
        } else {
          const posted = await publishFacebook({ storeId: gate.studio.storeId, productId: saved.productId, imageKeys, caption: finalized.caption, operationKey: `facebook:${jobId}` });
          const skipped = "skipped" in posted && posted.skipped === true;
          results.push({ channel: "Facebook", provider: "facebook", ok: posted.ok === true, ...(skipped ? { skipped: true } : {}), detail: "detail" in posted && posted.detail ? posted.detail : posted.ok ? "Posted to Facebook." : "Facebook is not connected." });
        }
      }
    }
  }
  return { productId: saved.productId, results };
}
