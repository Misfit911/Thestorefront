"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CatalogueGate } from "@/components/commerce/catalogue-gate";
import { ShopMark } from "@/components/shop-mark";
import { Bell, ChevronDown, CreditCard, Download, ExternalLink, FileText, Images, LayoutDashboard, LogOut, Moon, MoreHorizontal, Package, Send, Settings, Share2, ShoppingBag, Sparkles, Store, Sun, Warehouse } from "lucide-react";

const STUDIO_LOGO = "/NXTgen_logo.png";

const bottom = [
  ["", "Overview", LayoutDashboard],
  ["/product-studio", "AI Studio", Images],
  ["/products", "Products", Package],
  ["/inventory", "Inventory", Warehouse],
  ["/drafts", "Drafts", FileText],
] as const;

const groups = [
  { id: "catalogue", label: "Catalogue", items: [["/products", "Products", Package], ["/inventory", "Inventory", Warehouse], ["/drafts", "Drafts", FileText]] as const },
  // { id: "selling", label: "Selling", items: [["/orders", "Orders", ShoppingBag]] as const },
  { id: "store", label: "Store", items: [["/storefront", "Storefront", Store], ["/publishing", "Publishing", Send], ["/social", "Social", Share2]] as const },
  { id: "studio", label: "Studio", items: [["/product-studio", "AI Studio", Images], ["/activity", "AI activity", Sparkles]] as const },
] as const;

const extra = [
  ["/orders", "Orders", ShoppingBag],
  ["/alerts", "System notices", Bell],
  ["/subscriptions", "Subscriptions", CreditCard],
  ["/settings", "Settings", Settings],
] as const;

