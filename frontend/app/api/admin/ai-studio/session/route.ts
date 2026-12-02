import { countStaff } from "@/lib/db/ai-studio";
import { denied, readStaffContext, readStudioContext, staffFitsStudio } from "@/lib/ai-studio/guard";

export const runtime = "nodejs";

export async function GET() {
  const studio = await readStudioContext();
  if (!studio) return denied("Sign in to Studio first", 401);
  const staff = await readStaffContext();
  const visible = staff && staffFitsStudio(staff, studio) ? staff : null;
  const needsOwner = studio.kind === "platform" && (await countStaff()) === 0;
  return Response.json({
    studio: studio.kind,
    storeId: studio.kind === "store" ? studio.storeId : null,
    needsOwner,
    google: Boolean(process.env.GOOGLE_CLIENT_ID && process.env.GOOGLE_CLIENT_SECRET),
    staff: visible
      ? {
          id: visible.userId,
          email: visible.email,
          fullName: visible.fullName,
          role: visible.role,
          storeId: visible.storeId,
        }
      : null,
  });
}
