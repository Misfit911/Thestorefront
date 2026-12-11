import { setStaffCookie } from "@/lib/ai-studio/guard";
import { staffLoginSchema } from "@/lib/ai-studio/validators";
import { findStaffRowsByEmail, openStaffSession } from "@/lib/db/ai-studio";
import { db } from "@/lib/db";
import { stores } from "@/lib/db/schema";
import { inArray } from "drizzle-orm";
import { verifyPassword } from "@/lib/passwords";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!rateLimit(`staff-enter:${ip}`, 8, 15 * 60 * 1000)) {
    return Response.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });
  }
  const parsed = staffLoginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter the email and password" }, { status: 400 });
  const rows = await findStaffRowsByEmail(parsed.data.email.toLowerCase());
  const matches = [];
  for (const user of rows) {
    if (!user.storeId || !user.passwordHash || user.disabledAt) continue;
    if (!(await verifyPassword(parsed.data.password, user.passwordHash))) continue;
    matches.push(user);
  }
  if (matches.length === 0) return Response.json({ error: "Incorrect email or password" }, { status: 401 });
  const ready = matches.filter((user) => user.emailVerifiedAt);
  if (ready.length === 0) return Response.json({ pending: true, email: matches[0].email, error: "Enter the verification code from your email." }, { status: 403 });
  const chosen = parsed.data.storeId ? ready.find((user) => user.storeId === parsed.data.storeId) : ready.length === 1 ? ready[0] : null;
  if (!chosen && ready.length > 1) {
    const shops = await db
      .select({ id: stores.id, name: stores.companyName, slug: stores.slug })
      .from(stores)
      .where(inArray(stores.id, ready.map((user) => user.storeId!).filter(Boolean)));
    return Response.json({ shops });
  }
  if (!chosen) return Response.json({ error: "Choose the shop for this account" }, { status: 400 });
  const session = await openStaffSession({
    userId: chosen.id,
    userAgent: request.headers.get("user-agent") ?? "",
    ip,
    remember: parsed.data.remember,
  });
  await setStaffCookie(session.token, parsed.data.remember, "commerce");
  const [shop] = await db.select({ slug: stores.slug }).from(stores).where(inArray(stores.id, [chosen.storeId!])).limit(1);
  return Response.json({ slug: shop?.slug ?? null });
}
