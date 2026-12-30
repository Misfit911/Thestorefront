"use client";

import { Bricolage_Grotesque } from "next/font/google";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { CatalogueGate } from "@/components/commerce/catalogue-gate";
import { StudioSummaryProvider, type StudioSummary } from "@/components/commerce/studio-context";
import { ShopMark } from "@/components/shop-mark";
import { Bell, CreditCard, Download, ExternalLink, FileText, Images, LayoutDashboard, LogOut, Menu, Moon, Package, Send, Settings, Share2, ShoppingBag, Sparkles, Store, Sun, Warehouse, X } from "lucide-react";

const display = Bricolage_Grotesque({ subsets: ["latin"], display: "swap" });
const STUDIO_LOGO = "/NXTgen_logo.png";

const home = ["", "Home", LayoutDashboard] as const;
const orders = ["/orders", "Orders", ShoppingBag] as const;
const products = ["/products", "Products", Package] as const;
const studio = ["/product-studio", "AI Studio", Images] as const;

const groups = [
  { label: "Sell", items: [orders, ["/storefront", "Storefront", Store], ["/publishing", "Publishing", Send], ["/social", "Social", Share2]] as const },
  { label: "Catalogue", items: [products, ["/inventory", "Inventory", Warehouse], ["/drafts", "Drafts", FileText]] as const },
  { label: "Create", items: [studio, ["/activity", "AI activity", Sparkles]] as const },
  { label: "Account", items: [["/alerts", "Notices", Bell], ["/subscriptions", "Subscription", CreditCard], ["/settings", "Settings", Settings]] as const },
] as const;

const tabs = [home, products, studio, orders] as const;

const motion = `
@keyframes studio-page { from { opacity: 0; transform: translateY(10px) } }
@keyframes studio-sheet { from { transform: translateY(100%) } }
@keyframes studio-fade { from { opacity: 0 } }
.studio-page { animation: studio-page .25s ease-out }
.studio-sheet { animation: studio-sheet .32s cubic-bezier(.2,.9,.3,1) }
.studio-fade { animation: studio-fade .2s }
.commerce-studio a, .commerce-studio button { -webkit-tap-highlight-color: transparent; touch-action: manipulation }
@media (prefers-reduced-motion: reduce) { .studio-page, .studio-sheet, .studio-fade { animation: none } }
`;

const tap = "transition-transform active:scale-95 motion-reduce:transform-none";
const iconButton = `grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line ${tap}`;

function buzz() {
  if ("vibrate" in navigator) navigator.vibrate(8);
}

