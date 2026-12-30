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
  const [industry, setIndustry] = useState("apparel");
  const [country, setCountry] = useState("KE");
  const [plan, setPlan] = useState("link");
  const [shopInvalid, setShopInvalid] = useState(false);
  const [codeEmail, setCodeEmail] = useState<string | null>(null);
  const [codeInvalid, setCodeInvalid] = useState(false);
  const [shops, setShops] = useState<{ id: string; name: string; slug: string }[] | null>(null);
  const [credentials, setCredentials] = useState<{ email: string; password: string; remember: boolean } | null>(null);

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get("create") === "1") setMode("create");
    const chosen = params.get("plan");
    if (chosen === "link" || chosen === "growth" || chosen === "custom") setPlan(chosen);
    const staffError = params.get("staffError");
    if (staffError === "google") setError("Google sign-in did not finish. Try again.");
    if (staffError === "unknown") setError("No account uses that Google email. Create an account first.");
    if (staffError === "choose") setError("This email is on more than one shop. Choose the shop below.");
    if (staffError === "shop") {
      setMode("create");
      setShopInvalid(true);
      setError("Enter the shop name before continuing with Google.");
    }
    if (params.get("choose") === "1") {
      const raw = params.get("shops");
      if (raw) {
        try {
          const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
          const parsed = JSON.parse(atob(b64.padEnd(Math.ceil(b64.length / 4) * 4, "="))) as { id: string; name: string; slug: string }[];
          if (Array.isArray(parsed) && parsed.length > 1) {
            setMode("enter");
            setShops(parsed);
            setError("Choose the shop for this account.");
          }
        } catch {}
      } else {
        setMode("enter");
        setError("This email is on more than one shop. Sign in with your password and choose the shop.");
      }
    }
  }, []);

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setPending(true);
    setError(null);
    setCodeInvalid(false);
    const payload = mode === "create"
      ? { fullName: String(form.get("fullName") ?? ""), email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), shopName: String(form.get("shopName") ?? ""), industry, country, plan }
      : { email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), remember: form.get("remember") === "on" };
    const response = await fetch(mode === "create" ? "/api/auth/staff/signup" : "/api/auth/staff/enter", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify(payload),
    });
    const json = (await response.json().catch(() => ({}))) as { error?: string; slug?: string | null; pending?: boolean; email?: string; shops?: { id: string; name: string; slug: string }[] };
    setPending(false);
    if (json.shops && json.shops.length > 1) {
      setShops(json.shops);
      setCredentials({ email: String(form.get("email") ?? ""), password: String(form.get("password") ?? ""), remember: form.get("remember") === "on" });
      return;
    }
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
    setCodeInvalid(false);
    const response = await fetch("/api/auth/staff/verify", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ email: codeEmail, code }),
    });
    const json = (await response.json().catch(() => ({}))) as { error?: string; slug?: string | null };
    setPending(false);
    if (!response.ok) {
      // 400 means the code itself was rejected; other statuses are server problems.
      setCodeInvalid(response.status === 400);
      setError(json.error || "We could not verify your code. Please try again.");
      return;
    }
    if (!json.slug) {
      setError("Your shop could not be opened. Please try again or contact support.");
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
    if (mode === "create" && (shopName.trim().length < 2 || !industry || !country)) {
      setShopInvalid(shopName.trim().length < 2);
      setError("Enter the shop name, industry, and country before continuing with Google.");
      return;
    }
    const params = new URLSearchParams({ intent: mode === "create" ? "signup" : "signin", return: "/studio" });
    if (mode === "create") {
      params.set("shopName", shopName.trim());
      params.set("industry", industry);
      params.set("country", country);
      params.set("plan", plan);
    }
    window.location.href = `/api/auth/staff/google?${params.toString()}`;
  }

  if (codeEmail) {
    return (
      <main className="commerce-studio studio-auth grid min-h-dvh place-items-center overflow-y-auto px-4 py-10">
        <form onSubmit={(event) => void verify(event)} className="w-full max-w-md space-y-4 rounded-2xl border border-line bg-canvas p-5">
          <div>
            <img src="/NXTgen_logo.png" alt="NXTgen" className="h-10 w-auto max-w-[180px] object-contain" />
            <p className="mt-2 text-sm text-muted">Check your inbox or spam folder for the verification code.</p>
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
          <img src="/NXTgen_logo.png" alt="NXTgen" className="h-10 w-auto max-w-[180px] object-contain" />
          <p className="mt-2 text-sm text-muted">{mode === "create" ? "Create a shop and start adding products." : "Sign in to your shop."}</p>
        </div>
        {mode === "create" ? (
          <>
            <label className="block text-sm">Your name<input name="fullName" required className={fieldClass} /></label>
            <label className="block text-sm">
              Shop name
              <input name="shopName" required value={shopName} aria-invalid={shopInvalid} onChange={(event) => { setShopName(event.target.value); setShopInvalid(false); }} className={fieldClass} />
            </label>
            <div className="flex flex-wrap items-end gap-4">
              <label className="w-max text-sm">
                Choose your industry
                <select name="industry" required value={industry} onChange={(event) => setIndustry(event.target.value)} className="mt-1 block w-full rounded-lg border border-line bg-transparent px-3 py-2">
                  <option value="apparel">Apparel and fashion</option>
                  <option value="beauty-cosmetics">Beauty and cosmetics</option>
                  <option value="furniture-hardware">Furniture and hardware</option>
                  <option value="general-merchandise">General merchandise</option>
                  <option value="electronics-gadgets">Electronics and gadgets</option>
                </select>
              </label>
              <label className="w-max text-sm">
                Country
                <select name="country" required value={country} onChange={(event) => setCountry(event.target.value)} className="mt-1 block w-full rounded-lg border border-line bg-transparent px-3 py-2">
                  <option value="KE">Kenya</option>
                  <option value="GB">United Kingdom</option>
                </select>
              </label>
            </div>
          </>
        ) : null}
        <label className="block text-sm">Email<input name="email" type="email" required aria-invalid={Boolean(error) && mode === "enter"} className={fieldClass} /></label>
        <label className="block text-sm">Password<input name="password" type="password" required minLength={mode === "create" ? 8 : 1} aria-invalid={Boolean(error) && mode === "enter"} className={fieldClass} /></label>
        {mode === "enter" ? (
          <div className="flex items-center justify-between gap-3">
            <label className="flex items-center gap-2 text-sm"><input name="remember" type="checkbox" /> Remember me</label>
            <Link href="/studio/reset" className="text-sm text-muted underline">Forgot password?</Link>
          </div>
        ) : null}
        {shops && mode === "enter" ? (
          <div className="space-y-2">
            <p className="text-sm">Choose the shop for this email.</p>
            {shops.map((shop) => (
              <button
                key={shop.id}
                type="button"
                disabled={pending}
                className="block h-11 w-full rounded-full border border-line text-sm disabled:opacity-50"
                onClick={() => {
                  if (!credentials) {
                    // Google multi-shop: user must sign in with password to select (no token minted yet).
                    setError("Enter your password above, then choose the shop.");
                    return;
                  }
                  setPending(true);
                  setError(null);
                  void fetch("/api/auth/staff/enter", {
                    method: "POST",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ ...credentials, storeId: shop.id }),
                  }).then(async (response) => {
                    const next = (await response.json().catch(() => ({}))) as { error?: string; slug?: string | null };
                    setPending(false);
                    if (!response.ok || !next.slug) {
                      setError(next.error || "Could not open the studio");
                      return;
                    }
                    router.push(`/${next.slug}/studio`);
                  });
                }}
              >
                {shop.name}
              </button>
            ))}
            {!credentials ? <p className="text-xs text-muted">For security, enter your password to open the selected shop.</p> : null}
          </div>
        ) : null}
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
