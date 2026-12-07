"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { ShopMark } from "@/components/shop-mark";
import { Bell, ExternalLink, FileText, Images, LayoutDashboard, Megaphone, Moon, MoreHorizontal, Package, Send, Settings, Share2, ShoppingBag, Sparkles, Store, Sun, Warehouse } from "lucide-react";

const primary = [
  ["", "Overview", LayoutDashboard],
  ["/product-studio", "Studio", Images],
  ["/products", "Products", Package],
  ["/inventory", "Inventory", Warehouse],
] as const;

const more = [
  ["/drafts", "Drafts", FileText],
  ["/orders", "Orders", ShoppingBag],
  ["/storefront", "Storefront", Store],
  ["/alerts", "Alerts", Bell],
  ["/publishing", "Publishing", Send],
  ["/social", "Social", Share2],
  ["/activity", "AI activity", Sparkles],
  ["/settings", "Settings", Settings],
] as const;

const settingsLink = ["/settings", "Settings", Settings] as const;

const links = [...primary, ...more];

export function CommerceShell({ slug, children }: { slug: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const shellRef = useRef<HTMLDivElement>(null);
  const mainRef = useRef<HTMLElement>(null);
  const [light, setLight] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [shop, setShop] = useState({ id: "", name: "Commerce Studio", logo: "" });
  const [message, setMessage] = useState("Checking your plan…");
  const [batch, setBatch] = useState<{ id: string; done: number; total: number; status: string } | null>(null);
  const base = `/${slug}/studio`;

  useEffect(() => {
    setLight(window.localStorage.getItem("studio-theme") === "light");
  }, []);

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
    async function load() {
      const response = await fetch(`/api/studio/${slug}`);
      if (response.status === 401) {
        routerRef.current.replace("/studio");
        return;
      }
      const json = (await response.json()) as { shop?: { id: string; name: string; logo: string }; capacity?: { message: string }; batch?: { id: string; done: number; total: number; status: string } | null };
      if (stop) return;
      if (json.shop) setShop({ id: json.shop.id || "", name: json.shop.name || "Commerce Studio", logo: json.shop.logo || "" });
      if (json.capacity?.message) setMessage((current) => (current === json.capacity?.message ? current : json.capacity!.message));
      const nextBatch = json.batch ?? null;
      setBatch((current) => {
        if (!nextBatch) return current ? null : current;
        if (current && current.id === nextBatch.id && current.status === nextBatch.status && current.done === nextBatch.done && current.total === nextBatch.total) return current;
        return nextBatch;
      });
    }
    void load();
    const timer = window.setInterval(() => void load(), 8000);
    return () => {
      stop = true;
      window.clearInterval(timer);
    };
  }, [slug]);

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
  <div className="mx-auto flex min-h-0 w-full max-w-6xl flex-1 overflow-hidden">
    <aside className="hidden h-full min-h-0 w-56 shrink-0 overflow-y-auto border-r border-line px-3 py-4 lg:block">
      <p className="px-3 text-sm font-semibold">Commerce Studio</p>
      <nav className="mt-4 space-y-1">
        {links.map(([path, label, Icon]) => (
          <Link
            key={path}
            href={`${base}${path}`}
            onClick={(event) => openStudio(event, path)}
            className={`flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm ${active(path) ? "bg-canvas font-medium text-ink" : "text-muted"}`}
          >
            <Icon className="h-4 w-4 shrink-0" aria-hidden />
            {label}
          </Link>
        ))}
        <a
          href={`/${slug}`}
          target="_blank"
          rel="noopener noreferrer"
          className="flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm text-muted"
        >
          <ExternalLink className="h-4 w-4 shrink-0" aria-hidden />
          Go to webapp
        </a>
      </nav>
    </aside>

    <div className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden">
      <header
        className={`absolute inset-x-0 top-0 z-50 flex items-center gap-3 border-b border-line px-4 py-3 transition-transform duration-200 ${headerHidden && !moreOpen ? "-translate-y-full" : "translate-y-0"} ${light ? "bg-white" : "bg-[#07111f]"}`}
      >
        <ShopMark name={shop.name} logo={shop.logo} />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">Commerce Studio</p>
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
            {more.map(([path, label, Icon]) => (
              <Link
                key={path}
                href={`${base}${path}`}
                onClick={() => setMoreOpen(false)}
                className={`flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-sm ${active(path) ? "bg-canvas font-medium" : ""}`}
              >
                <Icon className="h-4 w-4" aria-hidden />
                {label}
              </Link>
            ))}
            <a
              href={`/${slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="flex min-h-11 shrink-0 items-center gap-2 rounded-lg border border-line px-3 text-sm"
            >
              <ExternalLink className="h-4 w-4" aria-hidden />
              Go to webapp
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
        {children}
      </main>
    </div>
  </div>

  <nav className={`fixed inset-x-0 bottom-0 z-20 border-t border-line px-2 py-2 lg:hidden ${light ? "bg-white" : "bg-[#07111f]"}`}>
    <div className="mx-auto flex max-w-lg gap-1 overflow-x-auto">
      {primary.map(([path, label, Icon]) => (
        <Link
          key={path}
          href={`${base}${path}`}
          onClick={(event) => openStudio(event, path)}
          className={`flex min-h-11 min-w-[4.5rem] flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] ${active(path) ? "font-medium text-ink" : "text-muted"}`}
        >
          <Icon className="h-5 w-5" aria-hidden />
          {label}
        </Link>
      ))}
      <Link
        href={`${base}${settingsLink[0]}`}
        className={`flex min-h-11 min-w-[4.5rem] flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] ${active(settingsLink[0]) ? "font-medium text-ink" : "text-muted"}`}
      >
        <Settings className="h-5 w-5" aria-hidden />
        Settings
      </Link>
    </div>
  </nav>

  <span className="sr-only"><Megaphone /></span>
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
      <button type="button" className="h-11 rounded-full border border-line px-3 text-xs" onClick={() => {
        const prompt = (window as Window & { deferredInstall?: { prompt: () => Promise<void> } }).deferredInstall;
        if (prompt) void prompt.prompt().then(() => subscribe());
        else void subscribe();
      }}>Install</button>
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
