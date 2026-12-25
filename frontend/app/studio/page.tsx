import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/commerce/auth-screen";
import { readStaffContext } from "@/lib/ai-studio/guard";
import { storeSlugForStaff } from "@/lib/commerce/access";
import { logStudioError } from "@/lib/commerce/errors";

export default async function StudioEntryPage() {
  let slug: string | null = null;
  try {
    const staff = await readStaffContext("commerce");
    if (staff) {
      slug = await storeSlugForStaff(staff);
    }
  } catch (error) {
    logStudioError({ scope: "studio.entry" }, error);
  }
  if (slug) redirect(`/${slug}/studio`);
  return <AuthScreen />;
}
