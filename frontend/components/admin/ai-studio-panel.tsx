"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { AiStudioCreate, AiStudioDrafts } from "@/components/admin/ai-studio-create";
import { DEFAULT_SYSTEM_PROMPT } from "@/lib/ai-studio/generation";

type Role = "owner" | "administrator" | "content_editor";
type Staff = { id: string; email: string; fullName: string; role: Role; storeId: string | null };
type Session = {
  studio: "platform" | "store";
  storeId: string | null;
  needsOwner: boolean;
  google: boolean;
  staff: Staff | null;
};
type Provider = {
  id: string;
  kind: string;
  label: string;
  endpoint: string;
  model: string;
  enabled: boolean;
  isDefault: boolean;
  isFallback: boolean;
  serviceTier: "standard" | "flex";
  hasKey: boolean;
};
type Limits = {
  maxColours: number;
  maxPhotosPerColour: number;
  maxPhotosPerProduct: number;
  maxImageBytes: number;
  maxConcurrentUploads: number;
  maxMonthlyUploadBytes: number;
  maxStorageBytes: number;
  maxGenerationsPerHour: number;
  maxRegenerationsPerHour: number;
};
type Generation = { id: string; status: string; model: string; productName?: string; fallbackUsed: boolean; errorCategory: string; errorMessage?: string; createdAt: string };

const sections = [
  ["create", "Create Product"],
  ["drafts", "Draft Products"],
  ["history", "Generation History"],
  ["settings", "AI Settings"],
] as const;

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const json = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(json.error || "Request failed");
  return json;
}

export function AiStudioPanel({
  mode,
  storeId,
  stores,
}: {
  mode: "platform" | "store";
  storeId: string | null;
  stores: { id: string; name: string; currency?: string }[];
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [section, setSection] = useState<(typeof sections)[number][0]>("create");
  const [draftId, setDraftId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(() => {
    if (typeof window === "undefined") return null;
    const staffError = new URLSearchParams(window.location.search).get("staffError");
    if (staffError === "unknown") return "That Google account is not a studio user. An owner has to create the email first.";
    if (staffError === "denied") return "This account cannot be used in this studio.";
    if (staffError) return "Google sign-in did not finish. Sign in to Studio and try again.";
    return null;
  });
  const [notice, setNotice] = useState<string | null>(null);

  async function load() {
    const next = await send<Session>("/api/admin/ai-studio/session");
    setSession(next);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial async session load
    void load().catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "Studio could not be opened"));
  }, []);

  return (
    <section className="rounded-2xl bg-white p-4 sm:p-5">
      <h2 className="text-lg font-medium">AI Product Studio</h2>
      <Link className="mt-1 inline-block text-sm underline" href="/studio">Open Studio</Link>
      <p className="mt-1 text-sm text-muted">
        {mode === "platform" ? "Platform" : "Store"}
      </p>
      {error ? <p className="mt-3 text-sm text-sale">{error}</p> : null}
      {notice ? <p className="mt-3 text-sm">{notice}</p> : null}
      {!session ? <p className="mt-4 text-sm text-muted">Loading…</p> : null}
      {session && !session.staff && session.needsOwner ? (
        <BootstrapForm onDone={() => void load().then(() => setNotice("Owner account created"))} onError={setError} />
      ) : null}
      {session && !session.staff && !session.needsOwner ? (
        <LoginForm google={session.google} onDone={() => void load()} onError={setError} />
      ) : null}
      {session?.staff ? (
        <>
          <div className="mt-4 flex flex-wrap items-center gap-2 text-sm">
            <span>{session.staff.fullName} · {session.staff.role.replaceAll("_", " ")}</span>
            <button
              type="button"
              className="underline"
              onClick={async () => {
                await send("/api/admin/ai-studio/logout", { method: "POST" });
                setNotice(null);
                await load();
              }}
            >
              Sign out of AI Studio
            </button>
          </div>
            <div className="mt-4 flex gap-2 overflow-x-auto whitespace-nowrap pb-3 [&::-webkit-scrollbar]:h-0.5 [&::-webkit-scrollbar-track]:rounded-full [&::-webkit-scrollbar-track]:bg-[#f6f6f6] [&::-webkit-scrollbar-thumb]:rounded-full [&::-webkit-scrollbar-thumb]:bg-gray-300">
    {sections.filter(([id]) => id !== "settings" || session.staff?.role === "owner").map(([id, label]) => (
      <button
        key={id}
        type="button"
        onClick={() => setSection(id)}
        className={`shrink-0 rounded-full px-4 py-2 text-sm ${section === id ? "bg-ink text-canvas" : "bg-[#f6f6f6]"}`}
      >
        {label}
      </button>
    ))}
  </div>
          {section === "create" ? (
            <AiStudioCreate
              key={draftId ?? "new"}
              mode={mode}
              storeId={storeId}
              stores={stores}
              initialId={draftId}
              canSave={session.staff.role === "owner" || session.staff.role === "administrator"}
              onError={setError}
            />
          ) : null}
          {section === "drafts" ? (
            <AiStudioDrafts
              mode={mode}
              storeId={storeId}
              stores={stores}
              onError={setError}
              onOpen={(id) => {
                setDraftId(id);
                setSection("create");
              }}
            />
          ) : null}
          {section === "history" ? <History storeId={storeId} /> : null}
          {section === "settings" ? (
            session.staff.role === "owner" ? (
              <Settings stores={stores} onError={setError} onNotice={setNotice} />
            ) : (
              <p className="mt-4 text-sm text-muted">Only the owner can change providers, prompts, limits, and staff accounts.</p>
            )
          ) : null}
        </>
      ) : null}
    </section>
  );
}

