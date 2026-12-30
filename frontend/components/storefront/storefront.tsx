"use client";

import { Bricolage_Grotesque } from "next/font/google";
import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { ArrowUp, Share2 } from "lucide-react";
import { departmentLabel, type Department, type StorefrontPayload } from "@/lib/types";
import { shopDepartments } from "@/lib/catalog";
import { MediaImage } from "@/components/media-image";
import { ShopMark } from "@/components/shop-mark";
import { Catalog, HeroPanel } from "@/components/storefront/catalog";
import { StoreProvider, useStore } from "@/components/storefront/context";
import { Footer } from "@/components/storefront/footer";
import { CookieBar } from "@/components/cookie-bar";
import { Newsletter } from "@/components/storefront/newsletter";
import { IconBag, IconClose, IconMenu, IconSearch, IconUser } from "@/components/storefront/icons";
import { MemberDialog } from "@/components/storefront/member-dialog";
import { Overlays } from "@/components/storefront/overlays";

const display = Bricolage_Grotesque({ subsets: ["latin"], display: "swap" });

const motion = `
@keyframes nn-rise { from { opacity: 0; transform: translateY(12px) } }
@keyframes nn-pop { 50% { transform: scale(1.5) } }
.nn-rise { animation: nn-rise .35s ease-out backwards }
.nn-pop { animation: nn-pop .35s ease-out }
.nn-shell button { -webkit-tap-highlight-color: transparent; touch-action: manipulation }
@media (prefers-reduced-motion: reduce) { .nn-rise, .nn-pop { animation: none } }
`;

const tap = "transition-transform active:scale-90 motion-reduce:transform-none";
const iconButton = `relative grid h-11 w-11 place-items-center rounded-full ${tap}`;

function buzz() {
  if ("vibrate" in navigator) navigator.vibrate(8);
}

export function Storefront({ data, initialProductId }: { data: StorefrontPayload; initialProductId?: string }) {
  return (
    <StoreProvider data={data} initialProductId={initialProductId}>
      <Shell />
    </StoreProvider>
  );
}

