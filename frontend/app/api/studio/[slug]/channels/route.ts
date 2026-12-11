import { requireCommerce } from "@/lib/commerce/access";
import { connectInstagram, listChannels, recentPosts } from "@/lib/commerce/instagram";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const url = new URL(request.url);
  const [channels, feed] = await Promise.all([
    listChannels(access.store.id),
    recentPosts(access.store.id, {
      q: url.searchParams.get("q") ?? "",
      provider: url.searchParams.get("provider") ?? "all",
      status: url.searchParams.get("status") ?? "all",
      page: Number(url.searchParams.get("page") || 1),
      pageSize: Number(url.searchParams.get("pageSize") || 20),
    }),
  ]);
  return Response.json({ channels, ...feed });
}

export async function POST(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  if (access.gate.staff.role !== "owner" && access.gate.staff.role !== "administrator") {
    return Response.json({ error: "An owner or administrator connects channels" }, { status: 403 });
  }
  const result = await connectInstagram(access.store.id);
  if ("error" in result) return Response.json({ error: result.error }, { status: 400 });
  if ("requested" in result) return Response.json({ notice: result.message, channels: await listChannels(access.store.id) });
  return Response.json({ channels: await listChannels(access.store.id) });
}
