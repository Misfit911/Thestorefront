import { denied, readStudioContext, setStaffCookie, staffFitsStudio } from "@/lib/ai-studio/guard";
import { staffLoginSchema } from "@/lib/ai-studio/validators";
import { findStaffRowsByEmail, openStaffSession } from "@/lib/db/ai-studio";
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
  const rows = await findStaffRowsByEmail(parsed.data.email.toLowerCase());
  const passwordMatches = [];
  for (const row of rows) {
    if (!row.passwordHash || row.disabledAt || !row.emailVerifiedAt) continue;
    if (!(await verifyPassword(parsed.data.password, row.passwordHash))) continue;
    passwordMatches.push(row);
  }
  if (passwordMatches.length === 0) return denied("Incorrect email or password", 401);
  const matches = passwordMatches.filter((row) => staffFitsStudio({ role: row.role as "owner" | "administrator" | "content_editor", storeId: row.storeId }, studio));
  const user = matches.find((row) => (studio.kind === "platform" ? !row.storeId : row.storeId === studio.storeId)) ?? null;
  if (!user) return denied("This account cannot be used in this studio", 403);
  const session = await openStaffSession({
    userId: user.id,
    userAgent: request.headers.get("user-agent") ?? "",
    ip,
    remember: parsed.data.remember,
  });
  await setStaffCookie(session.token, parsed.data.remember);
  return Response.json({ ok: true });
}
