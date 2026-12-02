import { passwordResetRequestSchema } from "@/lib/ai-studio/validators";
import { createPasswordReset } from "@/lib/db/ai-studio";
import { sendStaffAccessEmail } from "@/lib/email";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { absoluteUrl } from "@/lib/site";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!rateLimit(`staff-reset-request:${ip}`, 5, 60 * 60 * 1000)) {
    return Response.json({ ok: true });
  }
  const parsed = passwordResetRequestSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ ok: true });
  const email = parsed.data.email.toLowerCase();
  if (!rateLimit(`staff-reset-email:${email}`, 3, 60 * 60 * 1000)) return Response.json({ ok: true });
  const reset = await createPasswordReset(email);
  if (reset && process.env.RESEND_API_KEY && process.env.EMAIL_FROM) {
    await sendStaffAccessEmail({
      to: reset.email,
      fullName: reset.fullName,
      link: absoluteUrl(`/staff/reset?token=${reset.token}`),
    });
  }
  return Response.json({ ok: true });
}
