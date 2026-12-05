import { z } from "zod";
import { setStaffCookie } from "@/lib/ai-studio/guard";
import { createTrialShop, sessionForUser } from "@/lib/commerce/accounts";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const schema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200),
  shopName: z.string().trim().min(2).max(80),
});

export async function POST(request: Request) {
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!rateLimit(`staff-signup:${ip}`, 5, 60 * 60 * 1000)) {
    return Response.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the account details" }, { status: 400 });
  const created = await createTrialShop(parsed.data);
  if ("error" in created) return Response.json({ error: created.error }, { status: 400 });
  const session = await sessionForUser(created.userId, request);
  await setStaffCookie(session.token);
  return Response.json({ slug: created.slug });
}