function BootstrapForm({ onDone, onError }: { onDone: () => void; onError: (message: string) => void }) {
  const [pending, setPending] = useState(false);
  return (
    <form
      className="mt-4 max-w-md space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        const form = new FormData(event.currentTarget);
        try {
          await send("/api/admin/ai-studio/bootstrap", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              fullName: form.get("fullName"),
              email: form.get("email"),
              password: form.get("password"),
            }),
          });
          onDone();
        } catch (reason) {
          onError(reason instanceof Error ? reason.message : "Could not create the owner");
        } finally {
          setPending(false);
        }
      }}
    >
      <p className="text-sm">Create the first owner. This account manages provider keys and the system prompt.</p>
      <label className="block text-sm">Name<input name="fullName" required className="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label>
      <label className="block text-sm">Email<input name="email" type="email" required className="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label>
      <label className="block text-sm">Password<input name="password" type="password" required minLength={8} className="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label>
      <button type="submit" disabled={pending} className="rounded-full bg-ink px-4 py-2 text-sm text-canvas disabled:opacity-50">{pending ? "Creating…" : "Create owner"}</button>
    </form>
  );
}

function LoginForm({ google, onDone, onError }: { google: boolean; onDone: () => void; onError: (message: string) => void }) {
  const [pending, setPending] = useState(false);
  const [resetNote, setResetNote] = useState<string | null>(null);
  const [googleHref] = useState(() => {
    if (typeof window === "undefined") return "/api/auth/staff/google?return=%2Fadmin%3Ftab%3Dai-studio";
    const params = window.location.search || "?tab=ai-studio";
    return `/api/auth/staff/google?return=${encodeURIComponent(`${window.location.pathname}${params}`)}`;
  });
  return (
    <form
      className="mt-4 max-w-md space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        setPending(true);
        const form = new FormData(event.currentTarget);
        try {
          await send("/api/admin/ai-studio/login", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: form.get("email"), password: form.get("password"), remember: form.get("remember") === "on" }),
          });
          onDone();
        } catch (reason) {
          onError(reason instanceof Error ? reason.message : "Sign-in failed");
        } finally {
          setPending(false);
        }
      }}
    >
      <label className="block text-sm">Email<input name="email" type="email" required className="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label>
      <label className="block text-sm">Password<input name="password" type="password" required className="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label>
      <label className="flex items-center gap-2 text-sm"><input name="remember" type="checkbox" /> Remember me</label>
      <button type="submit" disabled={pending} className="rounded-full bg-ink px-4 py-2 text-sm text-canvas disabled:opacity-50">{pending ? "Signing in…" : "Sign in"}</button>
      <button
        type="button"
        className="block text-sm underline"
        onClick={async (event) => {
          const form = new FormData((event.currentTarget.form as HTMLFormElement));
          await send("/api/auth/staff/password-reset", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ email: form.get("email") || "missing@example.com" }),
          }).catch(() => undefined);
          setResetNote("If that email has an account, a password link is on its way.");
        }}
      >
        Email a password link
      </button>
      {resetNote ? <p className="text-sm text-muted">{resetNote}</p> : null}
      {google ? (
        <a className="inline-block text-sm underline" href={googleHref}>
          Continue with Google
        </a>
      ) : null}
    </form>
  );
}

