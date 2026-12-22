import { requireCommerce } from "@/lib/commerce/access";
import { authorizeCommerceOrStoreAdmin } from "@/lib/commerce/editor-auth";
import { listChannels, recentPosts, requestChannelConnection } from "@/lib/commerce/instagram";

export const runtime = "nodejs";

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await authorizeCommerceOrStoreAdmin(slug);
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

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const body = (await request.json().catch(() => ({}))) as { provider?: string };
  const provider = body.provider === "facebook" ? "facebook" : "instagram";
  const result = await requestChannelConnection(access.store.id, provider);
  if ("error" in result) return Response.json({ error: result.error, missingLink: "missingLink" in result }, { status: 400 });
  return Response.json(result);
}
