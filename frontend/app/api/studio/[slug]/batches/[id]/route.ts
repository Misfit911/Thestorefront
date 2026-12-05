import { requireCommerce } from "@/lib/commerce/access";
import { batchState, continueBatch } from "@/lib/commerce/batches";
import { saveProductNotes } from "@/lib/commerce/batches";
import { readSellerInput } from "@/lib/commerce/draft";
import { GenerationActionError } from "@/lib/ai-studio/run-generation";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  if (id === "active") {
    const { activeBatch } = await import("@/lib/commerce/batches");
    const state = await activeBatch(access.gate);
    if (state && (state.status === "running" || state.status === "pending")) {
      await continueBatch(access.gate, state.id).catch(() => undefined);
    }
    return Response.json({ batch: state ? await batchState(access.gate, state.id) : null });
  }
  const state = await batchState(access.gate, id);
  if (!state) return Response.json({ error: "Batch was not found" }, { status: 404 });
  if (state.status === "running" || state.status === "pending") await continueBatch(access.gate, id).catch(() => undefined);
  return Response.json({ batch: await batchState(access.gate, id) });
}

export async function PATCH(request: Request, context: { params: Promise<{ slug: string; id: string }> }) {
  const { slug, id } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const body = await request.json().catch(() => null);
  try {
    const session = await saveProductNotes(access.gate, id, readSellerInput(body));
    return Response.json({ session });
  } catch (error) {
    if (error instanceof GenerationActionError) return Response.json({ error: error.message }, { status: error.status });
    console.error(error);
    return Response.json({ error: "Notes could not be saved" }, { status: 500 });
  }
}
