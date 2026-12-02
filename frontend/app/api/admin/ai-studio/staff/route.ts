import { absoluteUrl } from "@/lib/site";
import { denied, requireOwner } from "@/lib/ai-studio/guard";
import { staffInviteSchema } from "@/lib/ai-studio/validators";
import { inviteStaff, listStaff, setStaffDisabled } from "@/lib/db/ai-studio";
import { sendStaffAccessEmail } from "@/lib/email";
import { getStoreById } from "@/lib/db/queries";
import { rateLimit } from "@/lib/rate-limit";
import type { StaffRole } from "@/lib/ai-studio/roles";

export const runtime = "nodejs";

function mailReady() {
  return Boolean(process.env.RESEND_API_KEY && process.env.EMAIL_FROM);
}

export async function GET() {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  return Response.json({ staff: await listStaff() });
}

export async function POST(request: Request) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  if (!rateLimit(`staff-invite:${gate.staff.userId}`, 20, 60 * 60 * 1000)) {
    return denied("Too many invitations. Wait a while.", 429);
  }
  const parsed = staffInviteSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return denied(parsed.error.issues[0]?.message ?? "Check the account details", 400);
  const storeId = parsed.data.role === "owner" ? null : parsed.data.storeId || null;
  if (storeId && !(await getStoreById(storeId))) return denied("Choose a store that exists", 400);
  try {
    const created = await inviteStaff({
      actorId: gate.staff.userId,
      fullName: parsed.data.fullName,
      email: parsed.data.email.toLowerCase(),
      role: parsed.data.role as StaffRole,
      storeId,
    });
    const link = absoluteUrl(`/staff/reset?token=${created.token}`);
    if (mailReady()) {
      await sendStaffAccessEmail({ to: parsed.data.email.toLowerCase(), fullName: parsed.data.fullName, link });
      return Response.json({ ok: true, mailed: true });
    }
    return Response.json({ ok: true, mailed: false, link });
  } catch (error) {
    const message = error instanceof Error ? error.message : "";
    if (/unique|23505/i.test(message)) return denied("That email already has a studio account", 409);
    console.error(error);
    return denied("The account could not be created", 500);
  }
}

export async function PATCH(request: Request) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const body = (await request.json().catch(() => null)) as { id?: string; disabled?: boolean } | null;
  if (!body?.id || typeof body.disabled !== "boolean") return denied("Choose an account", 400);
  if (body.id === gate.staff.userId && body.disabled) return denied("Use another owner to disable this account", 400);
  const result = await setStaffDisabled({ actorId: gate.staff.userId, userId: body.id, disabled: body.disabled });
  if ("error" in result && result.error) return denied(result.error, 400);
  return Response.json({ ok: true });
}
