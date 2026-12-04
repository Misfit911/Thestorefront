"use client";

import { useActionState } from "react";
import { resetStaffPasswordAction } from "@/app/staff/actions";

export function ResetForm({ token }: { token: string }) {
  const [state, action, pending] = useActionState(resetStaffPasswordAction, null);
  if (state?.ok) {
    return <p className="mt-6 text-sm">Your password is set. Sign in from AI Product Studio.</p>;
  }
  return (
    <form action={action} className="mt-6 space-y-3">
      <input type="hidden" name="token" value={token} />
      <label className="block text-sm">
        New password
        <input name="password" type="password" required minLength={8} className="mt-1 w-full rounded-lg border border-line px-3 py-2" />
      </label>
      <label className="block text-sm">
        Confirm password
        <input name="confirm" type="password" required minLength={8} className="mt-1 w-full rounded-lg border border-line px-3 py-2" />
      </label>
      {state?.error ? <p className="text-sm text-sale">{state.error}</p> : null}
      <button type="submit" disabled={pending} className="w-full rounded-full bg-ink py-3 text-sm text-canvas disabled:opacity-50">
        {pending ? "Saving…" : "Set password"}
      </button>
    </form>
  );
}
