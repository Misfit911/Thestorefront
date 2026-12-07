"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

const fieldClass = "mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3";

export function AuthScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<"enter" | "create">("enter");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);
  const [shopName, setShopName] = useState("");
  const [shopInvalid, setShopInvalid] = useState(false);
  const [codeEmail, setCodeEmail] = useState<string | null>(null);
  const [codeInvalid, setCodeInvalid] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const staffError = params.get("staffError");
    if (staffError === "google") setError("Google sign-in did not finish. Try again.");
    if (staffError === "unknown") setError("No account uses that Google email. Create an account first.");
    if (staffError === "shop") {
      setMode("create");
      setShopInvalid(true);
      setError("Enter the shop name before continuing with Google.");
    }
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    setCodeInvalid(false);
    const payload = mode === "create"
      ? { fullName: String(form.get("fullName") ?? ""), email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), shopName: String(form.get("shopName") ?? "") }
      : { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") };
    const response = await fetch(mode === "create" ? "/api/auth/staff/signup" : "/api/auth/staff/enter", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await response.json().catch(() => ({}))) as { error?: string; slug?: string | null; pending?: boolean; email?: string };
    setPending(false);
    if (json.pending && json.email) {
      setCodeEmail(json.email);
      setError(json.error ?? null);
      return;
    }
    if (!response.ok) {
      setError(json.error || "Could not open the studio");
      return;
    }
    if (json.slug) router.push(`/${json.slug}/studio`);
    else router.push("/studio");
  }

  async function verify(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!codeEmail) return;
    const form = new FormData(event.currentTarget);
    const code = String(form.get("code") ?? "");
    setPending(true);
    setError(null);
    const response = await fetch("/api/auth/staff/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: codeEmail, code }),
    });
    const json = (await response.json().catch(() => ({}))) as { error?: string; slug?: string | null };
    setPending(false);
    if (!response.ok || !json.slug) {
      setCodeInvalid(true);
      setError(json.error || "That code does not match.");
      return;
    }
    router.push(`/${json.slug}/studio`);
  }

  async function resend() {
    if (!codeEmail) return;
    setPending(true);
    setError(null);
    const response = await fetch("/api/auth/staff/resend", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: codeEmail }),
    });
    const json = (await response.json().catch(() => ({}))) as { error?: string };
    setPending(false);
    setError(response.ok ? "A new code is on its way." : json.error || "The code could not be sent.");
  }

  function continueGoogle() {
    if (mode === "create" && shopName.trim().length < 2) {
      setShopInvalid(true);
      setError("Enter the shop name before continuing with Google.");
      return;
    }
    const params = new URLSearchParams({ intent: mode === "create" ? "signup" : "signin", return: "/studio" });
    if (mode === "create") params.set("shopName", shopName.trim());
    window.location.href = `/api/auth/staff/google?${params.toString()}`;
  }

  if (codeEmail) {
    return (
      <main className="commerce-studio studio-auth grid min-h-dvh place-items-center overflow-y-auto px-4 py-10">
        <form onSubmit={(event) => void verify(event)} className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-canvas p-5">
          <div>
            <h1 className="text-xl font-semibold">Commerce Studio</h1>
            <p className="mt-1 text-sm text-muted">Check your inbox and your spam folder for the verification code.</p>
          </div>
          <label className="block text-sm">
            Verification code
            <input name="code" inputMode="numeric" autoComplete="one-time-code" required placeholder="Enter verification code" aria-invalid={codeInvalid} className={fieldClass} />
          </label>
          {error ? <p className="text-sm text-sale">{error}</p> : null}
          <button type="submit" disabled={pending} className="h-11 w-full rounded-full bg-ink text-sm text-[#07111f] disabled:opacity-50">
            {pending ? "Please wait…" : "Verify email"}
          </button>
          <button type="button" className="text-sm text-muted underline" disabled={pending} onClick={() => void resend()}>
            Resend code
          </button>
        </form>
      </main>
    );
  }

  return (
    <main className="commerce-studio studio-auth grid min-h-dvh place-items-center overflow-y-auto px-4 py-10">
      <form onSubmit={(event) => void submit(event)} className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-canvas p-5">
        <div>
          <h1 className="text-xl font-semibold">Commerce Studio</h1>
          <p className="mt-1 text-sm text-muted">{mode === "create" ? "Create a shop and start adding products." : "Sign in to your shop."}</p>
        </div>
        {mode === "create" ? (
          <>
            <label className="block text-sm">Your name<input name="fullName" required className={fieldClass} /></label>
            <label className="block text-sm">
              Shop name
              <input name="shopName" required value={shopName} aria-invalid={shopInvalid} onChange={(event) => { setShopName(event.target.value); setShopInvalid(false); }} className={fieldClass} />
            </label>
          </>
        ) : null}
        <label className="block text-sm">Email<input name="email" type="email" required aria-invalid={Boolean(error) && mode === "enter"} className={fieldClass} /></label>
        <label className="block text-sm">Password<input name="password" type="password" required minLength={mode === "create" ? 8 : 1} aria-invalid={Boolean(error) && mode === "enter"} className={fieldClass} /></label>
        {error ? <p className="text-sm text-sale">{error}</p> : null}
        <button type="submit" disabled={pending} className="h-11 w-full rounded-full bg-ink text-sm text-[#07111f] disabled:opacity-50">
          {pending ? "Please wait…" : mode === "create" ? "Create account" : "Sign in"}
        </button>
        <button type="button" className="block h-11 w-full rounded-full border border-line text-center text-sm leading-[2.75rem]" onClick={continueGoogle}>
          Continue with Google
        </button>
        <button type="button" className="text-sm text-muted underline" onClick={() => { setMode(mode === "create" ? "enter" : "create"); setError(null); setShopInvalid(false); }}>
          {mode === "create" ? "I already have an account" : "Create an account"}
        </button>
        {mode === "create" ? (
          <p className="text-xs text-muted">
            By creating an account you agree to the <Link href="/terms" className="underline">Terms</Link> and <Link href="/privacy" className="underline">Privacy Policy</Link>.
          </p>
        ) : null}
      </form>
    </main>
  );
}
