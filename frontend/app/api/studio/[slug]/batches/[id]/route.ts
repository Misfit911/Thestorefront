import { requireCommerce } from "@/lib/commerce/access";
import { batchState, continueBatch, saveProductNotes } from "@/lib/commerce/batches";
import { readSellerInput } from "@/lib/commerce/draft";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";
import { GenerationActionError } from "@/lib/ai-studio/run-generation";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(_request: Request, context: { params: Promise<{ slug: string; id: string }> }) {
  let slug = "";
  try {
    const params = await context.params;
    slug = params.slug;
    const id = params.id;
    const access = await requireCommerce(slug);
    if (!access.ok) {
      return Response.json(
        { error: access.error },
        { status: access.status, headers: access.status === 503 ? { ...NO_STORE, "Retry-After": "10" } : NO_STORE },
      );
    }
    if (id === "active") {
      const { activeBatch } = await import("@/lib/commerce/batches");
      const state = await activeBatch(access.gate);
      if (state && state.status === "running") {
        await continueBatch(access.gate, state.id).catch(() => undefined);
        return Response.json({ batch: await batchState(access.gate, state.id) }, { headers: NO_STORE });
      }
      return Response.json({ batch: state }, { headers: NO_STORE });
    }
    const state = await batchState(access.gate, id);
    if (!state) return Response.json({ error: "Batch was not found" }, { status: 404, headers: NO_STORE });
    if (state.status === "running") {
      await continueBatch(access.gate, id).catch(() => undefined);
      return Response.json({ batch: await batchState(access.gate, id) }, { headers: NO_STORE });
    }
    return Response.json({ batch: state }, { headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.batches.detail.get", { slug });
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ slug: string; id: string }> }) {
  let slug = "";
  try {
    const params = await context.params;
    slug = params.slug;
    const id = params.id;
    const access = await requireCommerce(slug);
    if (!access.ok) {
      return Response.json(
        { error: access.error },
        { status: access.status, headers: access.status === 503 ? { ...NO_STORE, "Retry-After": "10" } : NO_STORE },
      );
    }
    const body = await request.json().catch(() => null);
    const session = await saveProductNotes(access.gate, id, readSellerInput(body));
    return Response.json({ session }, { headers: NO_STORE });
  } catch (error) {
    if (error instanceof GenerationActionError) return Response.json({ error: error.message }, { status: error.status, headers: NO_STORE });
    return safeStudioErrorResponse(error, "studio.batches.detail.patch", { slug });
  }
}
