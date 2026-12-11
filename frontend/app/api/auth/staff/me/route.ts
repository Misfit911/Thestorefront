import { readStaffContext } from "@/lib/ai-studio/guard";
import { storeSlugForStaff } from "@/lib/commerce/access";

export const runtime = "nodejs";

export async function GET() {
  const staff = await readStaffContext("either");
  if (!staff) return Response.json({ staff: null });
  const slug = await storeSlugForStaff(staff);
  return Response.json({
    staff: { fullName: staff.fullName, email: staff.email, role: staff.role, slug },
  });
}
