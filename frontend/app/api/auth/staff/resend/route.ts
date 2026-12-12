import { z } from "zod";
import { issueVerificationCode } from "@/lib/commerce/verify";
import { findStaffByEmail } from "@/lib/db/ai-studio";
import { sendVerificationCode } from "@/lib/email";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const schema = z.object({ email: z.string().trim().email().max(200) });

export async function POST(request: Request) {
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!rateLimit(`staff-resend:${ip}`, 8, 60 * 60 * 1000)) {
    return Response.json({ error: "Too many codes. Wait an hour and try again." }, { status: 429 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: "Enter the email address." }, { status: 400 });
  const user = await findStaffByEmail(parsed.data.email.toLowerCase());
  // A verified account that has no shop yet is stuck mid-signup, so let it request a new code.
  if (!user || (user.emailVerifiedAt && user.storeId)) return Response.json({ ok: true });
  const issued = await issueVerificationCode(user.id);
  if ("error" in issued) return Response.json({ error: issued.error }, { status: 429 });
  const sent = await sendVerificationCode({ to: user.email, code: issued.code });
  if (!sent) return Response.json({ error: "The verification email could not be sent." }, { status: 502 });
  return Response.json({ ok: true });
}
