import { sendPushToUser } from "@/lib/alerts";
import { requireCommerce } from "@/lib/commerce/access";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function POST(_request: Request, context: { params: Promise<{ slug: string }> }) {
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
    const result = await sendPushToUser(access.store.id, access.gate.staff.userId, {
      title: "Studio",
      body: "This is a test notification.",
      url: `/${slug}/studio`,
      storeId: access.store.id,
    });
    if (!result || result.sent === 0) {
      return Response.json({ error: "Turn on notifications for this shop before sending a test." }, { status: 400, headers: NO_STORE });
    }
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.pushTest.post", { slug });
  }
}