function History({ storeId }: { storeId: string | null }) {
  const [rows, setRows] = useState<Generation[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    const query = storeId ? `?storeId=${encodeURIComponent(storeId)}` : "";
    void send<{ generations: Generation[] }>(`/api/admin/ai-studio/generations${query}`)
      .then((json) => setRows(json.generations))
      .catch((reason: unknown) => setError(reason instanceof Error ? reason.message : "History could not be loaded"));
  }, [storeId]);
  if (error) return <p className="mt-4 text-sm text-sale">{error}</p>;
  if (!rows) return <p className="mt-4 text-sm text-muted">Loading history…</p>;
  if (rows.length === 0) return <p className="mt-4 text-sm text-muted">No generations yet.</p>;
  return (
    <ul className="mt-4 divide-y divide-line text-sm">
      {rows.map((row) => (
        <li key={row.id} className="py-2">
          {row.productName || "Untitled product"} · {row.status} · {new Date(row.createdAt).toLocaleString()}
          {row.fallbackUsed ? " · fallback" : ""}
          {row.errorMessage ? ` · ${row.errorMessage}` : row.errorCategory ? ` · ${row.errorCategory}` : ""}
        </li>
      ))}
    </ul>
  );
}

const LIMIT_FIELDS = [
  ["maxColours", "Colours per product"],
  ["maxPhotosPerColour", "Photographs per colour"],
  ["maxPhotosPerProduct", "Photographs per product"],
  ["maxImageBytes", "Maximum original bytes"],
  ["maxConcurrentUploads", "Concurrent uploads"],
  ["maxMonthlyUploadBytes", "Monthly original bytes"],
  ["maxStorageBytes", "Managed storage bytes"],
  ["maxGenerationsPerHour", "Generations per hour"],
  ["maxRegenerationsPerHour", "Regenerations per hour"],
] as const;

function LimitFields({ values, onChange }: { values: Limits; onChange: (next: Limits) => void }) {
  return (
    <>
      {LIMIT_FIELDS.map(([key, label]) => (
        <label key={key} className="block text-sm">{label}
          <input type="number" className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={values[key]} onChange={(event) => onChange({ ...values, [key]: Number(event.target.value) })} />
        </label>
      ))}
    </>
  );
}

