import { redirect } from "next/navigation";

export const dynamic = "force-dynamic";

export default async function StaffResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const value = token?.trim() ?? "";
  redirect(value ? `/studio/reset?token=${encodeURIComponent(value)}` : "/studio/reset");
}
