import { passwordResetRequestSchema } from "@/lib/ai-studio/validators";
import { createPasswordReset } from "@/lib/db/ai-studio";
import { sendPasswordResetEmail } from "@/lib/email";
import { clientIp, rateLimit } from "@/lib/rate-limit";
import { authOrigin } from "@/lib/site";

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
  if (reset) {
    await sendPasswordResetEmail({
      to: reset.email,
      fullName: reset.fullName,
      link: `${authOrigin(request)}/studio/reset?token=${encodeURIComponent(reset.token)}`,
    });
  }
  return Response.json({ ok: true });
}