export function CommerceShell({
  slug,
  children,
  industry: initialIndustry = "apparel",
  catalogueReady: initialCatalogueReady = true,
  shop: initialShop,
  staff: initialStaff,
  capacityMessage = "Checking your plan…",
}: {
  slug: string;
  children: React.ReactNode;
  industry?: string;
  catalogueReady?: boolean;
  shop?: StudioSummary["shop"];
  staff?: StudioSummary["staff"];
  capacityMessage?: string;
}) {
  const pathname = usePathname();
  const router = useRouter();
  const shellRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const touchStart = useRef<number | null>(null);
  const [light, setLight] = useState(false);
  const [menuOpen, setMenuOpen] = useState(false);
  const [drag, setDrag] = useState(0);
  const [offline, setOffline] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [shop, setShop] = useState({
    id: initialShop?.id ?? "",
    name: initialShop?.name || "Studio",
    logo: initialShop?.logo ?? "",
    plan: initialShop?.plan ?? "",
    currency: initialShop?.currency,
    timezone: initialShop?.timezone,
    industry: initialShop?.industry ?? initialIndustry,
  });
  const [staff, setStaff] = useState<StudioSummary["staff"]>(initialStaff ?? { fullName: "", role: "" });
  const [industry, setIndustry] = useState(initialIndustry);
  const [catalogueReady, setCatalogueReady] = useState(initialCatalogueReady);
  const [message, setMessage] = useState(capacityMessage);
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
    if (!cached) return;
    try {
      if (initialShop?.id) return;
      const value = JSON.parse(cached) as { id?: string; name?: string; logo?: string; message?: string };
      setShop((current) => ({ ...current, id: value.id ?? "", name: value.name ?? "Studio", logo: value.logo ?? "" }));
      if (value.message) setMessage(value.message);
    } catch {
      window.localStorage.removeItem(`commerce-studio:${slug}`);
    }
  }, [slug, initialShop?.id]);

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
    const update = () => setOffline(!navigator.onLine);
    update();
    window.addEventListener("online", update);
    window.addEventListener("offline", update);
    return () => {
      window.removeEventListener("online", update);
      window.removeEventListener("offline", update);
    };
  }, []);

  useEffect(() => {
    setMenuOpen(false);
    setHeaderHidden(false);
    mainRef.current?.scrollTo({ top: 0 });
  }, [pathname]);

  useEffect(() => {
    if (!menuOpen) return;
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setMenuOpen(false);
    };
    window.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = previous;
      window.removeEventListener("keydown", onKey);
    };
  }, [menuOpen]);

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
    const backoff = () => schedule(Math.min(60_000, 8_000 * 2 ** Math.min(failures, 3)));

    async function load() {
      if (stop || inFlight) return;
      inFlight = true;
      controller = new AbortController();
      try {
        const response = await fetch(`/api/studio/${encodeURIComponent(slug)}?scope=status`, { signal: controller.signal, cache: "no-store" });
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
          setPollError({ status: response.status, message: "Unable to refresh shop status right now. Retrying…" });
          backoff();
          return;
        }

        const json = (await response.json().catch(() => null)) as {
          shop?: { id: string; name: string; logo: string; plan?: string; currency?: string; timezone?: string; industry?: string; catalogueReady?: boolean };
          staff?: { fullName: string; role: string };
          capacity?: { message: string };
          batch?: { id: string; done: number; total: number; status: string } | null;
          badges?: { orders?: number; alerts?: number };
          degraded?: boolean;
        } | null;
        if (stop || !json) {
          failures += 1;
          backoff();
          return;
        }

        failures = 0;
        setPollError(json.degraded ? { status: 206, message: "Some live counts are temporarily delayed." } : null);
        if (json.shop) {
          const nextShop = {
            id: json.shop.id || "",
            name: json.shop.name || "Studio",
            logo: json.shop.logo || "",
            plan: json.shop.plan || "",
            currency: json.shop.currency,
            timezone: json.shop.timezone,
            industry: json.shop.industry || shop.industry || industry,
          };
          setShop(nextShop);
          if (json.shop.industry) setIndustry(json.shop.industry);
          if (typeof json.shop.catalogueReady === "boolean") setCatalogueReady(json.shop.catalogueReady);
          try {
            window.localStorage.setItem(`commerce-studio:${slug}`, JSON.stringify({ id: nextShop.id, name: nextShop.name, logo: nextShop.logo, message: json.capacity?.message ?? messageRef.current }));
          } catch {
            // Ignore storage quota/privacy failures.
          }
        }
        if (json.staff) setStaff({ fullName: json.staff.fullName || "", role: json.staff.role || "" });
        if (json.capacity?.message) setMessage(json.capacity.message);
        if (json.badges) {
          setBadges({
            orders: typeof json.badges.orders === "number" ? json.badges.orders : 0,
            alerts: typeof json.badges.alerts === "number" ? json.badges.alerts : 0,
          });
        }
        const nextBatch = json.batch ?? null;
        setBatch((current) => {
          if (!nextBatch) return null;
          if (current && current.id === nextBatch.id && current.status === nextBatch.status && current.done === nextBatch.done && current.total === nextBatch.total) return current;
          return nextBatch;
        });
        schedule(8_000);
      } catch (error) {
        if (stop || (error instanceof Error && error.name === "AbortError")) return;
        failures += 1;
        setPollError({ status: 0, message: "Connection issue while refreshing shop status. Retrying…" });
        backoff();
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
      const focused = document.activeElement;
      if (focused && ["INPUT", "TEXTAREA", "SELECT"].includes(focused.tagName)) return;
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
    return Boolean(pathname) && (path === "" ? pathname === base : pathname.startsWith(`${base}${path}`));
  }

  function openStudio(event: { preventDefault: () => void }, path: string) {
    buzz();
    setMenuOpen(false);
    if (path === "/product-studio" && active(path)) {
      event.preventDefault();
      window.location.reload();
    }
  }

  async function shareShop() {
    const url = `${window.location.origin}/${slug}`;
    try {
      if (navigator.share) await navigator.share({ title: shop.name, url });
      else {
        await navigator.clipboard.writeText(url);
        window.alert("Shop link copied");
      }
    } catch {
      // The person closed the share sheet.
    }
  }

  function signOut() {
    void fetch("/api/auth/staff/logout", { method: "POST" }).then(() => router.replace("/studio"));
  }

  const surface = light ? "bg-white text-[#14205C]" : "bg-[#14205C] text-white";
  const current = groups.find((group) => group.items.some(([path]) => active(path)));

  const badge = (count: number) =>
    count > 0 ? (
      <span className="grid h-5 min-w-5 place-items-center rounded-full bg-[#FFC21A] px-1 text-xs font-bold text-[#14205C]">{count > 99 ? "99+" : count}</span>
    ) : null;

  // One categorised menu: tiles in the mobile sheet, rows in the desktop sidebar.
  const menu = (tiles: boolean) =>
    groups.map((group) => (
      <section key={group.label} className="mt-5">
        <h2 className="mb-2 px-1 text-base font-extrabold">{group.label}</h2>
        <div className={tiles ? "grid grid-cols-3 gap-2" : "space-y-1"}>
          {group.items.map(([path, label, Icon]) => (
            <Link
              key={path}
              href={`${base}${path}`}
              onClick={(event) => openStudio(event, path)}
              aria-current={active(path) ? "page" : undefined}
              className={`relative flex rounded-2xl ${tap} ${tiles ? "min-h-24 flex-col items-center justify-center gap-2 border border-line px-1 text-center text-sm" : "min-h-11 items-center gap-3 px-3 text-base"} ${active(path) ? "bg-[#FFC21A] font-bold text-[#14205C]" : ""}`}
            >
              <Icon className={tiles ? "h-6 w-6" : "h-5 w-5"} aria-hidden />
              <span>{label}</span>
              <span className={tiles ? "absolute right-2 top-2" : "ml-auto"}>{badge(badgeFor(path))}</span>
            </Link>
          ))}
        </div>
      </section>
    ));

  const actions = (
    <div className="mt-6 space-y-2 text-base">
      <a href={`/${slug}`} target="_blank" rel="noopener noreferrer" className={`flex min-h-12 items-center justify-center gap-2 rounded-full bg-[#FFC21A] font-bold text-[#14205C] ${tap}`}>
        <ExternalLink className="h-5 w-5" aria-hidden /> Go to shop
      </a>
      <button type="button" onClick={() => void shareShop()} className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-line ${tap}`}>
        <Share2 className="h-5 w-5" aria-hidden /> Share shop link
      </button>
      <button type="button" onClick={toggleTheme} className={`flex min-h-12 w-full items-center justify-center gap-2 rounded-full border border-line ${tap}`}>
        {light ? <Moon className="h-5 w-5" aria-hidden /> : <Sun className="h-5 w-5" aria-hidden />}
        {light ? "Use dark theme" : "Use light theme"}
      </button>
      <button type="button" onClick={signOut} className={`flex min-h-12 w-full items-center justify-center gap-2 ${tap}`}>
        <LogOut className="h-5 w-5" aria-hidden /> Sign out
      </button>
    </div>
  );

  return (
    <div ref={shellRef} className={`commerce-studio ${display.className} flex flex-col overflow-hidden ${light ? "light" : ""}`}>
      <style>{motion}</style>
      <StudioSummaryProvider
        value={{
          shop: {
            id: shop.id,
            name: shop.name,
            plan: shop.plan,
            logo: shop.logo,
            currency: shop.currency,
            timezone: shop.timezone,
            industry: shop.industry ?? industry,
          },
          staff,
          capacity: { message },
        }}
      >
      {!catalogueReady ? <CatalogueGate slug={slug} industry={industry} onReady={() => setCatalogueReady(true)} /> : null}

      <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 overflow-hidden">
        <aside className="hidden h-full min-h-0 w-64 shrink-0 overflow-y-auto border-r border-line px-3 py-4 lg:block">
          <img src={STUDIO_LOGO} alt="NXTgen" className="h-8 w-auto max-w-[160px] px-3 object-contain" />
          <Link href={base} className={`mt-4 flex min-h-11 items-center gap-3 rounded-2xl px-3 text-base ${active("") ? "bg-[#FFC21A] font-bold text-[#14205C]" : ""}`}>
            <LayoutDashboard className="h-5 w-5" aria-hidden /> Home
          </Link>
          {menu(false)}
          {actions}
        </aside>

        <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
          <header
            className={`absolute inset-x-0 top-0 z-30 flex items-center gap-3 rounded-b-3xl px-4 pb-3 pt-[calc(0.75rem+env(safe-area-inset-top))] shadow-lg transition-transform duration-200 ${headerHidden ? "-translate-y-full" : ""} ${surface}`}
          >
            <ShopMark name={shop.name} logo={shop.logo} />
            <div className="min-w-0 flex-1">
              <p className="truncate text-xl font-extrabold leading-tight">{shop.name}</p>
              <p className="truncate text-sm opacity-80">{message}</p>
            </div>
            <StudioInstall slug={slug} storeId={shop.id} />
            <Link href={`${base}/alerts`} aria-label={`Notices, ${badges.alerts} new`} className={`relative ${iconButton}`}>
              <Bell className="h-5 w-5" aria-hidden />
              <span className="absolute -right-1 -top-1">{badge(badges.alerts)}</span>
            </Link>
          </header>

          <main
            ref={mainRef}
            className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto overscroll-contain px-4 pb-32 pt-[calc(5.5rem+env(safe-area-inset-top))] text-base lg:pb-8"
          >
            {offline ? (
              <p role="status" className="mb-3 rounded-2xl bg-[#FFC21A] px-4 py-3 text-sm font-bold text-[#14205C]">You’re offline. Changes may not save.</p>
            ) : null}
            {pollError ? (
              <div role="status" className="mb-3 flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-line bg-canvas px-4 py-3 text-sm text-muted">
                <span>{pollError.message}</span>
                {pollError.status === 401 ? (
                  <Link href="/studio" className="font-bold text-ink underline">Sign in</Link>
                ) : pollError.status !== 403 && pollError.status !== 404 ? (
                  <button type="button" className="min-h-11 font-bold text-ink underline" onClick={() => setRetryNonce((value) => value + 1)}>Retry now</button>
                ) : null}
              </div>
            ) : null}
            {batch && batch.total > 0 && batch.status === "running" ? (
              <Link href={`${base}/product-studio?batch=${batch.id}`} className={`mb-3 block rounded-2xl border border-line p-4 ${tap}`}>
                <span className="flex justify-between text-sm font-bold">
                  <span>AI Studio is working</span>
                  <span>{batch.done} of {batch.total}</span>
                </span>
                <span className="mt-2 block h-2 overflow-hidden rounded-full bg-gray-500/30">
                  <span className="block h-full rounded-full bg-[#FFC21A] transition-all duration-500" style={{ width: `${Math.min(100, (batch.done / batch.total) * 100)}%` }} />
                </span>
              </Link>
            ) : null}
            {current ? (
              <nav aria-label={current.label} className="mb-4 flex gap-2 overflow-x-auto pb-1 lg:hidden">
                {current.items.map(([path, label]) => (
                  <Link key={path} href={`${base}${path}`} onClick={buzz} className={`flex min-h-11 shrink-0 items-center rounded-full border border-line px-4 text-sm ${tap} ${active(path) ? "bg-[#FFC21A] font-bold text-[#14205C]" : ""}`}>
                    {label}
                  </Link>
                ))}
              </nav>
            ) : null}
            <div key={pathname} className="studio-page">{children}</div>
            <p className="mt-8 border-t border-line pt-4 text-sm text-muted">
              Spot an issue? Send a screenshot or recording and a quick note to our{" "}
              <a className="underline underline-offset-4" href="https://wa.me/254704416016" target="_blank" rel="noopener noreferrer">WhatsApp</a> support.
            </p>
          </main>
        </div>
      </div>

      <nav aria-label="Main" className={`fixed inset-x-0 bottom-0 z-20 rounded-t-3xl px-2 pt-2 pb-[calc(0.5rem+env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.2)] lg:hidden ${surface}`}>
        <div className="mx-auto grid max-w-lg grid-cols-5 items-end">
          {tabs.map(([path, label, Icon]) => {
            const main = path === "/product-studio";
            return (
              <Link key={path} href={`${base}${path}`} onClick={(event) => openStudio(event, path)} aria-current={active(path) ? "page" : undefined} className={`relative flex min-h-14 flex-col items-center justify-end gap-1 text-[13px] ${tap} ${active(path) ? "font-extrabold" : "opacity-80"}`}>
                <span className={`grid place-items-center rounded-full transition-all ${main ? "-mt-7 h-14 w-14 bg-[#FFC21A] text-[#14205C] shadow-lg" : `h-8 w-14 ${active(path) ? "bg-[#FFC21A] text-[#14205C]" : ""}`}`}>
                  <Icon className={main ? "h-7 w-7" : "h-5 w-5"} aria-hidden />
                </span>
                {label}
                <span className="absolute right-2 top-0">{badge(badgeFor(path))}</span>
              </Link>
            );
          })}
          <button type="button" aria-expanded={menuOpen} onClick={() => { buzz(); setDrag(0); setMenuOpen(true); }} className={`flex min-h-14 flex-col items-center justify-end gap-1 text-[13px] opacity-80 ${tap}`}>
            <span className="grid h-8 place-items-center"><Menu className="h-5 w-5" aria-hidden /></span>
            Menu
          </button>
        </div>
      </nav>

      {menuOpen ? (
        <div className="studio-fade fixed inset-0 z-50 flex items-end bg-black/60 lg:hidden" onClick={() => setMenuOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Menu"
            onClick={(event) => event.stopPropagation()}
            style={{ transform: `translateY(${drag}px)` }}
            className={`studio-sheet flex max-h-[85%] w-full flex-col rounded-t-[2rem] ${surface}`}
          >
            {/* Drag this handle area down to close */}
            <div
              className="touch-none px-4 pt-3"
              onTouchStart={(event) => { touchStart.current = event.touches[0].clientY; }}
              onTouchMove={(event) => { if (touchStart.current !== null) setDrag(Math.max(0, event.touches[0].clientY - touchStart.current)); }}
              onTouchEnd={() => {
                touchStart.current = null;
                if (drag > 80) setMenuOpen(false);
                setDrag(0);
              }}
            >
              <span className="mx-auto block h-1.5 w-12 rounded-full bg-gray-400" />
              <div className="mt-2 flex items-center justify-between">
                <img src={STUDIO_LOGO} alt="NXTgen" className="h-8 w-auto max-w-[140px] object-contain" />
                <button type="button" aria-label="Close menu" className={iconButton} onClick={() => setMenuOpen(false)}>
                  <X className="h-5 w-5" aria-hidden />
                </button>
              </div>
            </div>
            <div className="min-h-0 overflow-y-auto overscroll-contain px-4 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
              {menu(true)}
              {actions}
            </div>
          </div>
        </div>
      ) : null}
      </StudioSummaryProvider>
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
  function install() {
    if (window.matchMedia("(display-mode: standalone)").matches && typeof Notification !== "undefined" && Notification.permission === "granted") {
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
      .catch(() => setNote("Install prompt could not open"));
  }
  return (
    <span className="flex items-center gap-2">
      <button type="button" className={iconButton} aria-label="Install" onClick={install}>
        <Download className="h-5 w-5" aria-hidden />
      </button>
      <button type="button" className="hidden h-11 rounded-full border border-line px-3 text-sm sm:inline" onClick={() => {
        void fetch(`/api/studio/${slug}/push-test`, { method: "POST" }).then(async (response) => {
          const json = (await response.json().catch(() => ({}))) as { error?: string };
          setNote(response.ok ? "Test sent" : json.error || "Test was not sent");
        });
      }}>Test</button>
      {note ? <span role="status" className="max-w-24 truncate text-sm">{note}</span> : null}
    </span>
  );
}