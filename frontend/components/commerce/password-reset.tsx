"use client";

import Link from "next/link";
import { useActionState, useState } from "react";
import { resetStaffPasswordAction } from "@/app/staff/actions";

const fieldClass = "mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3";

function AuthShell({ children }: { children: React.ReactNode }) {
  return (
    <main className="commerce-studio studio-auth grid min-h-dvh place-items-center overflow-y-auto px-4 py-10">
      <div className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-canvas p-5">{children}</div>
    </main>
  );
}

export function PasswordResetRequest() {
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [sent, setSent] = useState(false);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const email = String(form.get("email") ?? "").trim();
    setPending(true);
    setError(null);
    try {
      const response = await fetch("/api/auth/staff/password-reset", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ email }),
      });
      if (!response.ok) {
        setError("The reset email could not be sent. Try again.");
        return;
      }
      setSent(true);
    } catch {
      setError("The reset email could not be sent. Try again.");
    } finally {
      setPending(false);
    }
  }

  if (sent) {
    return (
      <AuthShell>
        <img src="/NXTgen_logo.png" alt="NXTgen" className="h-10 w-auto max-w-[180px] object-contain" />
        <p className="text-sm text-muted">If that email has an NXTgen Studio account, a reset link is on its way. Check your inbox or spam folder.</p>
        <Link href="/studio" className="block h-11 w-full rounded-full bg-ink text-center text-sm leading-[2.75rem] text-[#07111f]">
          Back to sign in
        </Link>
      </AuthShell>
    );
  }

  return (
    <AuthShell>
      <form onSubmit={(event) => void submit(event)} className="space-y-4">
        <div>
          <img src="/NXTgen_logo.png" alt="NXTgen" className="h-10 w-auto max-w-[180px] object-contain" />
          <p className="mt-2 text-sm text-muted">Enter the email for your shop and we will send a password reset link.</p>
        </div>
        <label className="block text-sm">
          Email
          <input name="email" type="email" required autoComplete="email" className={fieldClass} />
        </label>
        {error ? <p className="text-sm text-sale">{error}</p> : null}
        <button type="submit" disabled={pending} className="h-11 w-full rounded-full bg-ink text-sm text-[#07111f] disabled:opacity-50">
          {pending ? "Please wait…" : "Send reset link"}
        </button>
        <Link href="/studio" className="block text-sm text-muted underline">
          Back to sign in
        </Link>
      </form>
    </AuthShell>
  );
}

export function PasswordResetConfirm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetStaffPasswordAction, null);
  if (state?.ok) {
    return (
      <AuthShell>
        <img src="/NXTgen_logo.png" alt="NXTgen" className="h-10 w-auto max-w-[180px] object-contain" />
        <p className="text-sm text-muted">Your password is updated. Sign in to NXTgen Studio with the new password.</p>
        <Link href="/studio" className="block h-11 w-full rounded-full bg-ink text-center text-sm leading-[2.75rem] text-[#07111f]">
          Sign in
        </Link>
      </AuthShell>
    );
  }
  return (
    <AuthShell>
      <form action={action} className="space-y-4">
        <div>
          <img src="/NXTgen_logo.png" alt="NXTgen" className="h-10 w-auto max-w-[180px] object-contain" />
          <p className="mt-2 text-sm text-muted">Choose a new password for your NXTgen Studio account.</p>
        </div>
        <input type="hidden" name="token" value={token} />
        <label className="block text-sm">
          New password
          <input name="password" type="password" required minLength={8} autoComplete="new-password" className={fieldClass} />
        </label>
        <label className="block text-sm">
          Confirm password
          <input name="confirm" type="password" required minLength={8} autoComplete="new-password" className={fieldClass} />
        </label>
        {state?.error ? <p className="text-sm text-sale">{state.error}</p> : null}
        <button type="submit" disabled={pending} className="h-11 w-full rounded-full bg-ink text-sm text-[#07111f] disabled:opacity-50">
          {pending ? "Saving…" : "Update password"}
        </button>
        <Link href="/studio/reset" className="block text-sm text-muted underline">
          Request a new link
        </Link>
      </form>
    </AuthShell>
  );
}
