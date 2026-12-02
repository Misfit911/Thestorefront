import { ResetForm } from "@/app/staff/reset/form";

export const dynamic = "force-dynamic";

export default async function StaffResetPage({ searchParams }: { searchParams: Promise<{ token?: string }> }) {
  const { token } = await searchParams;
  return (
    <main className="mx-auto flex min-h-screen max-w-sm flex-col justify-center px-6">
      <p className="text-sm text-muted">Studio</p>
      <h1 className="mt-1 text-3xl font-medium">Set password</h1>
      {token ? <ResetForm token={token} /> : <p className="mt-6 text-sm text-sale">This link is missing a token.</p>}
    </main>
  );
}
