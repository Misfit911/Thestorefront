import { requireCommerce } from "@/lib/commerce/access";
import { listActivity } from "@/lib/commerce/activity";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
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
    const url = new URL(request.url);
    const rawPage = Number(url.searchParams.get("page") || 1);
    const rawPageSize = Number(url.searchParams.get("pageSize") || 12);
    const activity = await listActivity(access.store.id, {
      q: url.searchParams.get("q") ?? "",
      type: url.searchParams.get("type") ?? "all",
      status: url.searchParams.get("status") ?? "all",
      from: url.searchParams.get("from") ?? "",
      to: url.searchParams.get("to") ?? "",
      page: Number.isFinite(rawPage) ? Math.max(1, Math.trunc(rawPage)) : 1,
      pageSize: Number.isFinite(rawPageSize) ? Math.min(48, Math.max(1, Math.trunc(rawPageSize))) : 12,
    });
    return Response.json(activity, { headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.activity.get", { slug });
  }
}