export function CommerceShell({
  slug,
  children,
  industry: initialIndustry = "apparel",
  catalogueReady: initialCatalogueReady = true,
}: {
  slug: string;
  children: React.ReactNode;
  industry?: string;
  catalogueReady?: boolean;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const shellRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const [light, setLight] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [openGroups, setOpenGroups] = useState<string[]>([]);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [shop, setShop] = useState({ id: "", name: "Studio", logo: "" });
  const [industry, setIndustry] = useState(initialIndustry);
  const [catalogueReady, setCatalogueReady] = useState(initialCatalogueReady);
  const [message, setMessage] = useState("Checking your plan…");
  const messageRef = useRef(message);
  const [pollError, setPollError] = useState<{ status: number; message: string } | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const [batch, setBatch] = useState<{ id: string; done: number; total: number; status: string } | null>(null);
  const [badges, setBadges] = useState({ orders: 0, alerts: 0 });
  const base = `/${slug}/studio`;
  const badgeFor = (path: string) => (path === "/orders" ? badges.orders : path === "/alerts" ? badges.alerts : 0);
  useEffect(() => {
    messageRef.current = message;
  }, [message]);

  useEffect(() => {
    setLight(window.localStorage.getItem("studio-theme") === "light");
    const cached = window.localStorage.getItem(`commerce-studio:${slug}`);
    if (cached) {
      try {
        const value = JSON.parse(cached) as { id?: string; name?: string; logo?: string; message?: string };
        setShop({ id: value.id ?? "", name: value.name ?? "Studio", logo: value.logo ?? "" });
        if (value.message) setMessage(value.message);
      } catch {
        window.localStorage.removeItem(`commerce-studio:${slug}`);
      }
    }
  }, [slug]);

  useEffect(() => {
    const shell = shellRef.current;
    if (!shell) return;
    let locked = window.innerHeight;
    let width = window.innerWidth;
    let ignoreShrink = false;
    const apply = (next: number) => {
      locked = next;
      shell.style.height = `${next}px`;
    };
    apply(locked);
    const arm = (target: EventTarget | null) => {
      if (target instanceof Element && target.closest("label")?.querySelector('input[type="file"]')) ignoreShrink = true;
      if (target instanceof HTMLInputElement && target.type === "file") ignoreShrink = true;
    };
    const onPointerDown = (event: PointerEvent) => arm(event.target);
    const onFocusIn = (event: FocusEvent) => arm(event.target);
    const onResize = () => {
      const next = window.innerHeight;
      const widthChanged = Math.abs(window.innerWidth - width) > 30;
      width = window.innerWidth;
      if (widthChanged || next >= locked || !ignoreShrink) apply(next);
    };
    const onWindowFocus = () => {
      apply(locked);
      window.setTimeout(() => {
        ignoreShrink = false;
      }, 500);
    };
    shell.addEventListener("pointerdown", onPointerDown, true);
    shell.addEventListener("focusin", onFocusIn);
    window.addEventListener("resize", onResize);
    window.addEventListener("focus", onWindowFocus);
    return () => {
      shell.removeEventListener("pointerdown", onPointerDown, true);
      shell.removeEventListener("focusin", onFocusIn);
      window.removeEventListener("resize", onResize);
      window.removeEventListener("focus", onWindowFocus);
      shell.style.height = "";
    };
  }, []);

  useEffect(() => {
    if (!moreOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [moreOpen]);

  useEffect(() => {
    let stop = false;
    let timer: number | undefined;
    let controller: AbortController | null = null;
    let inFlight = false;
    let failures = 0;

    function schedule(delayMs: number) {
      if (stop) return;
      if (timer !== undefined) window.clearTimeout(timer);
      timer = window.setTimeout(() => void load(), delayMs);
    }

    async function load() {
      if (stop || inFlight) return;
      inFlight = true;
      controller = new AbortController();
      try {
        const response = await fetch(`/api/studio/${encodeURIComponent(slug)}`, {
          signal: controller.signal,
          cache: "no-store",
        });
        if (stop) return;
        if (!response.ok) {
          if (response.status === 401 || response.status === 403 || response.status === 404) {
            setPollError({
              status: response.status,
              message:
                response.status === 401
                  ? "Your session expired. Sign in again."
                  : response.status === 403
                    ? "This account cannot access this shop."
                    : "This shop could not be found.",
            });
            return;
          }
          failures += 1;
          setPollError({
            status: response.status,
            message: "Unable to refresh shop status right now. Retrying…",
          });
          schedule(Math.min(60_000, 8_000 * 2 ** Math.min(failures, 3)));
          return;
        }

        const json = (await response.json().catch(() => null)) as {
          shop?: { id: string; name: string; logo: string; industry?: string; catalogueReady?: boolean };
          capacity?: { message: string };
          batch?: { id: string; done: number; total: number; status: string } | null;
          badges?: { orders?: number; alerts?: number };
          degraded?: boolean;
        } | null;
        if (stop || !json) {
          failures += 1;
          schedule(Math.min(60_000, 8_000 * 2 ** Math.min(failures, 3)));
          return;
        }

        failures = 0;
        setPollError(json.degraded ? { status: 206, message: "Some live counts are temporarily delayed." } : null);
        if (json.shop) {
          const nextShop = { id: json.shop.id || "", name: json.shop.name || "Studio", logo: json.shop.logo || "" };
          setShop(nextShop);
          if (json.shop.industry) setIndustry(json.shop.industry);
          if (typeof json.shop.catalogueReady === "boolean") setCatalogueReady(json.shop.catalogueReady);
          try {
            window.localStorage.setItem(
              `commerce-studio:${slug}`,
              JSON.stringify({ ...nextShop, message: json.capacity?.message ?? messageRef.current }),
            );
          } catch {
            // Ignore storage quota/privacy failures.
          }
        }
        if (json.capacity?.message) {
          const nextMessage = json.capacity.message;
          setMessage((current) => (current === nextMessage ? current : nextMessage));
        }
        if (json.badges) {
          setBadges({
            orders: typeof json.badges.orders === "number" ? json.badges.orders : 0,
            alerts: typeof json.badges.alerts === "number" ? json.badges.alerts : 0,
          });
        }
        const nextBatch = json.batch ?? null;
        setBatch((current) => {
          if (!nextBatch) return current ? null : current;
          if (
            current &&
            current.id === nextBatch.id &&
            current.status === nextBatch.status &&
            current.done === nextBatch.done &&
            current.total === nextBatch.total
          ) {
            return current;
          }
          return nextBatch;
        });
        schedule(8_000);
      } catch (error) {
        if (stop || (error instanceof Error && error.name === "AbortError")) return;
        failures += 1;
        setPollError({
          status: 0,
          message: "Connection issue while refreshing shop status. Retrying…",
        });
        schedule(Math.min(60_000, 8_000 * 2 ** Math.min(failures, 3)));
      } finally {
        inFlight = false;
      }
    }

    void load();
    return () => {
      stop = true;
      if (timer !== undefined) window.clearTimeout(timer);
      controller?.abort();
    };
  }, [slug, retryNonce]);

  useEffect(() => {
    const node = mainRef.current;
    if (!node) return;
    let last = node.scrollTop;
    function onScroll() {
      if (!node) return;
      const active = document.activeElement;
      if (active && ["INPUT", "TEXTAREA", "SELECT"].includes(active.tagName)) return;
      const next = node.scrollTop;
      const delta = next - last;
      if (next < 8) setHeaderHidden(false);
      else if (delta > 12) setHeaderHidden(true);
      else if (delta < -12) setHeaderHidden(false);
      last = next;
    }
    node.addEventListener("scroll", onScroll, { passive: true });
    return () => node.removeEventListener("scroll", onScroll);
  }, []);

  function toggleTheme() {
    const next = !light;
    setLight(next);
    window.localStorage.setItem("studio-theme", next ? "light" : "dark");
  }

  function active(path: string) {
    const href = `${base}${path}`;
    return Boolean(pathname) && (path === "" ? pathname === base : pathname.startsWith(href));
  }

  function openStudio(event: { preventDefault: () => void }, path: string) {
    if (path === "/product-studio" && active(path)) {
      event.preventDefault();
      window.location.reload();
    }
  }

  return (
    <div ref={shellRef} className={`commerce-studio flex flex-col overflow-hidden ${light ? "light" : ""}`}>
  {!catalogueReady ? <CatalogueGate slug={slug} industry={industry} onReady={() => setCatalogueReady(true)} /> : null}
  <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 overflow-hidden">
    <aside className="hidden h-full min-h-0 w-56 shrink-0 overflow-y-auto border-r border-line px-3 py-4 lg:block">
      <div className="px-3">
        <img src={STUDIO_LOGO} alt="NXTgen" className="h-8 w-auto max-w-[160px] object-contain" />
      </div>
      <nav className="mt-4 space-y-1">
        <Link href={base} className={`flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm ${active("") ? "bg-canvas font-medium text-ink" : "text-muted"}`}>
          <LayoutDashboard className="h-4 w-4 shrink-0" aria-hidden />
          Overview
        </Link>
        {groups.map((group) => (
          <div key={group.id}>
            <button type="button" className="flex min-h-11 w-full items-center justify-between rounded-lg px-3 py-2 text-sm text-muted" aria-expanded={openGroups.includes(group.id)} onClick={() => setOpenGroups((current) => current.includes(group.id) ? current.filter((id) => id !== group.id) : [...current, group.id])}>
              {group.label}
              <ChevronDown className={`h-4 w-4 ${openGroups.includes(group.id) ? "rotate-180" : ""}`} />
            </button>
            {openGroups.includes(group.id) ? group.items.map(([path, label, Icon]) => (
              <Link key={path} href={`${base}${path}`} onClick={(event) => openStudio(event, path)} className={`flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 pl-6 text-sm ${active(path) ? "bg-canvas font-medium text-ink" : "text-muted"}`}>
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                {label}
              </Link>
            )) : null}
          </div>
        ))}
        {extra.map(([path, label, Icon]) => {
          const count = badgeFor(path);
          return (
          <Link key={path} href={`${base}${path}`} className={`flex min-h-11 items-center justify-between gap-2 rounded-lg px-3 py-2 text-sm ${active(path) ? "bg-canvas font-medium text-ink" : "text-muted"}`}>
            <span className="flex items-center gap-2">
              <Icon className="h-4 w-4 shrink-0" aria-hidden />
              {label}
            </span>
            {count > 0 ? <span className="rounded-full bg-ink px-2 text-sm text-canvas">{count}</span> : null}
          </Link>
          );
        })}
        <button type="button" className="flex min-h-11 w-full items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted" onClick={() => void fetch("/api/auth/staff/logout", { method: "POST" }).then(() => router.replace("/studio"))}>
          <LogOut className="h-4 w-4 shrink-0" aria-hidden />
          Sign out
        </button>
        <a
          href={`/${slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted"
        >
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
          Go to Shop
        </a>
      </nav>
    </aside>

    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <header
        className={`absolute inset-x-0 top-0 z-50 flex items-center gap-3 border-b border-line px-4 py-3 transition-transform duration-200 ${headerHidden && !moreOpen ? "-translate-y-full" : "translate-y-0"} ${light ? "bg-white" : "bg-[#07111f]"}`}
      >
        <ShopMark name={shop.name} logo={shop.logo} />
        <div className="min-w-0 flex-1">
          <img src={STUDIO_LOGO} alt="NXTgen" className="h-8 w-auto max-w-[140px] object-contain" />
          <p className="truncate text-xs text-muted">{message}</p>
        </div>
        {batch && batch.total > 0 && batch.status === "running" ? (
          <Link href={`${base}/product-studio?batch=${batch.id}`} className="rounded-full border border-line px-3 py-1 text-xs">
            {batch.done}/{batch.total}
          </Link>
        ) : null}
        <StudioInstall slug={slug} storeId={shop.id} />
        <button
          type="button"
          className="hidden h-11 w-11 place-items-center rounded-full border border-line lg:grid"
          onClick={toggleTheme}
          aria-label={light ? "Use dark theme" : "Use light theme"}
        >
          {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
        </button>
        <button
          type="button"
          className="grid h-11 w-11 place-items-center rounded-full border border-line lg:hidden"
          aria-label="More"
          aria-expanded={moreOpen}
          onClick={() => setMoreOpen((open) => !open)}
        >
          <MoreHorizontal className="h-4 w-4" />
        </button>
      </header>

      {moreOpen ? (
        <div className="absolute inset-0 z-40 lg:hidden" onClick={() => setMoreOpen(false)}>
          <div
            className={`absolute inset-y-0 right-0 flex min-h-0 w-72 flex-col gap-2 overflow-y-auto overscroll-contain border-l border-line p-4 pt-20 ${light ? "bg-white text-ink" : "bg-[#10182e] text-[#e8eefc]"}`}
            onClick={(event) => event.stopPropagation()}
          >
            {groups.map((group) => (
              <div key={group.id} className="shrink-0">
                <button type="button" className="flex min-h-11 w-full items-center justify-between rounded-lg border border-line px-3 text-sm" onClick={() => setOpenGroups((current) => current.includes(group.id) ? current.filter((id) => id !== group.id) : [...current, group.id])}>
                  {group.label}
                  <ChevronDown className={`h-4 w-4 ${openGroups.includes(group.id) ? "rotate-180" : ""}`} />
                </button>
                {openGroups.includes(group.id) ? group.items.map(([path, label, Icon]) => (
                  <Link key={path} href={`${base}${path}`} onClick={() => setMoreOpen(false)} className="mt-1 flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm">
                    <Icon className="h-4 w-4" aria-hidden />
                    {label}
                  </Link>
                )) : null}
              </div>
            ))}
            {extra.map(([path, label, Icon]) => {
              const count = badgeFor(path);
              return (
              <Link key={path} href={`${base}${path}`} onClick={() => setMoreOpen(false)} className={`flex min-h-11 shrink-0 items-center justify-between gap-2 rounded-lg border border-line px-3 text-sm ${active(path) ? "bg-canvas font-medium" : ""}`}>
                <span className="flex items-center gap-2">
                  <Icon className="h-4 w-4" aria-hidden />
                  {label}
                </span>
                {count > 0 ? <span className="rounded-full bg-ink px-2 text-xs text-canvas">{count}</span> : null}
              </Link>
              );
            })}
            <button type="button" className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-sm" onClick={() => void fetch("/api/auth/staff/logout", { method: "POST" }).then(() => router.replace("/studio"))}>
              <LogOut className="h-4 w-4" aria-hidden />
              Sign out
            </button>
            <a
              href={`/${slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-sm"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              Go to Shop
            </a>
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-full border border-line"
              onClick={toggleTheme}
              aria-label={light ? "Use dark theme" : "Use light theme"}
            >
              {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
          </div>
        </div>
      ) : null}

      <main
        ref={mainRef}
        className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-28 pt-20 lg:pb-8"
      >
        {pollError ? (
          <div role="status" className="mb-4 flex flex-wrap items-center justify-between gap-2 rounded-xl border border-line bg-canvas px-3 py-2 text-xs text-muted">
            <span>{pollError.message}</span>
            {pollError.status === 401 ? (
              <Link href="/studio" className="font-medium underline underline-offset-4 text-ink">
                Sign in
              </Link>
            ) : pollError.status !== 403 && pollError.status !== 404 ? (
              <button
                type="button"
                className="font-medium underline underline-offset-4 text-ink"
                onClick={() => setRetryNonce((value) => value + 1)}
              >
                Retry now
              </button>
            ) : null}
          </div>
        ) : null}
        {children}
        <p className="mt-8 border-t border-line pt-4 text-xs text-muted">
          Spot an issue? Send a screenshot / recording and a quick note to our {" "}
          <a className="underline underline-offset-4" href="https://wa.me/254704416016" target="_blank" rel="noopener noreferrer">WhatsApp</a>{" "}
           support.
        </p>
      </main>
    </div>
  </div>

  <nav className={`fixed inset-x-0 bottom-0 z-20 border-t border-line px-1 py-2 lg:hidden ${light ? "bg-white" : "bg-[#07111f]"}`}>
    <div className="mx-auto flex max-w-lg items-center gap-0.5">
      {bottom.map(([path, label, Icon]) => (
        <Link
          key={path}
          href={`${base}${path}`}
          onClick={(event) => openStudio(event, path)}
          className={`flex min-h-11 min-w-0 flex-1 flex-col items-center justify-center gap-1 px-0.5 text-[10px] leading-tight sm:text-[11px] ${active(path) ? "font-medium text-ink" : "text-muted"}`}
        >
          <Icon className="h-5 w-5 shrink-0" aria-hidden />
          <span className="w-full truncate text-center">{label}</span>
        </Link>
      ))}
    </div>
  </nav>

</div>
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  const output = new Uint8Array(raw.length);
  for (let index = 0; index < raw.length; index += 1) output[index] = raw.charCodeAt(index);
  return output;
}

function StudioInstall({ slug, storeId }: { slug: string; storeId: string }) {
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    if (!("serviceWorker" in navigator)) return;
    void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
  }, []);
  async function subscribe() {
    const registration = await navigator.serviceWorker.ready;
    const permission = await Notification.requestPermission();
    if (permission !== "granted" || !storeId) return;
    const key = process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY;
    if (!key) {
      setNote("Push keys are missing");
      return;
    }
    const subscription = await registration.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: urlBase64ToUint8Array(key) });
    await fetch("/api/push/subscribe", {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ storeId, subscription }),
    });
  }
  return (
    <span className="flex items-center gap-2">
      <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line" aria-label="Install" onClick={() => {
        const standalone = window.matchMedia("(display-mode: standalone)").matches;
        if (standalone && typeof Notification !== "undefined" && Notification.permission === "granted") {
          setNote("Notifications are on");
          return;
        }
        const win = window as Window & {
          deferredInstall?: { prompt: () => Promise<void>; userChoice?: Promise<{ outcome: "accepted" | "dismissed" }> };
        };
        const prompt = win.deferredInstall;
        if (!prompt) {
          void subscribe();
          return;
        }
        win.deferredInstall = undefined;
        void prompt
          .prompt()
          .then(async () => {
            const choice = prompt.userChoice ? await prompt.userChoice : { outcome: "accepted" as const };
            if (choice.outcome === "accepted") await subscribe();
          })
          .catch(() => {
            setNote("Install prompt could not open");
          });
      }}><Download className="h-4 w-4" /></button>
      <button type="button" className="hidden h-11 rounded-full border border-line px-3 text-xs sm:inline" onClick={() => {
        void fetch(`/api/studio/${slug}/push-test`, { method: "POST" }).then(async (response) => {
          const json = (await response.json().catch(() => ({}))) as { error?: string };
          setNote(response.ok ? "Test sent" : json.error || "Test was not sent");
        });
      }}>Test</button>
      {note ? <span className="max-w-32 truncate text-xs text-muted">{note}</span> : null}
    </span>
  );
}
