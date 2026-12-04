import { eq } from "drizzle-orm";
import { z } from "zod";
import { db } from "@/lib/db";
import { pushSubscriptions } from "@/lib/db/schema";
import { jsonError } from "@/lib/http";
import { getOrderByNumber } from "@/lib/orders";

export const runtime = "nodejs";

const schema = z.object({
  orderNumber: z.string().trim().min(1).max(40),
  email: z.string().trim().email().max(200),
  subscription: z.object({
    endpoint: z.string().url(),
    keys: z.object({ p256dh: z.string().min(1), auth: z.string().min(1) }),
  }),
});

export async function POST(request: Request) {
  try {
    const input = schema.parse(await request.json());
    const order = await getOrderByNumber(input.orderNumber);
    if (!order || order.email.toLowerCase() !== input.email.toLowerCase()) {
      return Response.json({ error: "No order found" }, { status: 404 });
    }
    await db.delete(pushSubscriptions).where(eq(pushSubscriptions.endpoint, input.subscription.endpoint));
    await db.insert(pushSubscriptions).values({
      id: crypto.randomUUID(),
      storeId: order.storeId,
      orderId: order.id,
      endpoint: input.subscription.endpoint,
      p256dh: input.subscription.keys.p256dh,
      auth: input.subscription.keys.auth,
    });
    return Response.json({ ok: true });
  } catch (error) {
    return jsonError(error);
  }
}
