import { setStaffCookie } from "@/lib/ai-studio/guard";
import { staffLoginSchema } from "@/lib/ai-studio/validators";
import { findStaffByEmail, openStaffSession } from "@/lib/db/ai-studio";
import { storeSlugForStaff } from "@/lib/commerce/access";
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
  const user = await findStaffByEmail(parsed.data.email.toLowerCase());
  if (!user?.passwordHash || user.disabledAt || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    return Response.json({ error: "Incorrect email or password" }, { status: 401 });
  }
  if (!user.emailVerifiedAt) return Response.json({ pending: true, email: user.email, error: "Enter the verification code from your email." }, { status: 403 });
  const session = await openStaffSession({
    userId: user.id,
    userAgent: request.headers.get("user-agent") ?? "",
    ip,
  });
  await setStaffCookie(session.token);
  const slug = await storeSlugForStaff({
    sessionId: "",
    userId: user.id,
    email: user.email,
    fullName: user.fullName,
    role: user.role as "owner" | "administrator" | "content_editor",
    storeId: user.storeId,
  });
  return Response.json({ slug });
}
