import { PasswordResetConfirm, PasswordResetRequest } from "@/components/commerce/password-reset";

export const dynamic = "force-dynamic";

export default async function StudioResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  const value = token?.trim() ?? "";
  return value ? <PasswordResetConfirm token={value} /> : <PasswordResetRequest />;
}
