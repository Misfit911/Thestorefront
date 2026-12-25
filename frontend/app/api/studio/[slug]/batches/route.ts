import { after } from "next/server";
import { requireCommerce, shopCapacity } from "@/lib/commerce/access";
import { activeBatch, addBatchProduct, batchState, createBatch, drainBatch, markBatchRunning } from "@/lib/commerce/batches";
import { logStudioError, safeStudioErrorResponse } from "@/lib/commerce/errors";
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
    const body = (await request.json().catch(() => ({}))) as { batchId?: string };
    const capacity = await shopCapacity(access.store.id, access.store.plan);
    if (!body.batchId && capacity.left === 0) return Response.json({ error: capacity.message }, { status: 400, headers: NO_STORE });
    if (!body.batchId) {
      const existing = await activeBatch(access.gate);
      if (existing && (existing.status === "pending" || existing.status === "running")) {
        return Response.json({ id: existing.id }, { headers: NO_STORE });
      }
    }
    if (body.batchId) {
      const state = await batchState(access.gate, body.batchId);
      if (!state) return Response.json({ error: "Batch was not found" }, { status: 404, headers: NO_STORE });
      if (capacity.left != null && state.items.length >= capacity.left) {
        return Response.json({ error: capacity.message }, { status: 400, headers: NO_STORE });
      }
      const session = await addBatchProduct(access.gate, body.batchId);
      return Response.json({ session, state: await batchState(access.gate, body.batchId) }, { headers: NO_STORE });
    }
    const created = await createBatch(access.gate, 1);
    return Response.json(created, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof GenerationActionError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    return safeStudioErrorResponse(error, "studio.batches.post", { slug });
  }
}

export async function PUT(request: Request, context: { params: Promise<{ slug: string }> }) {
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
    const body = (await request.json().catch(() => ({}))) as { batchId?: string };
    if (!body.batchId) return Response.json({ error: "Choose a batch" }, { status: 400, headers: NO_STORE });
    await markBatchRunning(access.gate, body.batchId);
    const batchId = body.batchId;
    after(async () => {
      await drainBatch(access.gate, batchId).catch((error) =>
        logStudioError({ scope: "studio.batches.drain", slug, storeId: access.store.id, detail: `batchId=${batchId}` }, error),
      );
    });
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof GenerationActionError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    return safeStudioErrorResponse(error, "studio.batches.put", { slug });
  }
}
