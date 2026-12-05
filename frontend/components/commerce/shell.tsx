"use client";

import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { Box, Images, LayoutDashboard, Megaphone, Moon, MoreHorizontal, Package, Send, Settings, Share2, Sparkles, Sun, Warehouse } from "lucide-react";

const primary = [
  ["", "Overview", LayoutDashboard],
  ["/product-studio", "Studio", Images],
  ["/products", "Products", Package],
  ["/inventory", "Inventory", Warehouse],
] as const;

const more = [
  ["/publishing", "Publishing", Send],
  ["/social", "Social", Share2],
  ["/activity", "AI activity", Sparkles],
] as const;

const settingsLink = ["/settings", "Settings", Settings] as const;

const links = [...primary, ...more, settingsLink];

export function CommerceShell({ slug, children }: { slug: string; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const routerRef = useRef(router);
  routerRef.current = router;
  const mainRef = useRef<HTMLElement>(null);
  const [light, setLight] = useState(false);
  const [moreOpen, setMoreOpen] = useState(false);
  const [headerHidden, setHeaderHidden] = useState(false);
  const [message, setMessage] = useState("Checking your plan…");
  const [batch, setBatch] = useState<{ id: string; done: number; total: number; status: string } | null>(null);
  const base = `/${slug}/studio`;

  useEffect(() => {
    setLight(window.localStorage.getItem("studio-theme") === "light");
  }, []);

  useEffect(() => {
    let stop = false;
    async function load() {
      const response = await fetch(`/api/studio/${slug}`);
      if (response.status === 401) {
        routerRef.current.replace("/studio");
        return;
      }
      const json = (await response.json()) as { capacity?: { message: string }; batch?: { id: string; done: number; total: number; status: string } | null };
      if (stop) return;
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

  return (
    <div className={`commerce-studio ${light ? "light" : ""}`}>
      <div className="mx-auto flex h-dvh max-w-6xl overflow-hidden">
        <aside className="hidden h-dvh w-56 shrink-0 overflow-y-auto border-r border-line px-3 py-4 lg:block">
          <p className="px-3 text-sm font-semibold">Commerce Studio</p>
          <nav className="mt-4 space-y-1">
            {links.map(([path, label, Icon]) => (
              <Link key={path} href={`${base}${path}`} className={`flex min-h-11 items-center gap-2 rounded-lg px-3 py-2 text-sm ${active(path) ? "bg-canvas font-medium text-ink" : "text-muted"}`}>
                <Icon className="h-4 w-4 shrink-0" aria-hidden />
                {label}
              </Link>
            ))}
          </nav>
        </aside>
        <div className="relative flex min-w-0 flex-1 flex-col">
          <header className={`absolute inset-x-0 top-0 z-50 flex items-center gap-3 border-b border-line px-4 py-3 transition-transform duration-200 ${headerHidden && !moreOpen ? "-translate-y-full" : "translate-y-0"} ${light ? "bg-white" : "bg-[#07111f]"}`}>
            <Box className="h-5 w-5 shrink-0" aria-hidden />
            <div className="min-w-0 flex-1">
              <p className="truncate text-sm font-medium">Commerce Studio</p>
              <p className="truncate text-xs text-muted">{message}</p>
            </div>
            {batch && batch.total > 0 && batch.status === "running" ? (
              <Link href={`${base}/product-studio?batch=${batch.id}`} className="rounded-full border border-line px-3 py-1 text-xs">
                {batch.done}/{batch.total}
              </Link>
            ) : null}
            <button type="button" className="hidden h-11 w-11 place-items-center rounded-full border border-line lg:grid" onClick={toggleTheme} aria-label={light ? "Use dark theme" : "Use light theme"}>
              {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
            </button>
            <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line lg:hidden" aria-label="More" aria-expanded={moreOpen} onClick={() => setMoreOpen((open) => !open)}>
              <MoreHorizontal className="h-4 w-4" />
            </button>
          </header>
          {moreOpen ? (
            <div className="absolute inset-0 z-40 lg:hidden" onClick={() => setMoreOpen(false)}>
              <div className={`absolute inset-y-0 right-0 flex w-72 flex-col gap-2 border-l border-line p-4 pt-20 ${light ? "bg-white text-ink" : "bg-[#10182e] text-[#e8eefc]"}`} onClick={(event) => event.stopPropagation()}>
                {more.map(([path, label, Icon]) => (
                  <Link key={path} href={`${base}${path}`} onClick={() => setMoreOpen(false)} className={`flex min-h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm ${active(path) ? "bg-canvas font-medium" : ""}`}>
                    <Icon className="h-4 w-4" aria-hidden />
                    {label}
                  </Link>
                ))}
                <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line" onClick={toggleTheme} aria-label={light ? "Use dark theme" : "Use light theme"}>
                  {light ? <Moon className="h-4 w-4" /> : <Sun className="h-4 w-4" />}
                </button>
              </div>
            </div>
          ) : null}
          <main ref={mainRef} className="min-h-0 min-w-0 flex-1 overflow-x-hidden overflow-y-auto px-4 pb-28 pt-20 lg:pb-8">{children}</main>
        </div>
      </div>
      <nav className={`fixed inset-x-0 bottom-0 z-20 border-t border-line px-2 py-2 lg:hidden ${light ? "bg-white" : "bg-[#07111f]"}`}>
        <div className="mx-auto flex max-w-lg gap-1 overflow-x-auto">
          {primary.map(([path, label, Icon]) => (
            <Link key={path} href={`${base}${path}`} className={`flex min-h-11 min-w-[4.5rem] flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] ${active(path) ? "font-medium text-ink" : "text-muted"}`}>
              <Icon className="h-5 w-5" aria-hidden />
              {label}
            </Link>
          ))}
          <Link href={`${base}${settingsLink[0]}`} className={`flex min-h-11 min-w-[4.5rem] flex-1 flex-col items-center justify-center gap-1 px-1 text-[11px] ${active(settingsLink[0]) ? "font-medium text-ink" : "text-muted"}`}>
            <Settings className="h-5 w-5" aria-hidden />
            Settings
          </Link>
        </div>
      </nav>
      <span className="sr-only"><Megaphone /></span>
    </div>
  );
}
