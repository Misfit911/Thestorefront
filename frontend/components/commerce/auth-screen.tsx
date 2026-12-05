"use client";

import { useRouter } from "next/navigation";
import { useEffect, useState } from "react";

export function AuthScreen() {
  const router = useRouter();
  const [mode, setMode] = useState<"enter" | "create">("create");
  const [error, setError] = useState<string | null>(null);
  const [pending, setPending] = useState(false);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("staffError") === "google") setError("Google sign-in did not finish. Try again.");
    void fetch("/api/auth/staff/me")
      .then((response) => response.json())
      .then((json: { staff?: { slug: string | null } | null }) => {
        if (json.staff?.slug) router.replace(`/${json.staff.slug}/studio`);
      })
      .catch(() => undefined);
  }, [router]);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    const payload = mode === "create"
      ? { fullName: String(form.get("fullName") ?? ""), email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), shopName: String(form.get("shopName") ?? "") }
      : { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? "") };
    const response = await fetch(mode === "create" ? "/api/auth/staff/signup" : "/api/auth/staff/enter", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await response.json().catch(() => ({}))) as { error?: string; slug?: string | null };
    setPending(false);
    if (!response.ok) {
      setError(json.error || "Could not open the studio");
      return;
    }
    if (json.slug) router.push(`/${json.slug}/studio`);
    else router.push("/admin");
  }

  return (
    <main className="commerce-studio grid min-h-dvh place-items-center px-4 py-10">
      <form onSubmit={(event) => void submit(event)} className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-canvas p-5">
        <div>
          <h1 className="text-xl font-semibold">Commerce Studio</h1>
          <p className="mt-1 text-sm text-muted">{mode === "create" ? "Create a shop and start adding products." : "Sign in to your shop."}</p>
        </div>
        {mode === "create" ? (
          <>
            <label className="block text-sm">Your name<input name="fullName" required className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" /></label>
            <label className="block text-sm">Shop name<input name="shopName" required className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" /></label>
          </>
        ) : null}
        <label className="block text-sm">Email<input name="email" type="email" required className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" /></label>
        <label className="block text-sm">Password<input name="password" type="password" required minLength={mode === "create" ? 8 : 1} className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" /></label>
        {error ? <p className="text-sm text-sale">{error}</p> : null}
        <button type="submit" disabled={pending} className="h-11 w-full rounded-full bg-ink text-sm text-[#07111f] disabled:opacity-50">
          {pending ? "Please wait…" : mode === "create" ? "Create account" : "Sign in"}
        </button>
        <a className="block h-11 rounded-full border border-line text-center text-sm leading-[2.75rem]" href="/api/auth/staff/google?intent=signup&return=%2Fstudio">
          Continue with Google
        </a>
        <button type="button" className="text-sm text-muted underline" onClick={() => setMode(mode === "create" ? "enter" : "create")}>
          {mode === "create" ? "I already have an account" : "Create an account"}
        </button>
      </form>
    </main>
  );
}
