import { redirect } from "next/navigation";
import { AuthScreen } from "@/components/commerce/auth-screen";
import { readStaffContext } from "@/lib/ai-studio/guard";
import { storeSlugForStaff } from "@/lib/commerce/access";

export default async function StudioEntryPage() {
  const staff = await readStaffContext("commerce");
  if (staff) {
    const slug = await storeSlugForStaff(staff);
    if (slug) redirect(`/${slug}/studio`);
  }
  return <AuthScreen />;
}
