import { sendPushToUser } from "@/lib/alerts";
import { requireCommerce } from "@/lib/commerce/access";

export const runtime = "nodejs";

export async function POST(_request: Request, context: { params: Promise<{ slug: string }> }) {
  const { slug } = await context.params;
  const access = await requireCommerce(slug);
  if (!access.ok) return Response.json({ error: access.error }, { status: access.status });
  const result = await sendPushToUser(access.store.id, access.gate.staff.userId, {
    title: "Commerce Studio",
    body: "This is a test notification.",
    url: `/${slug}/studio`,
    storeId: access.store.id,
  });
  if (!result || result.sent === 0) return Response.json({ error: "Turn on notifications for this shop before sending a test." }, { status: 400 });
  return Response.json({ ok: true });
}
