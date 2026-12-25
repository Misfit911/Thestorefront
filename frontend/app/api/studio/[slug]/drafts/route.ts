import { requireCommerce } from "@/lib/commerce/access";
import { removeBatchItem } from "@/lib/commerce/batches";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";
import { withIdempotency } from "@/lib/commerce/idempotency";
import { approveDraftField, editDraft, publishDraft, readCommerceDraft, regenerateDraft, retryFailedDraft } from "@/lib/commerce/publish";
import { approveField, draftNeedsAttention, effectiveAttributes, mergeGeneratedDraft, stockIsSellable, type CommerceDraft } from "@/lib/commerce/draft";
import { saveUnfinishedSession } from "@/lib/ai-studio/save-generation";
// import type { CommerceDraft } from "@/lib/commerce/draft";
import { GenerationActionError } from "@/lib/ai-studio/run-generation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    slug = (await context.params).slug;
    const access = await requireCommerce(slug);
    if (!access.ok) {
      return Response.json(
        { error: access.error },
        { status: access.status, headers: access.status === 503 ? { ...NO_STORE, "Retry-After": "10" } : NO_STORE },
      );
    }
    const body = (await request.json().catch(() => null)) as {
    action?: string;
    jobId?: string;
    sessionId?: string;
    batchId?: string;
    key?: string;
    draft?: CommerceDraft;
    scope?: string;
    keys?: string[];
    publish?: boolean;
    instagram?: boolean;
    channel?: "draft" | "website" | "instagram" | "facebook" | "all";
    idempotencyKey?: string;
    overwriteCaptions?: boolean;
  } | null;
    if (body?.action === "edit" && body.jobId && body.draft) {
      return Response.json({ draft: await editDraft(access.gate, body.jobId, body.draft) });
    }
    if (body?.action === "approve" && body.jobId && body.key) {
      return Response.json({ draft: await approveDraftField(access.gate, body.jobId, body.key) });
    }
    if (body?.action === "retry" && body.sessionId) {
      const key = body.idempotencyKey?.trim() || request.headers.get("idempotency-key")?.trim();
      if (!key) return Response.json({ error: "This generation needs an idempotency key." }, { status: 400 });
      const result = await retryFailedDraft(access.gate, body.sessionId, key);
      return Response.json({ draft: result.draft, result });
    }
    if (body?.action === "regenerate" && body.sessionId) {
      const key = body.idempotencyKey?.trim() || request.headers.get("idempotency-key")?.trim();
      if (!key) return Response.json({ error: "This generation needs an idempotency key." }, { status: 400 });
      const result = await regenerateDraft(access.gate, body.sessionId, body.scope ?? "all", body.keys ?? [], key, {
        overwriteCaptions: body.overwriteCaptions === true,
      });
      return Response.json({ draft: result.draft, result });
    }
    if (body?.action === "discard" && body.batchId && body.sessionId) {
      const key = body.idempotencyKey?.trim() || request.headers.get("idempotency-key")?.trim() || "";
      if (!key) return Response.json({ error: "This action needs an idempotency key." }, { status: 400 });
      const result = await withIdempotency({
        key,
        storeId: access.store.id,
        userId: access.gate.staff.userId,
        operation: "studio.discard",
        payload: { action: "discard", batchId: body.batchId, sessionId: body.sessionId },
        run: async () => ({ status: 200, body: { batch: await removeBatchItem(access.gate, body.batchId!, body.sessionId!) } }),
      });
      return Response.json(result.body, { status: result.status });
    }
    if (body?.action === "keep" && body.sessionId) {
      const key = body.idempotencyKey?.trim() || request.headers.get("idempotency-key")?.trim() || "";
      if (!key) return Response.json({ error: "This action needs an idempotency key." }, { status: 400 });
      const result = await withIdempotency<Record<string, unknown>>({
        key,
        storeId: access.store.id,
        userId: access.gate.staff.userId,
        operation: "studio.keep",
        payload: { action: "keep", sessionId: body.sessionId, jobId: body.jobId ?? null },
        run: async () => {
          if (body.jobId) {
            const current = await readCommerceDraft(body.jobId);
            if (current?.draft) return { status: 200, body: { ...(await publishDraft(access.gate, body.jobId, "draft")) } };
          }
          return { status: 200, body: { ...(await saveUnfinishedSession(access.gate, body.sessionId!)) } };
        },
      });
      return Response.json(result.body, { status: result.status });
    }
    if (body?.action === "save" && body.jobId) {
      const channel = body.channel ?? (body.publish ? (body.instagram === false ? "website" : "all") : "draft");
      const key = body.idempotencyKey?.trim() || request.headers.get("idempotency-key")?.trim() || "";
      if (!key) return Response.json({ error: "This action needs an idempotency key." }, { status: 400 });
      const result = await withIdempotency({
        key,
        storeId: access.store.id,
        userId: access.gate.staff.userId,
        operation: "studio.save",
        payload: { action: "save", jobId: body.jobId, channel },
        run: async () => ({ status: 200, body: await publishDraft(access.gate, body.jobId!, channel) }),
      });
      return Response.json(result.body, { status: result.status });
    }
    return Response.json({ error: "Choose an action" }, { status: 400 });
  } catch (error) {
    if (error instanceof GenerationActionError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    return safeStudioErrorResponse(error, "studio.drafts.post", { slug });
  }
}
