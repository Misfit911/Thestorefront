import { requireCommerce } from "@/lib/commerce/access";
import { authorizeCommerceOrStoreAdmin } from "@/lib/commerce/editor-auth";
import { logStudioError, safeStudioErrorResponse } from "@/lib/commerce/errors";
import { listChannels, recentPosts, requestChannelConnection } from "@/lib/commerce/instagram";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE_HEADERS = { "Cache-Control": "no-store" };

function authErrorResponse(error: string, status: number) {
  const headers: Record<string, string> =
    status === 503 ? { ...NO_STORE_HEADERS, "Retry-After": "10" } : NO_STORE_HEADERS;
  return Response.json({ error }, { status, headers });
}

export async function GET(request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    slug = (await context.params).slug;
    const access = await authorizeCommerceOrStoreAdmin(slug);
    if (!access.ok) return authErrorResponse(access.error, access.status);

    const url = new URL(request.url);
    const rawPage = Number(url.searchParams.get("page") || 1);
    const rawPageSize = Number(url.searchParams.get("pageSize") || 20);
    const page = Number.isFinite(rawPage) ? Math.max(1, Math.trunc(rawPage)) : 1;
    const pageSize = Number.isFinite(rawPageSize) ? Math.min(48, Math.max(1, Math.trunc(rawPageSize))) : 20;

    const channels = await listChannels(access.store.id);

    let degraded = false;
    let feed = { total: 0, page, pageSize, posts: [] as Awaited<ReturnType<typeof recentPosts>>["posts"] };
    try {
      feed = await recentPosts(access.store.id, {
        q: url.searchParams.get("q") ?? "",
        provider: url.searchParams.get("provider") ?? "all",
        status: url.searchParams.get("status") ?? "all",
        page,
        pageSize,
      });
    } catch (error) {
      degraded = true;
      logStudioError(
        { scope: "studio.channels.recentPosts", slug: access.store.slug, storeId: access.store.id },
        error,
      );
    }

    return Response.json(
      degraded ? { channels, ...feed, degraded: true } : { channels, ...feed },
      { headers: NO_STORE_HEADERS },
    );
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.channels.get", { slug });
  }
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    slug = (await context.params).slug;
    const access = await requireCommerce(slug);
    if (!access.ok) return authErrorResponse(access.error, access.status);
    const body = (await request.json().catch(() => ({}))) as { provider?: string };
    const provider = body.provider === "facebook" ? "facebook" : "instagram";
    const result = await requestChannelConnection(access.store.id, provider);
    if ("error" in result) {
      return Response.json(
        { error: result.error, missingLink: "missingLink" in result },
        { status: 400, headers: NO_STORE_HEADERS },
      );
    }
    return Response.json(result, { headers: NO_STORE_HEADERS });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.channels.post", { slug });
  }
}