function Settings({
  stores,
  onError,
  onNotice,
}: {
  stores: { id: string; name: string; currency?: string }[];
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  const [providers, setProviders] = useState<Provider[]>([]);
  const [prompt, setPrompt] = useState(DEFAULT_SYSTEM_PROMPT);
  const [limits, setLimits] = useState<Limits | null>(null);
  const [presets, setPresets] = useState<Record<"link" | "growth" | "custom", Limits> | null>(null);
  const [ownLimits, setOwnLimits] = useState(false);
  const [staff, setStaff] = useState<{ id: string; email: string; fullName: string; role: string; disabled: boolean }[]>([]);
  const [promptStore, setPromptStore] = useState(stores[0]?.id ?? "");
  const [tierBusy, setTierBusy] = useState<string | null>(null);

  async function reload(storeForPrompt = promptStore) {
    const [providerJson, promptJson, limitsJson, staffJson] = await Promise.all([
      send<{ providers: Provider[] }>("/api/admin/ai-studio/providers"),
      send<{ prompt: { body: string } | null }>(`/api/admin/ai-studio/prompts${storeForPrompt ? `?storeId=${encodeURIComponent(storeForPrompt)}` : ""}`),
      send<{ limits?: Limits; presets?: Record<"link" | "growth" | "custom", Limits>; own?: boolean }>(`/api/admin/ai-studio/limits${storeForPrompt ? `?storeId=${encodeURIComponent(storeForPrompt)}` : ""}`),
      send<{ staff: { id: string; email: string; fullName: string; role: string; disabled: boolean }[] }>("/api/admin/ai-studio/staff"),
    ]);
    setProviders(providerJson.providers);
    setPrompt(promptJson.prompt?.body || DEFAULT_SYSTEM_PROMPT);
    setLimits(limitsJson.limits ?? null);
    setPresets(limitsJson.presets ?? null);
    setOwnLimits(Boolean(limitsJson.own));
    setStaff(staffJson.staff);
  }

  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- initial async settings load
    void reload().catch((reason: unknown) => onError(reason instanceof Error ? reason.message : "Settings could not be loaded"));
  }, [onError]);

  return (
    <div className="mt-4 space-y-8">
      <ProviderForm
        onSaved={async () => {
          await reload();
          onNotice("Provider saved");
        }}
        onError={onError}
      />
      <ul className="space-y-3 text-sm">
        {providers.map((provider) => (
          <li key={provider.id} className="rounded-xl border border-line p-3">
            <p className="font-medium">{provider.label}</p>
            <p className="text-muted">{provider.kind} · {provider.model}{provider.hasKey ? " · key saved" : " · no key"}{provider.isDefault ? " · default" : ""}{provider.isFallback ? " · first backup" : ""}{provider.enabled ? "" : " · disabled"} · {provider.serviceTier === "flex" ? "Flex tier" : "Standard tier"}</p>
            <div className="mt-2 flex gap-3">
              <button
                type="button"
                className="underline"
                onClick={async () => {
                  try {
                    const result = await send<{ ok: boolean; error?: string }>("/api/admin/ai-studio/providers/test", {
                      method: "POST",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({ providerId: provider.id }),
                    });
                    onNotice(result.ok ? `${provider.label} is connected` : result.error || "Connection failed");
                  } catch (reason) {
                    onError(reason instanceof Error ? reason.message : "Connection failed");
                  }
                }}
              >
                Test connection
              </button>
              <button
                type="button"
                className="underline disabled:opacity-50"
                disabled={tierBusy !== null}
                onClick={async () => {
                  const nextTier = provider.serviceTier === "flex" ? "standard" : "flex";
                  setTierBusy(provider.id);
                  try {
                    await send(`/api/admin/ai-studio/providers/${provider.id}`, {
                      method: "PATCH",
                      headers: { "content-type": "application/json" },
                      body: JSON.stringify({
                        kind: provider.kind,
                        label: provider.label,
                        endpoint: provider.endpoint,
                        model: provider.model,
                        enabled: provider.enabled,
                        isDefault: provider.isDefault,
                        isFallback: provider.isFallback,
                        serviceTier: nextTier,
                      }),
                    });
                    await reload();
                    onNotice(`${provider.label} now uses ${nextTier === "flex" ? "Flex" : "Standard"} tier`);
                  } catch (reason) {
                    onError(reason instanceof Error ? reason.message : "The service tier could not be changed");
                  } finally {
                    setTierBusy(null);
                  }
                }}
              >
                {tierBusy === provider.id ? "Saving…" : provider.serviceTier === "flex" ? "Use Standard tier" : "Use Flex tier"}
              </button>
              <button
                type="button"
                className="underline"
                onClick={async () => {
                  await send(`/api/admin/ai-studio/providers/${provider.id}`, { method: "DELETE" });
                  await reload();
                }}
              >
                Remove
              </button>
            </div>
          </li>
        ))}
      </ul>
      <form
        className="space-y-2"
        onSubmit={async (event) => {
          event.preventDefault();
          try {
            await send("/api/admin/ai-studio/prompts", {
              method: "PUT",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({ body: prompt, storeId: promptStore }),
            });
            onNotice("Store prompt saved");
          } catch (reason) {
            onError(reason instanceof Error ? reason.message : "Prompt could not be saved");
          }
        }}
      >
        <label className="block text-sm">Store
          <select
            className="mt-1 w-full rounded-lg border border-line px-3 py-2"
            value={promptStore}
            onChange={(event) => {
              const next = event.target.value;
              setPromptStore(next);
              void reload(next).catch((reason: unknown) => onError(reason instanceof Error ? reason.message : "Settings could not be loaded"));
            }}
          >
            <option value="">All stores</option>
            {stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
          </select>
        </label>
        <label className="block text-sm">Store prompt
          <textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2" rows={6} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
        </label>
        <button type="button" className="text-sm underline" onClick={() => setPrompt(DEFAULT_SYSTEM_PROMPT)}>Use the suggested prompt</button>
        <button type="submit" className="ml-3 rounded-full bg-ink px-4 py-2 text-sm text-canvas">Save prompt</button>
      </form>
      {presets ? (
        <div className="space-y-6">
          {(["link", "growth", "custom"] as const).map((plan) => (
            <form
              key={plan}
              className="grid gap-2 rounded-2xl border border-line p-4 sm:grid-cols-2"
              onSubmit={async (event) => {
                event.preventDefault();
                try {
                  await send("/api/admin/ai-studio/limits", {
                    method: "PUT",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ ...presets[plan], plan }),
                  });
                  onNotice(`${plan === "custom" ? "Custom Brand" : plan === "growth" ? "Growth" : "Link"} limits saved`);
                  await reload("");
                } catch (reason) {
                  onError(reason instanceof Error ? reason.message : "Limits could not be saved");
                }
              }}
            >
              <h3 className="text-sm font-medium sm:col-span-2">{plan === "custom" ? "Custom Brand" : plan === "growth" ? "Growth" : "Link"} limits</h3>
              <LimitFields values={presets[plan]} onChange={(next) => setPresets({ ...presets, [plan]: next })} />
              <button type="submit" className="rounded-full bg-ink px-4 py-2 text-sm text-canvas sm:col-span-2">Save {plan === "custom" ? "Custom Brand" : plan === "growth" ? "Growth" : "Link"} limits</button>
            </form>
          ))}
        </div>
      ) : null}
      {limits ? (
        <form
          className="grid gap-2 sm:grid-cols-2"
          onSubmit={async (event) => {
            event.preventDefault();
            try {
              await send("/api/admin/ai-studio/limits", {
                method: "PUT",
                headers: { "content-type": "application/json" },
                body: JSON.stringify({ ...limits, storeId: promptStore }),
              });
              onNotice("Limits saved");
              await reload(promptStore);
            } catch (reason) {
              onError(reason instanceof Error ? reason.message : "Limits could not be saved");
            }
          }}
        >
          <LimitFields values={limits} onChange={setLimits} />
          <button type="submit" className="rounded-full bg-ink px-4 py-2 text-sm text-canvas sm:col-span-2">Save limits</button>
          {ownLimits ? (
            <button
              type="button"
              className="text-sm underline sm:col-span-2"
              onClick={async () => {
                try {
                  await send("/api/admin/ai-studio/limits", {
                    method: "PUT",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ ...limits, storeId: promptStore, reset: true }),
                  });
                  onNotice("This shop now uses its plan limits");
                  await reload(promptStore);
                } catch (reason) {
                  onError(reason instanceof Error ? reason.message : "Limits could not be reset");
                }
              }}
            >
              Use plan limits
            </button>
          ) : <p className="text-sm text-muted sm:col-span-2">This shop uses its plan limits.</p>}
        </form>
      ) : null}
      <StaffInvite stores={stores} staff={staff} onChanged={reload} onError={onError} onNotice={onNotice} />
    </div>
  );
}

