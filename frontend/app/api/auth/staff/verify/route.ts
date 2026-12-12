import { z } from "zod";
import { setStaffCookie } from "@/lib/ai-studio/guard";
import { openPendingShop, sessionForUser } from "@/lib/commerce/accounts";
import { storeSlugForStaff } from "@/lib/commerce/access";
import { checkVerificationCode, consumeVerificationCode } from "@/lib/commerce/verify";
import { findStaffByEmail } from "@/lib/db/ai-studio";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

const schema = z.object({
  email: z.string().trim().email().max(200),
  code: z.string().trim().regex(/^\d{6}$/),
});

export async function POST(request: Request) {
  try {
    const ip = clientIp(request.headers.get("x-forwarded-for"));
    if (!rateLimit(`staff-verify:${ip}`, 20, 15 * 60 * 1000)) {
      return Response.json({ error: "Too many attempts. Wait a few minutes." }, { status: 429 });
    }
    const parsed = schema.safeParse(await request.json().catch(() => null));
    if (!parsed.success) return Response.json({ error: "Enter the 6-digit code." }, { status: 400 });
    const checked = await checkVerificationCode(parsed.data.email, parsed.data.code);
    if ("error" in checked) return Response.json({ error: checked.error }, { status: 400 });
    const opened = await openPendingShop(checked.userId);
    if ("error" in opened) return Response.json({ error: opened.error }, { status: 400 });
    const consumed = await consumeVerificationCode(checked.userId, parsed.data.code);
    if ("error" in consumed) return Response.json({ error: consumed.error }, { status: 400 });
    const session = await sessionForUser(checked.userId, request);
    await setStaffCookie(session.token, false, "commerce");
    if (opened.slug) return Response.json({ slug: opened.slug });
    // Re-read the user so a shop opened above has its fresh storeId.
    const user = await findStaffByEmail(parsed.data.email.toLowerCase());
    if (!user) return Response.json({ error: "We could not find your account." }, { status: 500 });
    const slug = await storeSlugForStaff({
      sessionId: "",
      userId: user.id,
      email: user.email,
      fullName: user.fullName,
      role: user.role as "owner" | "administrator" | "content_editor",
      storeId: user.storeId,
    });
    if (!slug) return Response.json({ error: "Your shop could not be opened. Please try again." }, { status: 500 });
    return Response.json({ slug });
  } catch (error) {
    console.error("staff verify failed", error);
    return Response.json({ error: "We could not finish verification. Please try again." }, { status: 500 });
  }
}
