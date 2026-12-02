import { bootstrapSchema } from "@/lib/ai-studio/validators";
import { denied, readStudioContext, setStaffCookie } from "@/lib/ai-studio/guard";
import { createFirstOwner, openStaffSession } from "@/lib/db/ai-studio";
import { clientIp, rateLimit } from "@/lib/rate-limit";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const studio = await readStudioContext();
  if (!studio || studio.kind !== "platform") return denied("Sign in to the platform studio first", 401);
  const ip = clientIp(request.headers.get("x-forwarded-for"));
  if (!rateLimit(`staff-bootstrap:${ip}`, 5, 60 * 60 * 1000)) {
    return denied("Too many attempts. Wait a few minutes.", 429);
  }
  const parsed = bootstrapSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return denied(parsed.error.issues[0]?.message ?? "Check the owner details", 400);
  const email = parsed.data.email.toLowerCase();
  const id = await createFirstOwner({ email, fullName: parsed.data.fullName, password: parsed.data.password });
  if (!id) return denied("An owner account already exists", 409);
  const session = await openStaffSession({
    userId: id,
    userAgent: request.headers.get("user-agent") ?? "",
    ip,
  });
  await setStaffCookie(session.token);
  return Response.json({ ok: true });
}