function ProviderForm({ onSaved, onError }: { onSaved: () => Promise<void>; onError: (message: string) => void }) {
  const [pending, setPending] = useState(false);
  const [kind, setKind] = useState("gemini");
  const [model, setModel] = useState("");
  return (
    <form
      className="grid gap-2 sm:grid-cols-2"
      onSubmit={async (event) => {
        event.preventDefault();
        const formElement = event.currentTarget;
        setPending(true);
        const form = new FormData(formElement);
        try {
          await send("/api/admin/ai-studio/providers", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({
              kind,
              label: form.get("label"),
              endpoint: form.get("endpoint") || "",
              model,
              apiKey: form.get("apiKey"),
              enabled: form.get("enabled") === "on",
              isDefault: form.get("isDefault") === "on",
              isFallback: form.get("isFallback") === "on",
              serviceTier: form.get("serviceTier") === "flex" ? "flex" : "standard",
            }),
          });
          formElement.reset();
          setKind("gemini");
          setModel("");
          await onSaved();
        } catch (reason) {
          onError(reason instanceof Error ? reason.message : "Provider could not be saved");
        } finally {
          setPending(false);
        }
      }}
    >
      <label className="block text-sm">Label<input name="label" required className="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label>
      <label className="block text-sm">Provider
        <select
          name="kind"
          value={kind}
          className="mt-1 w-full rounded-lg border border-line px-3 py-2"
          onChange={(event) => setKind(event.target.value)}
        >
          <option value="gemini">Gemini</option>
          <option value="openai">OpenAI</option>
          <option value="openai_compatible">OpenAI-compatible</option>
        </select>
      </label>
      <label className="block text-sm">Model<input name="model" required value={model} onChange={(event) => setModel(event.target.value)} className="mt-1 w-full rounded-lg border border-line px-3 py-2" placeholder="Configured per provider" /></label>
      <label className="block text-sm">Endpoint<input name="endpoint" className="mt-1 w-full rounded-lg border border-line px-3 py-2" placeholder="Leave empty for Gemini and OpenAI" /></label>
      <label className="block text-sm sm:col-span-2">API key<input name="apiKey" type="password" required minLength={8} autoComplete="off" className="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label>
      <label className="flex items-center gap-2 text-sm"><input name="enabled" type="checkbox" defaultChecked /> Enabled</label>
      <label className="flex items-center gap-2 text-sm"><input name="isDefault" type="checkbox" defaultChecked /> Default</label>
      <label className="flex items-center gap-2 text-sm"><input name="isFallback" type="checkbox" /> First backup</label>
      <label className="block text-sm">Service tier
        <select name="serviceTier" defaultValue="standard" className="mt-1 w-full rounded-lg border border-line px-3 py-2">
          <option value="standard">Standard</option>
          <option value="flex">Flex (lower cost, queued)</option>
        </select>
      </label>
      <p className="text-xs text-muted sm:col-span-2">The default provider runs first. The first backup runs next, then every other enabled provider with a saved key. Flex tier trades latency for lower cost on Gemini.</p>
      <button type="submit" disabled={pending} className="rounded-full bg-ink px-4 py-2 text-sm text-canvas disabled:opacity-50">{pending ? "Saving…" : "Add provider"}</button>
    </form>
  );
}

