import { requireCommerce } from "@/lib/commerce/access";
import { listActivity } from "@/lib/commerce/activity";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const url = new URL(request.url);
  const activity = await listActivity(access.store.id, {
    q: url.searchParams.get("q") ?? "",
    type: url.searchParams.get("type") ?? "all",
    status: url.searchParams.get("status") ?? "all",
    from: url.searchParams.get("from") ?? "",
    to: url.searchParams.get("to") ?? "",
    page: Number(url.searchParams.get("page") || 1),
    pageSize: Number(url.searchParams.get("pageSize") || 12),
  });
  return Response.json(activity);
}