function Shell() {
  const store = useStore();
  const handled = useRef(false);
  const headerRef = useRef<HTMLElement>(null);
  const navMeasureRef = useRef<HTMLDivElement>(null);
  const slotRef = useRef<HTMLDivElement>(null);
  const announcementRef = useRef<HTMLDivElement>(null);
  const [announcementVisible, setAnnouncementVisible] = useState(true);
  const [isMobile, setIsMobile] = useState(false);
  const [announcementHeight, setAnnouncementHeight] = useState(0);
  const [slide, setSlide] = useState(0);
  const [slideShift, setSlideShift] = useState(100);
  const [slideSmooth, setSlideSmooth] = useState(false);
  const [showTop, setShowTop] = useState(false);
  const [offline, setOffline] = useState(false);
  const [copied, setCopied] = useState(false);
  const homeHeroes = store.data.heroes.filter((hero) => !hero.department).sort((left, right) => left.sort - right.sort);
  const hero1 = homeHeroes[0];
  const hero2 = homeHeroes[1];
  const departments = shopDepartments(store.data);
  const menuOpen = store.overlays.at(-1)?.type === "menu";
  const menuHidesAnnouncement = menuOpen && isMobile;
  const barShown = announcementVisible && !menuHidesAnnouncement;
  // The bottom bar steps aside for sheets and dialogs so it never covers their buttons.
  const covered = store.overlays.length > 0 || Boolean(store.accountOpen);

  useLayoutEffect(() => {
    const header = headerRef.current;
    const slot = slotRef.current;
    const measure = navMeasureRef.current;
    if (!header || !slot || !measure) return;

    let shownKey = "";
    const fit = () => {
      const mobile = window.matchMedia("(max-width: 767px)").matches;
      setIsMobile((current) => (current === mobile ? current : mobile));
      const widths = new Map<Department, number>();
      for (const node of measure.querySelectorAll<HTMLElement>("[data-department]")) {
        const id = node.dataset.department;
        if (id) widths.set(id as Department, node.offsetWidth);
      }
      const gap = 16;
      if (mobile) return;
      let shown = shopDepartments(store.data).map((department) => department.slug);
      if (store.data.settings.slug === "shop") shown = shown.slice(0, 5);
      while (shown.length > 0) {
        const needed = shown.reduce((total, id) => total + (widths.get(id) ?? 0), 0) + gap * (shown.length - 1);
        if (needed + 24 <= slot.clientWidth) break;
        shown = shown.slice(0, -1);
      }
      const next = shown.join();
      if (next === shownKey) return;
      shownKey = next;
      store.setNavDepartments(shown);
    };

    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(header);
    return () => observer.disconnect();
  }, []);

  const messages = store.data.settings.announcement
    .split(/\n+/)
    .map((line) => line.replace(/\s+/g, " ").trim())
    .filter(Boolean);
  const showAnnouncement = messages.length > 0 && !store.searchOpen;
  const message = messages[slide % Math.max(messages.length, 1)] ?? "";

  useLayoutEffect(() => {
    const node = announcementRef.current;
    if (!node || !showAnnouncement) {
      setAnnouncementHeight(0);
      return;
    }
    const measure = () => {
      const navBottom = headerRef.current?.getBoundingClientRect().bottom ?? 64;
      const top = Number.parseFloat(getComputedStyle(node).top);
      const overlap = Number.isFinite(top) ? Math.max(0, navBottom - top) : 0;
      setAnnouncementHeight(Math.max(0, node.offsetHeight - overlap));
    };
    measure();
    const observer = new ResizeObserver(measure);
    observer.observe(node);
    return () => observer.disconnect();
  }, [message, showAnnouncement]);

  useEffect(() => {
    if (messages.length === 0) return;
    setSlideSmooth(false);
    setSlideShift(100);
    let enterFrame = 0;
    const start = requestAnimationFrame(() => {
      enterFrame = requestAnimationFrame(() => {
        setSlideSmooth(true);
        setSlideShift(0);
      });
    });
    if (messages.length < 2) {
      return () => {
        cancelAnimationFrame(start);
        cancelAnimationFrame(enterFrame);
      };
    }
    const leave = window.setTimeout(() => setSlideShift(-100), 4200);
    const advance = window.setTimeout(() => setSlide((current) => (current + 1) % messages.length), 4700);
    return () => {
      cancelAnimationFrame(start);
      cancelAnimationFrame(enterFrame);
      window.clearTimeout(leave);
      window.clearTimeout(advance);
    };
  }, [slide, messages.length]);

  useLayoutEffect(() => {
    const header = headerRef.current;
    const bar = announcementRef.current;
    let frame = 0;
    let running = true;
    const place = () => {
      const navBottom = header?.getBoundingClientRect().bottom ?? 64;
      const announced = showAnnouncement && barShown && bar ? bar.getBoundingClientRect().bottom : navBottom;
      document.documentElement.style.setProperty("--nn-sheet-top", `${Math.max(navBottom, announced)}px`);
    };
    const tick = () => {
      if (!running) return;
      place();
      frame = requestAnimationFrame(tick);
    };
    place();
    tick();
    const stop = () => {
      running = false;
      cancelAnimationFrame(frame);
      place();
    };
    bar?.addEventListener("transitionend", stop);
    const timeout = window.setTimeout(stop, 360);
    return () => {
      stop();
      bar?.removeEventListener("transitionend", stop);
      window.clearTimeout(timeout);
    };
  }, [announcementHeight, barShown, showAnnouncement]);

  useEffect(() => {
    const positions = new WeakMap<EventTarget, number>();
    positions.set(window, window.scrollY);
    const onScroll = (event: Event) => {
      const target = event.target;
      let y = 0;
      let node: EventTarget;
      if (target instanceof Document) {
        y = window.scrollY;
        node = window;
        setShowTop(y > 900);
      } else if (target instanceof HTMLElement) {
        y = target.scrollTop;
        node = target;
      } else {
        return;
      }
      const previous = positions.has(node) ? (positions.get(node) ?? y) : node === window ? window.scrollY : 0;
      positions.set(node, y);
      const delta = y - previous;
      if (Math.abs(delta) < 6) return;
      if (y <= 8) setAnnouncementVisible(true);
      else setAnnouncementVisible(delta < 0);
    };
    document.addEventListener("scroll", onScroll, { capture: true, passive: true });
    return () => document.removeEventListener("scroll", onScroll, true);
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
    if (handled.current) return;
    const params = new URLSearchParams(window.location.search);
    const intent = params.get("payment_intent");
    if (params.get("redirect_status") !== "succeeded" || !intent) return;
    handled.current = true;
    void fetch("/api/checkout/stripe/confirm", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ paymentIntentId: intent }),
    }).then(async (response) => {
      const receipt = await response.json();
      if (response.ok && (receipt.status === "paid" || receipt.status === "received")) {
        store.clearBag();
        store.rememberOrder({ orderId: receipt.orderId, orderNumber: receipt.orderNumber, email: receipt.email });
        store.showSuccess(receipt);
        window.history.replaceState({}, "", `/${store.data.settings.slug}`);
      }
    });
  }, [store]);

  async function share() {
    const url = `${window.location.origin}/${store.data.settings.slug}`;
    try {
      if (navigator.share) await navigator.share({ title: store.data.settings.companyName, url });
      else {
        await navigator.clipboard.writeText(url);
        setCopied(true);
        window.setTimeout(() => setCopied(false), 2000);
      }
    } catch {
      // The person closed the share sheet.
    }
  }

  const bagBadge =
    store.bagCount > 0 ? (
      <span key={store.bagCount} className="nn-pop absolute right-0 top-0 grid h-5 min-w-5 place-items-center rounded-full bg-black px-1 text-xs font-bold text-white">
        {store.bagCount}
      </span>
    ) : null;

  const memberDot = store.member ? <span className="absolute right-2 top-2 h-2.5 w-2.5 rounded-full bg-green-500" /> : null;

  const tabs = [
    { label: "Home", icon: <span aria-hidden="true" className="text-2xl leading-none">⌂</span>, onClick: store.goHome },
    { label: "Search", icon: <IconSearch />, onClick: store.toggleSearch },
    { label: "Bag", icon: <IconBag />, onClick: store.toggleBag, extra: bagBadge },
    { label: store.member ? "Account" : "Sign in", icon: <IconUser />, onClick: store.toggleAccount, extra: memberDot },
  ];

  return (
    <div className={`nn-shell ${display.className} min-h-screen bg-white`}>
      <style>{motion}</style>
      <h1 className="sr-only">{store.data.settings.companyName}</h1>
      <header ref={headerRef} className="fixed inset-x-0 top-0 z-50 grid h-16 grid-cols-[auto_minmax(0,1fr)_auto] items-center bg-white px-3">
        <button type="button" aria-label={store.data.settings.companyName} onClick={store.goHome} className={`relative z-10 ${tap}`}>
          <ShopMark name={store.data.settings.companyName} logo={store.data.settings.logo} />
        </button>
        <div ref={slotRef} className="flex min-w-0 items-center justify-center">
          <div ref={navMeasureRef} className="pointer-events-none absolute -left-[9999px] flex gap-4" aria-hidden="true">
            {departments.map((department) => (
              <span key={department.slug} data-department={department.slug} className="border-b-2 border-transparent px-1 text-base">
                {departmentLabel(department.slug, store.data.departments)}
              </span>
            ))}
          </div>
          <nav className={`items-center justify-center gap-4 ${store.navDepartments.length > 0 ? "hidden md:flex" : "hidden"}`}>
            {store.navDepartments.map((department) => (
              <button
                key={department}
                type="button"
                aria-current={store.department === department ? "true" : undefined}
                onClick={() => {
                  setAnnouncementVisible(false);
                  store.chooseDepartment(department);
                }}
                className={`border-b-2 px-1 py-2 text-base transition-colors ${store.department === department ? "border-ink font-bold" : "border-transparent hover:border-line"}`}
              >
                {departmentLabel(department, store.data.departments)}
              </button>
            ))}
          </nav>
        </div>
        <div className="relative z-10 flex items-center">
          <button type="button" aria-label="Share this shop" onClick={() => void share()} className={iconButton}>
            <Share2 className="h-5 w-5" aria-hidden />
          </button>
          {/* On phones these live in the bottom bar, and return here while a sheet is open. */}
          <div className={`items-center ${covered ? "flex" : "hidden md:flex"}`}>
            <button type="button" aria-label="Search" onClick={store.toggleSearch} className={iconButton}>
              <IconSearch />
            </button>
            <button type="button" aria-label={store.member ? "Account" : "Sign in"} aria-expanded={store.accountOpen} onClick={store.toggleAccount} className={iconButton}>
              <IconUser />
              {memberDot}
            </button>
            <button type="button" aria-label={`Bag, ${store.bagCount} items`} onClick={store.toggleBag} className={iconButton}>
              <IconBag />
              {bagBadge}
            </button>
          </div>
          <button type="button" aria-label={menuOpen ? "Close menu" : "Menu"} onClick={() => (menuOpen ? store.back() : store.push({ type: "menu" }))} className={iconButton}>
            {menuOpen ? <IconClose /> : <IconMenu />}
          </button>
        </div>
      </header>

      <div className="pb-24 pt-16 md:pb-0">
        {store.searchOpen ? (
          <div className="nn-rise sticky top-16 z-40 border-b border-line bg-white px-4 py-3">
            <label className="flex items-center gap-2 rounded-full bg-canvas px-4 py-3">
              <IconSearch className="h-5 w-5" />
              {/* 16px text stops iPhones zooming in on focus. */}
              <input
                autoFocus
                type="search"
                enterKeyHint="search"
                aria-label="Search products"
                value={store.searchQuery}
                onChange={(event) => store.setSearchQuery(event.target.value)}
                onKeyDown={(event) => { if (event.key === "Enter") event.currentTarget.blur(); }}
                placeholder="What are you looking for?"
                className="w-full bg-transparent text-base outline-none [&::-webkit-search-cancel-button]:hidden"
              />
              {store.searchQuery ? (
                <button type="button" aria-label="Clear search" onClick={() => store.setSearchQuery("")} className="p-2">
                  <IconClose className="h-4 w-4" />
                </button>
              ) : null}
            </label>
          </div>
        ) : showAnnouncement ? (
          <>
            <div aria-hidden="true" style={{ height: announcementHeight }} />
            <div
              ref={announcementRef}
              className={`fixed inset-x-0 top-16 overflow-hidden border-b border-line bg-canvas px-6 py-3 text-center text-sm font-bold leading-5 text-ink transition-transform duration-300 ease-out ${menuHidesAnnouncement ? "z-[35]" : "z-[45]"} ${barShown ? "translate-y-0" : "-translate-y-full pointer-events-none"}`}
            >
              <p
                className="mx-auto min-h-10 w-full max-w-3xl motion-reduce:!transition-none"
                style={{ transform: `translateX(${slideShift}%)`, transition: slideSmooth ? "transform 500ms ease-out" : "none" }}
              >
                {message}
              </p>
            </div>
          </>
        ) : null}

        {hero1?.image ? (
          <HeroPanel zoom image={hero1.image} eyebrow={hero1.eyebrow} headline={hero1.headline} buttonLabel={hero1.buttonLabel} onShop={store.scrollToCatalog} />
        ) : null}
        {store.data.highlights.length > 0 ? (
          <div className="no-scrollbar flex snap-x snap-mandatory scroll-px-4 gap-3 overflow-x-auto px-4 py-4">
            {store.data.highlights.map((highlight, index) => (
              <button
                key={highlight.id}
                type="button"
                aria-label={highlight.categoryName || "Shop now"}
                style={{ animationDelay: `${Math.min(index, 5) * 70}ms` }}
                onClick={() => (highlight.categoryName ? store.openCategory(highlight.categoryName) : store.scrollToCatalog())}
                className="nn-rise relative h-54 w-38 shrink-0 snap-start overflow-hidden rounded-2xl transition-transform active:scale-95 md:h-80 md:w-60"
              >
                <MediaImage src={highlight.image} alt="" className="h-full w-full object-cover" width={400} loading="lazy" />
                {highlight.categoryName ? (
                  <span className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/80 to-transparent px-3 pb-3 pt-10 text-left text-base font-bold text-white">
                    {highlight.categoryName}
                  </span>
                ) : null}
              </button>
            ))}
          </div>
        ) : null}
        {hero2?.image ? (
          <HeroPanel zoom image={hero2.image} eyebrow={hero2.eyebrow} headline={hero2.headline} buttonLabel={hero2.buttonLabel} onShop={store.scrollToCatalog} />
        ) : null}
        <Catalog />
        {store.data.settings.plan === "link" ? null : <Newsletter />}
        <Footer settings={store.data.settings} items={store.data.footer} help={store.data.help} flush />
      </div>

      {!covered ? (
        <>
          {showTop ? (
            <button type="button" aria-label="Back to top" onClick={() => window.scrollTo({ top: 0, behavior: "smooth" })} className={`nn-rise fixed bottom-24 right-4 z-30 grid h-12 w-12 place-items-center rounded-full border border-line bg-white shadow-lg md:bottom-6 ${tap}`}>
              <ArrowUp className="h-5 w-5" aria-hidden />
            </button>
          ) : null}
          <nav aria-label="Main" className="fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 rounded-t-3xl border-t border-line bg-white px-2 pt-1 pb-[calc(0.25rem+env(safe-area-inset-bottom))] shadow-[0_-4px_20px_rgba(0,0,0,0.08)] md:hidden">
            {tabs.map((tab) => (
              <button key={tab.label} type="button" onClick={() => { buzz(); tab.onClick(); }} className={`flex min-h-14 flex-col items-center justify-center gap-1 text-[13px] font-medium ${tap}`}>
                <span className="relative grid h-7 w-14 place-items-center">
                  {tab.icon}
                  {tab.extra}
                </span>
                {tab.label}
              </button>
            ))}
          </nav>
        </>
      ) : null}
      {offline || copied ? (
        <p role="status" className="nn-rise fixed inset-x-4 bottom-24 z-[60] mx-auto max-w-sm rounded-full bg-black px-4 py-3 text-center text-sm font-bold text-white md:bottom-6">
          {copied ? "Shop link copied" : "You’re offline. Check your connection."}
        </p>
      ) : null}
      <Overlays />
      <MemberDialog />
      <CookieBar />
    </div>
  );
}