function StaffInvite({
  stores,
  staff,
  onChanged,
  onError,
  onNotice,
}: {
  stores: { id: string; name: string; currency?: string }[];
  staff: { id: string; email: string; fullName: string; role: string; disabled: boolean }[];
  onChanged: () => Promise<void>;
  onError: (message: string) => void;
  onNotice: (message: string) => void;
}) {
  return (
    <div>
      <h3 className="text-sm font-medium">Staff</h3>
      <ul className="mt-2 divide-y divide-line text-sm">
        {staff.map((person) => (
          <li key={person.id} className="flex items-center justify-between gap-3 py-2">
            <span>{person.fullName} · {person.email} · {person.role}{person.disabled ? " · disabled" : ""}</span>
            <button
              type="button"
              className="underline"
              onClick={async () => {
                try {
                  await send("/api/admin/ai-studio/staff", {
                    method: "PATCH",
                    headers: { "content-type": "application/json" },
                    body: JSON.stringify({ id: person.id, disabled: !person.disabled }),
                  });
                  await onChanged();
                } catch (reason) {
                  onError(reason instanceof Error ? reason.message : "The account could not be updated");
                }
              }}
            >
              {person.disabled ? "Enable" : "Disable"}
            </button>
          </li>
        ))}
      </ul>
      <form
        className="mt-3 grid gap-2 sm:grid-cols-2"
        onSubmit={async (event) => {
          event.preventDefault();
          const formElement = event.currentTarget;
          const form = new FormData(formElement);
          try {
            const result = await send<{ mailed: boolean; link?: string }>("/api/admin/ai-studio/staff", {
              method: "POST",
              headers: { "content-type": "application/json" },
              body: JSON.stringify({
                fullName: form.get("fullName"),
                email: form.get("email"),
                role: form.get("role"),
                storeId: form.get("storeId") || "",
              }),
            });
            formElement.reset();
            await onChanged();
            onNotice(result.mailed ? "Invitation email sent" : `Mail is not configured. Password link: ${result.link ?? ""}`);
          } catch (reason) {
            onError(reason instanceof Error ? reason.message : "The account could not be created");
          }
        }}
      >
        <label className="block text-sm">Name<input name="fullName" required className="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label>
        <label className="block text-sm">Email<input name="email" type="email" required className="mt-1 w-full rounded-lg border border-line px-3 py-2" /></label>
        <label className="block text-sm">Role
          <select name="role" className="mt-1 w-full rounded-lg border border-line px-3 py-2">
            <option value="administrator">Administrator</option>
            <option value="content_editor">Content editor</option>
            <option value="owner">Owner</option>
          </select>
        </label>
        <label className="block text-sm">Store
          <select name="storeId" className="mt-1 w-full rounded-lg border border-line px-3 py-2">
            <option value="">Platform owner</option>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>{store.name}</option>
            ))}
          </select>
        </label>
        <button type="submit" className="rounded-full bg-ink px-4 py-2 text-sm text-canvas">Invite</button>
      </form>
    </div>
  );
}
