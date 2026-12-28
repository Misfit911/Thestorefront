import { checkoutSchema } from "@/lib/validators";
import { jsonError } from "@/lib/http";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { currentMember } from "@/lib/members";
import { withIdempotency } from "@/lib/commerce/idempotency";
import { getStoreBySlug } from "@/lib/db/queries";
import { createPlacedOrder, OrderError, toReceipt } from "@/lib/orders";
import { cardAccount } from "@/lib/shop-methods";

export const runtime = "nodejs";

export async function POST(request: Request) {
  try {
    const ip = clientIp(request.headers.get("x-forwarded-for"));
    if (!rateLimit(`place:${ip}`, 20, 10 * 60 * 1000)) {
      throw new OrderError("Too many orders. Wait a few minutes and try again.", 429);
    }
    const input = checkoutSchema.parse(await request.json());
    const member = await currentMember(input.storeSlug);
    const store = await getStoreBySlug(input.storeSlug);
    if (!store) throw new OrderError("The store is not ready for checkout", 503);
    if (cardAccount(store)) throw new OrderError("Pay with card to place this order", 400);
    const key = input.idempotencyKey || request.headers.get("idempotency-key") || "";
    const result = await withIdempotency<Record<string, unknown>>({
      key,
      storeId: store.id,
      userId: input.email.toLowerCase(),
      operation: "order.place",
      payload: { ...input, idempotencyKey: undefined },
      run: async () => {
        const order = await createPlacedOrder(input, Boolean(member));
        const receipt = await toReceipt(order.id);
        if (!receipt) throw new OrderError("The order could not be created", 500);
        return { status: 200, body: receipt };
      },
    });
    if (result.status >= 400) return Response.json(result.body, { status: result.status });
    return Response.json(result.body);
  } catch (error) {
    return jsonError(error);
  }
}
