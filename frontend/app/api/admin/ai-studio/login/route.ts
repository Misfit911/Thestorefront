import { denied, readStudioContext, setStaffCookie, staffFitsStudio } from "@/lib/ai-studio/guard";
import { staffLoginSchema } from "@/lib/ai-studio/validators";
import { findStaffByEmail, openStaffSession } from "@/lib/db/ai-studio";
import { verifyPassword } from "@/lib/passwords";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const studio = await readStudioContext();
  if (!studio) return denied("Sign in to Studio first", 401);
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!rateLimit(`staff-login:${ip}`, 8, 15 * 60 * 1000)) return denied("Too many attempts. Wait a few minutes.", 429);
  const parsed = staffLoginSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return denied("Enter the email and password", 400);
  const user = await findStaffByEmail(parsed.data.email.toLowerCase());
  if (!user?.passwordHash || user.disabledAt || !(await verifyPassword(parsed.data.password, user.passwordHash))) {
    return denied("Incorrect email or password", 401);
  }
  if (!user.emailVerifiedAt) return denied("Set a password from the email link before signing in", 403);
  const staff = { role: user.role as "owner" | "administrator" | "content_editor", storeId: user.storeId };
  if (!staffFitsStudio(staff, studio)) return denied("This account cannot be used in this studio", 403);
  const session = await openStaffSession({
    userId: user.id,
    userAgent: request.headers.get("user-agent") ?? "",
    ip,
  });
  await setStaffCookie(session.token);
  return Response.json({ ok: true });
}
