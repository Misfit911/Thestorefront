import { z } from "zod";
import { createTrialShop } from "@/lib/commerce/accounts";
import { isCountry, isIndustry } from "@/lib/industries";
import { isPlanId } from "@/lib/plans";
import { issueVerificationCode } from "@/lib/commerce/verify";
import { sendVerificationCode } from "@/lib/email";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const schema = z.object({
  fullName: z.string().trim().min(2).max(120),
  email: z.string().trim().email().max(200),
  password: z.string().min(8).max(200),
  shopName: z.string().trim().min(2).max(80),
  industry: z.string().trim().refine(isIndustry, "Choose your industry"),
  country: z.string().trim().refine(isCountry, "Choose a country"),
  plan: z.string().trim().refine(isPlanId, "Choose a package"),
});

export async function POST(request: Request) {
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!rateLimit(`staff-signup:${ip}`, 5, 60 * 60 * 1000)) {
    return Response.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });
  }
  const parsed = schema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the account details" }, { status: 400 });
  const created = await createTrialShop({ ...parsed.data, verified: false, deferShop: true });
  if ("error" in created) return Response.json({ error: created.error }, { status: 400 });
  const issued = await issueVerificationCode(created.userId);
  if ("error" in issued) return Response.json({ error: issued.error }, { status: 429 });
  const sent = await sendVerificationCode({ to: parsed.data.email, code: issued.code });
  if (!sent) return Response.json({ pending: true, email: parsed.data.email, error: "The verification email could not be sent. Use Resend code." }, { status: 200 });
  return Response.json({ pending: true, email: parsed.data.email });
}
