import { after } from "next/server";
import { requireCommerce, shopCapacity } from "@/lib/commerce/access";
import { activeBatch, addBatchProduct, batchState, createBatch, drainBatch, markBatchRunning } from "@/lib/commerce/batches";
import { GenerationActionError } from "@/lib/ai-studio/run-generation";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const body = (await request.json().catch(() => ({}))) as { batchId?: string };
  try {
    const capacity = await shopCapacity(access.store.id, access.store.plan);
    if (!body.batchId && capacity.left === 0) return Response.json({ error: capacity.message }, { status: 400 });
    if (!body.batchId) {
      const existing = await activeBatch(access.gate);
      if (existing && (existing.status === "pending" || existing.status === "running")) return Response.json({ id: existing.id });
    }
    if (body.batchId) {
      const state = await batchState(access.gate, body.batchId);
      if (!state) return Response.json({ error: "Batch was not found" }, { status: 404 });
      if (capacity.left != null && state.items.length >= capacity.left) {
        return Response.json({ error: capacity.message }, { status: 400 });
      }
      const session = await addBatchProduct(access.gate, body.batchId);
      return Response.json({ session, state: await batchState(access.gate, body.batchId) });
    }
    const created = await createBatch(access.gate, 1);
    return Response.json(created);
  } catch (error) {
    if (error instanceof GenerationActionError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "The batch could not be started" }, { status: 500 });
  }
}

export async function PUT(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const body = (await request.json().catch(() => ({}))) as { batchId?: string };
  if (!body.batchId) return Response.json({ error: "Choose a batch" }, { status: 400 });
  try {
    await markBatchRunning(access.gate, body.batchId);
  } catch (error) {
    if (error instanceof GenerationActionError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "Generation could not start" }, { status: 500 });
  }
  const batchId = body.batchId;
  after(async () => {
    await drainBatch(access.gate, batchId).catch((error) => console.error("batch", error));
  });
  return Response.json({ ok: true });
}
