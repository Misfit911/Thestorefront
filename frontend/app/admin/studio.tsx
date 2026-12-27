"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Pencil, Trash2 } from "lucide-react";
import {
  addCategoryAction,
  addDepartmentAction,
  addHeroAction,
  addHighlightAction,
  createStoreAction,
  deleteStoreAction,
  deleteCategoryAction,
  deleteDepartmentAction,
  deleteHeroAction,
  deleteHighlightAction,
  deleteProductAction,
  logoutAction,
  markConnectionRequestsSeenAction,
  moveCategoryAction,
  moveDepartmentAction,
  moveHighlightAction,
  renameDepartmentAction,
  saveAnnouncementAction,
  saveHeroAction,
  savePlatformAction,
  saveProductAction,
  saveSettingsAction,
  saveStorePromptAction,
  sendNoticeAction,
  setProductActiveAction,
  setStoreDirectoryVisibleAction,
  setVariantQuantityAction,
  storeLogoutAction,
  updateStoreAction,
} from "@/app/admin/actions";
import { IconPlus } from "@/components/storefront/icons";
import { OrdersPanel } from "@/app/admin/orders-panel";
import { Accordion, ApplicationsPanel, DashboardPanel, FooterEditor, OnboardingPanel, SeenDot, StudioPush } from "@/components/admin/studio-extra";
import { AiStudioPanel } from "@/components/admin/ai-studio-panel";
import { DeliveryCollectionPanel } from "@/components/admin/delivery-collection-panel";
import { inputClass, SaveNote, useSaveNote } from "@/components/commerce/save-note";
import { ServiceForm } from "@/components/commerce/service-form";
import { ThemeToggle } from "@/components/theme-toggle";
import { uploadImageFile } from "@/components/image-field";
import { formatMoney } from "@/lib/money";
import { WEEKDAYS } from "@/lib/hours";
import type { WeekdayKey } from "@/lib/delivery-estimate";
import { shouldHideServicePrice } from "@/lib/services";
import type { StockAlert } from "@/lib/types";
import { ImageField } from "@/components/image-field";
import { MediaImage } from "@/components/media-image";
import type { ManagedStore } from "@/lib/db/queries";
import { DEMO_DELIVERY_RETURNS } from "@/lib/policy";
import { DepartmentCatalogue } from "@/components/commerce/department-catalogue";
import { departmentLimit, departmentPresets } from "@/lib/industries";
import { ProductDetailsFields } from "@/components/commerce/product-details-fields";
import { PublishActionsPanel, type ChannelPublishResult, type PublishTarget } from "@/components/commerce/publish-actions-panel";
import { SocialCaptionsSection } from "@/components/commerce/social-captions-section";
import { SOCIAL_PLATFORM_IDS, SOCIAL_PLATFORMS, validateSocialCaption, type SocialCaptions } from "@/lib/social-captions";
import { CUSTOMS_SLUG, MAX_PRODUCT_IMAGES } from "@/lib/stores";
import { stockCombinations } from "@/lib/stock";
import { departmentLabel, type Department, type Gender, type Hero, type Product, type SourceShop, type StorefrontPayload } from "@/lib/types";

type StudioMode = "platform" | "store";
type Tab = "platform" | "stores" | "all-orders" | "dashboard" | "store" | "orders" | "catalogue" | "products" | "notifications" | "alerts" | "notices" | "onboarding" | "ai-studio";
type TabItem = [Tab, string, number];
const TAB_IDS: Tab[] = ["platform", "stores", "all-orders", "dashboard", "store", "orders", "catalogue", "products", "notifications", "alerts", "notices", "onboarding", "ai-studio"];

function isTab(value: string): value is Tab {
  return (TAB_IDS as string[]).includes(value);
}

function startingTab(value: string | undefined, allowed: Tab[], fallback: Tab): Tab {
  return value && isTab(value) && allowed.includes(value) ? value : fallback;
}

function rememberTab(id: Tab) {
  const url = new URL(window.location.href);
  url.searchParams.set("tab", id);
  window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
}

function allowedTabs(mode: StudioMode, hasData: boolean): Tab[] {
  if (mode === "platform") {
    const base: Tab[] = ["notifications", "notices", "platform", "stores", "all-orders", "onboarding", "ai-studio"];
    if (!hasData) return base;
    return [...base, "dashboard", "orders", "catalogue", "products", "store", "alerts"];
  }
  if (!hasData) return ["onboarding", "store", "ai-studio"];
  return ["onboarding", "orders", "catalogue", "products", "store", "notifications", "ai-studio"];
}

export function Studio({
  mode,
  platform,
  stores,
  data,
  applications = [],
  instagramRequests = [],
  alerts = [],
  placedCount = 0,
  orderStats = { todayCents: 0, placedCents: 0 },
  initialTab,
}: {
  mode: StudioMode;
  platform: { companyName: string; logo: string };
  stores: ManagedStore[];
  data: StorefrontPayload | null;
  applications?: { id: string; plan: string; businessName: string; phone: string; location: string; createdAt: Date | string }[];
  instagramRequests?: { id: string; title: string; body: string }[];
  alerts?: StockAlert[];
  placedCount?: number;
  orderStats?: { todayCents: number; placedCents: number };
  initialTab?: string;
}) {
  const fallbackTab: Tab = data ? (mode === "store" ? "orders" : "dashboard") : mode === "platform" ? "notifications" : "store";
  const [tab, setTab] = useState<Tab>(startingTab(initialTab, allowedTabs(mode, Boolean(data)), fallbackTab));
  const initialApplicationCount = applications.length + instagramRequests.length;
  const [orderCount, setOrderCount] = useState(placedCount);
  const [applicationCount, setApplicationCount] = useState(initialApplicationCount);
  const [syncedPlacedCount, setSyncedPlacedCount] = useState(placedCount);
  const [syncedApplicationCount, setSyncedApplicationCount] = useState(initialApplicationCount);
  if (placedCount !== syncedPlacedCount) {
    setSyncedPlacedCount(placedCount);
    setOrderCount(placedCount);
  }
  if (initialApplicationCount !== syncedApplicationCount) {
    setSyncedApplicationCount(initialApplicationCount);
    setApplicationCount(initialApplicationCount);
  }
  useEffect(() => {
    const storeId = data?.storeId ?? "";
    let stopped = false;
    async function loadCount() {
      const query = storeId ? `?storeId=${encodeURIComponent(storeId)}` : "";
      const response = await fetch(`/api/studio/placed-count${query}`, { cache: "no-store" });
      if (!response.ok || stopped) return;
      const json = (await response.json()) as { count?: number };
      if (typeof json.count === "number") setOrderCount(json.count);
    }
    const timer = window.setInterval(() => void loadCount(), 60_000);
    const onMessage = (event: MessageEvent) => {
      const payload = event.data as { type?: string; title?: string; storeId?: string } | null;
      if (!payload || payload.type !== "studio-order" || payload.title !== "New order") return;
      if (storeId && payload.storeId !== storeId) return;
      setOrderCount((count) => count + 1);
    };
    navigator.serviceWorker?.addEventListener("message", onMessage);
    return () => {
      stopped = true;
      window.clearInterval(timer);
      navigator.serviceWorker?.removeEventListener("message", onMessage);
    };
  }, [data?.storeId]);
  useEffect(() => {
    if (mode !== "platform") return;
    let stopped = false;
    async function loadApplications() {
      const response = await fetch("/api/studio/applications-count", { cache: "no-store" });
      if (!response.ok || stopped) return;
      const json = (await response.json()) as { count?: number };
      if (typeof json.count === "number") setApplicationCount(json.count);
    }
    void loadApplications();
    const timer = window.setInterval(() => void loadApplications(), 60_000);
    return () => {
      stopped = true;
      window.clearInterval(timer);
    };
  }, [mode]);
  useEffect(() => {
    const start = window.location.pathname;
    const link = document.querySelector('link[rel="manifest"]') ?? document.createElement("link");
    link.setAttribute("rel", "manifest");
    link.setAttribute("href", `/api/manifest?start=${encodeURIComponent(start)}`);
    if (!link.parentNode) document.head.appendChild(link);
  }, []);
  const pushStoreId = mode === "store" ? data?.storeId ?? null : null;
  const title = mode === "platform" ? platform.companyName : data?.settings.companyName || platform.companyName;
  const storeTabs: TabItem[] = data
    ? [
        ["onboarding", "Onboarding", 0],
        ["dashboard", "Home", 0],
        ["orders", "Orders", orderCount],
        ["catalogue", "Storefront", 0],
        ["products", "Products", alerts.length],
        ["store", "Settings", 0],
        ["notifications", "Alerts", alerts.length],
        ["ai-studio", "AI Product Studio", 0],
      ]
    : [
        ["onboarding", "Onboarding", 0],
        ["ai-studio", "AI Product Studio", 0],
      ];
  const alertTab: TabItem = ["alerts", "Alerts", alerts.length];
  const platformMenu: TabItem[] = [
    ["notifications", "Applications", applicationCount],
    ["platform", "Platform", 0],
    ["notices", "System notices", 0],
    ["stores", "Stores", 0],
    ["all-orders", "Orders", orderCount],
    ["ai-studio", "AI Product Studio", 0],
    ...(data ? [...storeTabs.filter(([id]) => id !== "notifications" && id !== "ai-studio"), alertTab] : [["onboarding", "Onboarding", 0] satisfies TabItem]),
  ];
  const menuTabs = mode === "platform" ? platformMenu : storeTabs.filter(([id]) => id !== "dashboard");
  function openTab(id: Tab) {
    setTab(id);
    rememberTab(id);
  }
  return (
    <div className="min-h-screen bg-[#f6f6f6] md:grid md:h-screen md:grid-cols-[220px_minmax(0,1fr)] md:overflow-hidden">
      <aside className="hidden bg-white md:block md:h-screen md:overflow-y-auto md:border-r md:border-line">
        <div className="px-4 py-5">
          <p className="text-md uppercase tracking-wide text-muted">{title}</p>
          <h1 className="text-xl font-medium">Studio</h1>
        </div>
        <nav className="flex flex-col gap-1 px-3 pb-6">
          {menuTabs.map(([id, label, count]) => (
            <button key={id} type="button" onClick={() => openTab(id)} className={`flex items-center justify-between rounded-xl px-3 py-2 text-left text-sm ${tab === id ? "bg-ink text-canvas" : "hover:bg-canvas"}`}>
              <span>
                {label}
                {mode === "platform" && data && id === "orders" ? <span className="mt-0.5 block text-md opacity-70">{data.settings.companyName}</span> : null}
              </span>
              {count > 0 ? <span className={`rounded-full px-2 text-xs ${tab === id ? "bg-canvas text-ink" : "bg-ink text-canvas"}`}>{count}</span> : null}
            </button>
          ))}
        </nav>
      </aside>
      <div className="min-w-0 md:h-screen md:overflow-y-auto">
        <header className="sticky top-0 z-20 bg-ink text-canvas">
          <div className="flex items-center gap-3 px-4 py-3">
            <div className="min-w-0 md:hidden">
              <p className="truncate text-md uppercase tracking-wide text-canvas/70">{title}</p>
              <h1 className="text-lg font-medium">Studio</h1>
            </div>
            <div className="ml-auto flex items-center gap-3">
              <ThemeToggle className="text-sm underline underline-offset-4" />
              <StudioPush storeId={pushStoreId} />
              <form action={mode === "store" && data ? storeLogoutAction.bind(null, data.settings.slug) : logoutAction}>
                <button type="submit" className="text-sm underline underline-offset-4">Sign out</button>
              </form>
            </div>
          </div>
          <nav className="no-scrollbar flex gap-2 overflow-x-auto px-4 py-2 md:hidden">
            {menuTabs.map(([id, label, count]) => (
              <button key={id} type="button" onClick={() => openTab(id)} className={`relative shrink-0 rounded-full px-4 py-2 text-sm ${tab === id ? "bg-white text-ink" : "bg-white/15 text-canvas"}`}>
                {label}
                {mode === "platform" && data && id === "orders" ? <span className="ml-1 text-md opacity-70">{data.settings.companyName}</span> : null}
                {count > 0 ? <span className="ml-2 rounded-full bg-ink px-1.5 text-[10px] text-canvas">{count}</span> : null}
              </button>
            ))}
          </nav>
          {mode === "platform" ? (
            <div className="flex gap-2 overflow-x-auto px-4 pb-2">
              <a href="/admin" className={`shrink-0 rounded-full px-4 py-2 text-sm ${data ? "bg-white/15 text-canvas" : "bg-white text-ink"}`}>All stores</a>
              {stores.map((store) => (
                <a key={store.id} href={`/admin?store=${store.slug}`} className={`shrink-0 rounded-full px-4 py-2 text-sm ${data?.storeId === store.id ? "bg-white text-ink" : "bg-white/15 text-canvas"}`}>
                  {store.companyName}
                </a>
              ))}
            </div>
          ) : null}
        </header>
        <div className="mx-auto min-w-0 max-w-5xl px-4 py-4 pb-16 [&_form]:min-w-0 [&_input]:max-w-full [&_input]:min-w-0 [&_select]:max-w-full [&_textarea]:max-w-full">
          {tab === "platform" ? <PlatformForm platform={platform} /> : null}
          {tab === "notices" && mode === "platform" ? <NoticesPanel stores={stores} /> : null}
          {tab === "stores" ? <StoresPanel stores={stores} /> : null}
          {tab === "notifications" && mode === "platform" ? <ApplicationsPanel applications={applications} instagramRequests={instagramRequests} onSeen={() => { void markConnectionRequestsSeenAction().then(() => setApplicationCount(applications.length)); }} /> : null}
          {(tab === "notifications" && mode === "store") || tab === "alerts" ? (
            <section className="rounded-2xl bg-white p-4">
              <h2 className="text-lg font-medium">Alerts</h2>
              {alerts.length === 0 ? <p className="mt-2 text-sm text-muted">No new sold-out alerts.</p> : (
                <ul className="mt-3 space-y-2 text-sm">
                  {alerts.map((alert) => {
                    const product = data?.products.find((item) => item.id === alert.productId);
                    return (
                      <li key={alert.id} className="flex items-center gap-2 border-t border-line py-2">
                        <SeenDot id={alert.id} />
                        <span>{[product?.name, alert.colorName, alert.sizeLabel].filter(Boolean).join(" · ")} is sold out</span>
                      </li>
                    );
                  })}
                </ul>
              )}
            </section>
          ) : null}
          {tab === "all-orders" ? <OrdersPanel showStore /> : null}
          {data && tab === "dashboard" ? <DashboardPanel data={data} alerts={alerts} orderStats={orderStats} pushStoreId={pushStoreId} /> : null}
          {data && tab === "store" ? (
            <div className="space-y-4">
              <StoreForm data={data} allowPassword={mode === "store"} credentials={mode === "platform"} />
              <Accordion title="Business rules">
                <FooterEditor data={data} embedded />
              </Accordion>
            </div>
          ) : null}
          {data && tab === "orders" ? <OrdersPanel storeId={data.storeId} /> : null}
          {data && tab === "catalogue" ? (
            <div className="space-y-4">
              <Accordion title="Announcement"><AnnouncementForm data={data} /></Accordion>
              {mode === "platform" ? <Accordion title="Heroes"><HeroForms data={data} /></Accordion> : null}
              <Accordion title="Highlight strip"><Highlights data={data} /></Accordion>
              <Accordion title="Main categories"><Categories data={data} /></Accordion>
            </div>
          ) : null}
          {data && tab === "products" ? <Products data={data} alerts={alerts} onStudio={() => openTab("ai-studio")} /> : null}
          {tab === "ai-studio" ? (
            <AiStudioPanel
              mode={mode}
              storeId={data?.storeId ?? null}
              stores={mode === "platform" ? stores.filter((store) => store.slug !== CUSTOMS_SLUG).map((store) => ({ id: store.id, name: store.companyName, currency: store.currency })) : data && data.settings.slug !== CUSTOMS_SLUG ? [{ id: data.storeId, name: data.settings.companyName, currency: data.settings.currency }] : []}
            />
          ) : null}
          {tab === "onboarding" ? <OnboardingPanel mode={mode} /> : null}
          <footer className="mt-10 border-t border-line pt-4 text-sm text-muted">
            Need any assistance? Contact us at our{" "}
            <a className="underline underline-offset-4" href="mailto:customsnairobi@gmail.com">email</a>
            {" "}or{" "}
            <a className="underline underline-offset-4" href="https://wa.me/254704416016" target="_blank" rel="noopener noreferrer">WhatsApp number</a>.
          </footer>
        </div>
      </div>
    </div>
  );
}

function savedNote(result: { error?: string } | { ok: true }) {
  return "error" in result ? result.error ?? "Saved" : "Saved";
}

function Notice({ message, kind = "error" }: { message: string | null; kind?: "error" | "success" }) {
  if (!message) return null;
  return <p className={`mt-3 text-sm ${kind === "success" ? "text-ink" : "text-sale"}`}>{message}</p>;
}

export function AnnouncementForm({ data }: { data: StorefrontPayload }) {
  const router = useRouter();
  const [announcement, setAnnouncement] = useState(data.settings.announcement);
  const save = useSaveNote();
  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await saveAnnouncementAction(data.storeId, announcement);
        save.report(result);
        if ("ok" in result) router.refresh();
      }}
    >
      <label className="block text-md">Announcement<span className="mt-1 block text-xs font-normal text-muted">One announcement per line. They take turns in the announcement bar in the homepage.</span><textarea className={inputClass(save.invalid("announcement"))} rows={4} value={announcement} onChange={(event) => { setAnnouncement(event.target.value); save.edit("announcement"); }} /></label>
      <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Save announcement</button>
      <SaveNote note={save.note} />
    </form>
  );
}

function PlatformForm({ platform }: { platform: { companyName: string; logo: string } }) {
  const router = useRouter();
  const [form, setForm] = useState(platform);
  const [message, setMessage] = useState<string | null>(null);
  return (
    <form
      className="space-y-3 min-w-0 overflow-hidden rounded-2xl bg-white p-4 sm:p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await savePlatformAction(form);
        setMessage(savedNote(result));
        router.refresh();
      }}
    >
      <h2 className="text-lg font-medium">Platform</h2>
      <p className="text-sm text-muted">This name is the page title for the directory and this studio. This logo is the favicon.</p>
      <label className="block text-sm">Company name<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={form.companyName} onChange={(event) => setForm({ ...form, companyName: event.target.value })} /></label>
      <ImageField label="Logo" value={form.logo} onChange={(logo) => setForm({ ...form, logo })} />
      <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Save platform</button>
      <Notice message={message} />
    </form>
  );
}

function NoticesPanel({ stores }: { stores: ManagedStore[] }) {
  const [query, setQuery] = useState("");
  const [chosen, setChosen] = useState<string[]>([]);
  const [title, setTitle] = useState("");
  const [body, setBody] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const needle = query.trim().toLowerCase();
  const matches = stores.filter((store) => !needle || store.companyName.toLowerCase().includes(needle) || store.slug.includes(needle)).slice(0, 8);
  return (
    <form
      className="space-y-3 rounded-2xl bg-white p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await sendNoticeAction({ storeIds: chosen, title, body });
        setMessage("error" in result ? result.error ?? "Could not send" : "Sent");
        if ("ok" in result) {
          setTitle("");
          setBody("");
          setChosen([]);
        }
      }}
    >
      <h2 className="text-lg font-medium">System notices</h2>
      <p className="text-sm text-muted">Search for a shop and send a notice. It appears in that shop’s NXTgen Studio.</p>
      <input className="w-full rounded-lg border border-line px-3 py-2" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search shops" />
      <ul className="overflow-hidden rounded-lg border border-line">
        {matches.map((store) => (
          <li key={store.id} className="border-t border-line first:border-t-0">
            <label className="flex items-center gap-2 px-3 py-2 text-sm">
              <input
                type="checkbox"
                checked={chosen.includes(store.id)}
                onChange={(event) => setChosen((current) => event.target.checked ? [...current, store.id] : current.filter((id) => id !== store.id))}
              />
              {store.companyName}
            </label>
          </li>
        ))}
      </ul>
      <label className="block text-sm">Title<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={title} onChange={(event) => setTitle(event.target.value)} required /></label>
      <label className="block text-sm">Message<textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2" rows={4} value={body} onChange={(event) => setBody(event.target.value)} /></label>
      <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Send notice</button>
      <Notice message={message} />
    </form>
  );
}

export function StorePromptForm({ data }: { data: StorefrontPayload }) {
  const router = useRouter();
  const [storePrompt, setStorePrompt] = useState(data.settings.storePrompt);
  const save = useSaveNote();
  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await saveStorePromptAction(data.storeId, storePrompt);
        save.report(result);
        if ("ok" in result) router.refresh();
      }}
    >
      <h2 className="text-lg font-medium">Store prompt</h2>
      <p className="text-sm text-muted">Describe the shop and its products. This adds context for generated descriptions. Leave out prices, sizes, and data-format instructions.</p>
      <textarea className={inputClass(save.invalid("storePrompt"))} rows={6} value={storePrompt} onChange={(event) => { setStorePrompt(event.target.value); save.edit("storePrompt"); }} placeholder="Describe the shop and what it sells. Include the style, the kinds of products, who they are for, and any words you want used or avoided." />
      <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Save store prompt</button>
      <SaveNote note={save.note} />
    </form>
  );
}

function StoreDirectoryToggle({ store }: { store: ManagedStore }) {
  const router = useRouter();
  const [visible, setVisible] = useState(store.directoryVisible);
  const [syncedVisible, setSyncedVisible] = useState(store.directoryVisible);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (store.directoryVisible !== syncedVisible) {
    setSyncedVisible(store.directoryVisible);
    setVisible(store.directoryVisible);
  }

  async function toggle() {
    if (busy) return;
    const next = !visible;
    setVisible(next);
    setError(null);
    setBusy(true);
    try {
      const result = await setStoreDirectoryVisibleAction(store.id, next);
      if ("error" in result) {
        setVisible(!next);
        setError(result.error ?? "Could not update visibility");
      } else {
        router.refresh();
      }
    } catch {
      setVisible(!next);
      setError("Could not update visibility");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="flex shrink-0 items-center gap-2 text-sm">
      <span className="text-muted">{visible ? "Shown" : "Hidden"} in /shops</span>
      <button
        type="button"
        role="switch"
        aria-checked={visible}
        aria-label={`Show ${store.companyName} in /shops`}
        disabled={busy}
        onClick={() => void toggle()}
        className={`relative inline-flex h-6 w-11 shrink-0 items-center rounded-full transition-colors disabled:opacity-50 ${visible ? "bg-ink" : "bg-line"}`}
      >
        <span className={`inline-block h-5 w-5 transform rounded-full bg-white shadow transition-transform ${visible ? "translate-x-5" : "translate-x-0.5"}`} />
      </button>
      {error ? <span className="text-xs text-sale">{error}</span> : null}
    </div>
  );
}

function StoresPanel({ stores }: { stores: ManagedStore[] }) {
  return (
    <div className="space-y-4">
      <StoreRegistryForm />
      {stores.map((store) => (
        <Accordion key={store.id} title={store.companyName} action={<StoreDirectoryToggle store={store} />}>
          <div className="space-y-4">
            <StoreRegistryForm store={store} />
            <DeliveryCollectionPanel
              storeId={store.id}
              country={store.country}
              currency={store.currency}
              deliveryEnabled={store.deliveryEnabled}
              pickupEnabled={store.pickupEnabled}
              pickupAddress={store.pickupAddress}
              freeDeliveryThresholdCents={store.freeDeliveryThresholdCents}
              vatInclusiveLabel={store.vatInclusiveLabel}
              mtaaniEnabled={store.mtaaniEnabled}
              rawProviders={store.deliveryProviders}
              rawMtaaniPoints={store.mtaaniPoints}
              packagingPresets={store.packagingPresets}
              defaultPackagingWeightKg={store.defaultPackagingWeightKg}
              handlingFeeCents={store.handlingFeeCents}
              vatRatePct={store.vatRatePct}
            />
          </div>
        </Accordion>
      ))}
    </div>
  );
}

function storeRegistryValues(store?: ManagedStore) {
  return {
    slug: store?.slug ?? "",
    companyName: store?.companyName ?? "",
    logo: store?.logo ?? "",
    description: store?.description ?? "",
    socialUrl: store?.socialUrl ?? "",
    facebookPageLink: store?.facebookPageLink ?? "",
    announcement: store?.announcement ?? "Delivery fees are calculated at checkout.",
    pickupAddress: store?.pickupAddress ?? "",
    deliveryFeeKes: String((store?.deliveryFeeCents ?? 0) / 100),
    freeDeliveryThresholdKes: String((store?.freeDeliveryThresholdCents ?? 0) / 100),
    subscriptionStatus: store?.subscriptionStatus ?? "trial",
    adminAccessEnabled: store?.adminAccessEnabled ?? true,
    plan: store?.plan ?? "link",
    industry: store?.industry ?? "apparel",
    country: store?.country ?? "KE",
    instagramUserId: store?.instagramUserId ?? "",
    instagramAccessToken: store?.instagramAccessToken ?? "",
    facebookPageId: store?.facebookPageId ?? "",
    facebookAccessToken: store?.facebookAccessToken ?? "",
    phone: store?.phone ?? "",
    email: store?.email ?? "",
    location: store?.location ?? "",
    setupPaid: store?.setupPaid ?? false,
    password: "",
  };
}

function StoreRegistryForm({ store }: { store?: ManagedStore }) {
  const router = useRouter();
  const baseline = storeRegistryValues(store);
  const [form, setForm] = useState(() => baseline);
  const [message, setMessage] = useState<string | null>(null);
  const [ok, setOk] = useState(false);
  const [field, setField] = useState<string | null>(null);
  function change<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    setMessage(null);
    setField(null);
  }
  function moneyField(key: "deliveryFeeKes" | "freeDeliveryThresholdKes") {
    const raw = form[key].trim();
    const amount = raw === "" ? 0 : Number(raw);
    if (!Number.isFinite(amount) || amount < 0) {
      setField(key);
      setMessage(`${key === "deliveryFeeKes" ? "Delivery fee" : "Free delivery from"}: enter a number`);
      setOk(false);
      return null;
    }
    return amount;
  }
  return (
    <form
      className="space-y-3 min-w-0 overflow-hidden rounded-2xl bg-white p-4 sm:p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        if (store) {
          const changes: Record<string, unknown> = {};
          for (const key of Object.keys(form) as (keyof typeof form)[]) {
            if (key === "password") {
              if (form.password) changes.password = form.password;
              continue;
            }
            if (form[key] === baseline[key]) continue;
            if (key === "deliveryFeeKes" || key === "freeDeliveryThresholdKes") {
              const amount = moneyField(key);
              if (amount === null) return;
              changes[key] = amount;
            } else {
              changes[key] = form[key];
            }
          }
          if (Object.keys(changes).length === 0) {
            setMessage("No changes to save");
            setOk(false);
            return;
          }
          const result = await updateStoreAction({ ...changes, id: store.id });
          setMessage(savedNote(result));
          setOk("ok" in result);
          setField("error" in result ? result.field ?? null : null);
          if ("ok" in result) {
            setForm((current) => ({ ...current, password: "" }));
            router.refresh();
          }
          return;
        }
        const deliveryFeeKes = moneyField("deliveryFeeKes");
        const freeDeliveryThresholdKes = moneyField("freeDeliveryThresholdKes");
        if (deliveryFeeKes === null || freeDeliveryThresholdKes === null) return;
        const result = await createStoreAction({ ...form, deliveryFeeKes, freeDeliveryThresholdKes });
        setMessage(savedNote(result));
        setOk("ok" in result);
        setField("error" in result ? result.field ?? null : null);
        if ("ok" in result) {
          setForm(storeRegistryValues());
          router.refresh();
        }
      }}
    >
      <h2 className="text-lg font-medium">{store ? store.companyName : "Register a store"}</h2>
      <label className="block text-sm">Path<input className={inputClass(field === "slug")} value={form.slug} required={!store} onChange={(event) => change("slug", event.target.value.toLowerCase())} placeholder="new_store" /></label>
      <p className="text-md text-muted">The shop opens at /{form.slug || "path"} and its studio at /{form.slug || "path"}/admin.</p>
      <label className="block text-sm">Company name<input className={inputClass(field === "companyName")} value={form.companyName} required={!store} onChange={(event) => change("companyName", event.target.value)} /></label>
      <div className="flex flex-wrap items-end gap-4">
        <label className="w-max text-sm">
          Choose your industry
          <select className="mt-1 block w-full rounded-lg border border-line px-3 py-2" value={form.industry} onChange={(event) => change("industry", event.target.value)}>
            <option value="apparel">Apparel and fashion</option>
            <option value="beauty-cosmetics">Beauty and cosmetics</option>
            <option value="furniture-hardware">Furniture and hardware</option>
            <option value="general-merchandise">General merchandise</option>
            <option value="electronics-gadgets">Electronics and gadgets</option>
          </select>
        </label>
        <label className="w-max text-sm">
          Country
          <select className="mt-1 block w-full rounded-lg border border-line px-3 py-2" value={form.country} onChange={(event) => change("country", event.target.value)}>
            <option value="KE">Kenya</option>
            <option value="GB">United Kingdom</option>
          </select>
        </label>
      </div>
      <ImageField label="Logo" value={form.logo} onChange={(logo) => change("logo", logo)} />
      <label className="block text-sm">Description<textarea className={inputClass(field === "description")} rows={3} value={form.description} onChange={(event) => change("description", event.target.value)} /></label>
      <label className="block text-sm">Instagram account link<input className={inputClass(field === "socialUrl")} value={form.socialUrl} onChange={(event) => change("socialUrl", event.target.value)} placeholder="https://instagram.com/yourshop" /></label>
      <label className="block text-sm">Facebook page link<input className={inputClass(field === "facebookPageLink")} value={form.facebookPageLink} onChange={(event) => change("facebookPageLink", event.target.value)} placeholder="https://facebook.com/yourpage" /></label>
      <label className="block text-sm">Instagram user id<input className={inputClass(false)} value={form.instagramUserId} onChange={(event) => change("instagramUserId", event.target.value)} placeholder="The numeric Instagram user id for this shop" /></label>
      <label className="block text-sm">Instagram access token<input className={inputClass(false)} value={form.instagramAccessToken} onChange={(event) => change("instagramAccessToken", event.target.value)} placeholder="Instagram access token" /></label>
      <label className="block text-sm">Facebook page id<input className={inputClass(false)} value={form.facebookPageId} onChange={(event) => change("facebookPageId", event.target.value)} placeholder="Facebook page id" /></label>
      <label className="block text-sm">Facebook page access token<input className={inputClass(false)} value={form.facebookAccessToken} onChange={(event) => change("facebookAccessToken", event.target.value)} placeholder="Facebook page access token" /></label>
      <label className="block text-sm">Announcement<textarea className={inputClass(false)} rows={3} value={form.announcement} onChange={(event) => change("announcement", event.target.value)} /></label>
      <label className="block text-sm">Pickup address<textarea className={inputClass(field === "pickupAddress")} rows={2} value={form.pickupAddress} onChange={(event) => change("pickupAddress", event.target.value)} /></label>
      <label className="block text-sm">Delivery fee ({form.country === "GB" ? "GBP" : "KES"})<input className={inputClass(field === "deliveryFeeKes")} value={form.deliveryFeeKes} onChange={(event) => change("deliveryFeeKes", event.target.value)} /></label>
      <label className="block text-sm">Free delivery from ({form.country === "GB" ? "GBP" : "KES"})<input className={inputClass(field === "freeDeliveryThresholdKes")} value={form.freeDeliveryThresholdKes} onChange={(event) => change("freeDeliveryThresholdKes", event.target.value)} /></label>
      <label className="block text-sm">Package
        <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={form.plan} onChange={(event) => change("plan", event.target.value)}>
          <option value="link">Link</option>
          <option value="growth">Growth</option>
          <option value="custom">Custom Brand</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.setupPaid} onChange={(event) => change("setupPaid", event.target.checked)} />
        Setup fee paid
      </label>
      <label className="block text-sm">Subscription
        <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={form.subscriptionStatus} onChange={(event) => change("subscriptionStatus", event.target.value)}>
          <option value="trial">Trial</option>
          <option value="active">Active</option>
          <option value="past_due">Past due</option>
          <option value="cancelled">Cancelled</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={form.adminAccessEnabled} onChange={(event) => change("adminAccessEnabled", event.target.checked)} />
        Admin access enabled
      </label>
      <label className="block text-sm">{store ? "New password" : "Studio password"}<input type="password" className={inputClass(field === "password")} value={form.password} required={!store} onChange={(event) => change("password", event.target.value)} /></label>
      <div className="flex flex-wrap gap-3">
        <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">{store ? "Save store" : "Register store"}</button>
        {store ? (
          <button
            type="button"
            className="rounded-full border border-sale px-5 py-2 text-sm text-sale"
            onClick={async () => {
              if (!window.confirm(`Delete ${store.companyName} and everything saved for this store?`)) return;
              const result = await deleteStoreAction(store.id);
              setMessage(savedNote(result));
              setOk("ok" in result);
              if ("ok" in result) router.push("/admin");
            }}
          >
            Delete store
          </button>
        ) : null}
      </div>
      <Notice message={message} kind={ok ? "success" : "error"} />
    </form>
  );
}

export function StoreForm({ data, allowPassword, credentials }: { data: StorefrontPayload; allowPassword: boolean; credentials: boolean }) {
  const router = useRouter();
  const money = data.settings.currency === "GBP" ? "GBP" : "KES";
  const [form, setForm] = useState({
    companyName: data.settings.companyName,
    logo: data.settings.logo,
    description: data.settings.description,
    socialUrl: data.settings.socialUrl,
    facebookPageLink: data.settings.facebookPageLink ?? "",
    pickupAddress: data.settings.pickupAddress,
    deliveryFeeKes: String(data.settings.deliveryFeeCents / 100),
    freeDeliveryThresholdKes: String(data.settings.freeDeliveryThresholdCents / 100),
    password: "",
    phone: data.settings.phone,
    email: data.settings.email,
    location: data.settings.location,
    locationUrl: data.settings.locationUrl,
    hoursDays: data.settings.hoursDays,
    hoursOpen: data.settings.hoursOpen,
    hoursClose: data.settings.hoursClose,
    pickupEnabled: data.settings.pickupEnabled,
    deliveryEnabled: data.settings.deliveryEnabled,
    mtaaniAccount: data.settings.mtaaniAccount,
    mpesaShortcode: data.settings.mpesaShortcode,
    mpesaPasskey: data.settings.mpesaPasskey,
    mpesaConsumerKey: data.settings.mpesaConsumerKey,
    mpesaConsumerSecret: data.settings.mpesaConsumerSecret,
    stripePublishableKey: data.settings.stripePublishableKey,
    stripeSecretKey: data.settings.stripeSecretKey,
  });
  const profile = useSaveNote();
  const payment = useSaveNote();
  function change<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    profile.edit(key);
    payment.edit(key);
  }
  return (
    <div className="space-y-3">
      <form
        className="space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const result = await saveSettingsAction({
            section: "profile",
            storeId: data.storeId,
            companyName: form.companyName,
            logo: form.logo,
            description: form.description,
            socialUrl: form.socialUrl,
            facebookPageLink: form.facebookPageLink,
            pickupAddress: form.pickupAddress,
            password: allowPassword ? form.password : "",
            phone: form.phone,
            email: form.email,
            location: form.location,
            locationUrl: form.locationUrl,
            hoursDays: form.hoursDays,
            hoursOpen: form.hoursOpen,
            hoursClose: form.hoursClose,
          });
          profile.report(result);
          if ("ok" in result) router.refresh();
        }}
      >
        <Accordion title="Business profile">
          <div className="space-y-3">
            <label className="block text-sm">Company name<input className={inputClass(profile.invalid("companyName"))} value={form.companyName} onChange={(event) => change("companyName", event.target.value)} /></label>
            <ImageField label="Logo" value={form.logo} onChange={(logo) => change("logo", logo)} />
            <label className="block text-sm">Phone<input className={inputClass(profile.invalid("phone"))} value={form.phone} onChange={(event) => change("phone", event.target.value)} /></label>
            <label className="block text-sm">Email<input className={inputClass(profile.invalid("email"))} value={form.email} onChange={(event) => change("email", event.target.value)} /></label>
            <label className="block text-sm">Location<textarea className={inputClass(profile.invalid("location"))} rows={2} value={form.location} onChange={(event) => change("location", event.target.value)} /></label>
            <label className="block text-sm">Google Maps link<span className="mt-1 block text-md font-normal text-muted">The location on a product opens this link.</span><input className={inputClass(profile.invalid("locationUrl"))} value={form.locationUrl} onChange={(event) => change("locationUrl", event.target.value)} placeholder="https://maps.google.com/..." /></label>
            <label className="block text-sm">Working days<input className={inputClass(profile.invalid("hoursDays"))} value={form.hoursDays} onChange={(event) => change("hoursDays", event.target.value)} placeholder="mon,tue,wed,thu,fri,sat" /></label>
            <div className="grid grid-cols-2 gap-3">
              <label className="block text-sm">Opens<input type="time" className={inputClass(profile.invalid("hoursOpen"))} value={form.hoursOpen} onChange={(event) => change("hoursOpen", event.target.value)} /></label>
              <label className="block text-sm">Closes<input type="time" className={inputClass(profile.invalid("hoursClose"))} value={form.hoursClose} onChange={(event) => change("hoursClose", event.target.value)} /></label>
            </div>
            <label className="block text-sm">Description<textarea className={inputClass(profile.invalid("description"))} rows={3} value={form.description} onChange={(event) => change("description", event.target.value)} /></label>
            <label className="block text-sm">Instagram account link<span className="mt-1 block text-md font-normal text-muted">The shop name in the copyright links here.</span><input className={inputClass(profile.invalid("socialUrl"))} value={form.socialUrl} onChange={(event) => change("socialUrl", event.target.value)} placeholder="https://instagram.com/yourshop" /></label>
            <label className="block text-sm">Facebook page link<input className={inputClass(profile.invalid("facebookPageLink"))} value={form.facebookPageLink} onChange={(event) => change("facebookPageLink", event.target.value)} placeholder="https://facebook.com/yourpage" /></label>
            {credentials ? <label className="block text-sm">Pickup address<textarea className={inputClass(profile.invalid("pickupAddress") || payment.invalid("pickupAddress"))} rows={2} value={form.pickupAddress} onChange={(event) => change("pickupAddress", event.target.value)} /></label> : null}
            {allowPassword ? <label className="block text-sm">Set new password<input type="password" className={inputClass(profile.invalid("password"))} value={form.password} onChange={(event) => change("password", event.target.value)} /></label> : null}
            <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Save changes</button>
            <SaveNote note={profile.note} />
          </div>
        </Accordion>
      </form>
      <form
        className="space-y-3"
        onSubmit={async (event) => {
          event.preventDefault();
          const deliveryFeeKes = Number(form.deliveryFeeKes);
          const freeDeliveryThresholdKes = Number(form.freeDeliveryThresholdKes);
          if (!Number.isFinite(deliveryFeeKes)) {
            payment.fail("deliveryFeeKes", "Delivery fee: enter a number");
            return;
          }
          if (!Number.isFinite(freeDeliveryThresholdKes)) {
            payment.fail("freeDeliveryThresholdKes", "Free delivery from: enter a number");
            return;
          }
          const result = await saveSettingsAction({
            section: "payment",
            storeId: data.storeId,
            deliveryFeeKes,
            freeDeliveryThresholdKes,
            pickupEnabled: form.pickupEnabled,
            deliveryEnabled: form.deliveryEnabled,
            mtaaniAccount: form.mtaaniAccount,
            mpesaShortcode: form.mpesaShortcode,
            mpesaPasskey: form.mpesaPasskey,
            mpesaConsumerKey: form.mpesaConsumerKey,
            mpesaConsumerSecret: form.mpesaConsumerSecret,
            stripePublishableKey: form.stripePublishableKey,
            stripeSecretKey: form.stripeSecretKey,
          });
          payment.report(result);
          if ("ok" in result) router.refresh();
        }}
      >
        <Accordion title="Payment details">
          <div className="space-y-3">
            <label className="block text-sm">Delivery fee ({money})<input className={inputClass(payment.invalid("deliveryFeeKes"))} value={form.deliveryFeeKes} onChange={(event) => change("deliveryFeeKes", event.target.value)} /></label>
            <label className="block text-sm">Free delivery from ({money})<input className={inputClass(payment.invalid("freeDeliveryThresholdKes"))} value={form.freeDeliveryThresholdKes} onChange={(event) => change("freeDeliveryThresholdKes", event.target.value)} /></label>
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.deliveryEnabled} onChange={(event) => change("deliveryEnabled", event.target.checked)} /> Offer delivery</label>
            {money === "KES" ? <label className="block text-sm">Till or paybill number<input className={inputClass(payment.invalid("mpesaShortcode"), "bg-white text-ink")} value={form.mpesaShortcode} onChange={(event) => change("mpesaShortcode", event.target.value)} /></label> : null}
            <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.pickupEnabled} onChange={(event) => change("pickupEnabled", event.target.checked)} /> Offer pick up</label>
            {credentials ? (
              <>
                <label className="block text-sm">Pickup Mtaani account<input className={inputClass(payment.invalid("mtaaniAccount"))} value={form.mtaaniAccount} onChange={(event) => change("mtaaniAccount", event.target.value)} placeholder="Leave blank until this shop has an account" /></label>
                <label className="block text-sm">Passkey<input className={inputClass(payment.invalid("mpesaPasskey"))} value={form.mpesaPasskey} onChange={(event) => change("mpesaPasskey", event.target.value)} /></label>
                <label className="block text-sm">Consumer key<input className={inputClass(payment.invalid("mpesaConsumerKey"))} value={form.mpesaConsumerKey} onChange={(event) => change("mpesaConsumerKey", event.target.value)} /></label>
                <label className="block text-sm">Consumer secret<input className={inputClass(payment.invalid("mpesaConsumerSecret"))} value={form.mpesaConsumerSecret} onChange={(event) => change("mpesaConsumerSecret", event.target.value)} /></label>
                <h3 className="pt-2 text-sm font-medium">Card for this shop</h3>
                <label className="block text-sm">Publishable key<input className={inputClass(payment.invalid("stripePublishableKey"))} value={form.stripePublishableKey} onChange={(event) => change("stripePublishableKey", event.target.value)} /></label>
                <label className="block text-sm">Secret key<input className={inputClass(payment.invalid("stripeSecretKey"))} value={form.stripeSecretKey} onChange={(event) => change("stripeSecretKey", event.target.value)} /></label>
              </>
            ) : null}
            <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Save changes</button>
            <SaveNote note={payment.note} />
          </div>
        </Accordion>
      </form>
      <DeliveryCollectionPanel
        storeId={data.storeId}
        country={data.settings.country}
        currency={data.settings.currency}
        deliveryEnabled={data.settings.deliveryEnabled}
        pickupEnabled={data.settings.pickupEnabled}
        pickupAddress={data.settings.pickupAddress}
        freeDeliveryThresholdCents={data.settings.freeDeliveryThresholdCents}
        vatInclusiveLabel={Boolean(data.settings.vatInclusiveLabel)}
        mtaaniEnabled={Boolean(data.settings.mtaaniEnabled)}
        rawProviders={data.settings.deliveryProviders ?? data.fulfillmentOptions.deliveryProviders}
        rawMtaaniPoints={data.settings.mtaaniPoints ?? data.fulfillmentOptions.mtaaniPoints ?? []}
        packagingPresets={data.settings.packagingPresets}
        defaultPackagingWeightKg={data.settings.defaultPackagingWeightKg}
        handlingFeeCents={data.settings.handlingFeeCents}
        vatRatePct={data.settings.vatRatePct}
      />
      <DeliveryEstimateForm data={data} />
    </div>
  );
}

function DeliveryEstimateForm({ data }: { data: StorefrontPayload }) {
  const router = useRouter();
  const initial = data.settings.deliveryEstimateConfig ?? null;
  const [form, setForm] = useState({
    dispatchTown: initial?.dispatchTown ?? "",
    dispatchCounty: initial?.dispatchCounty ?? "",
    timezone: initial?.timezone ?? data.settings.timezone ?? "",
    localMinDays: initial ? String(initial.localDays.min) : "1",
    localMaxDays: initial ? String(initial.localDays.max) : "2",
    majorMinDays: initial ? String(initial.majorDays.min) : "2",
    majorMaxDays: initial ? String(initial.majorDays.max) : "4",
    remoteMinDays: initial ? String(initial.remoteDays.min) : "4",
    remoteMaxDays: initial ? String(initial.remoteDays.max) : "7",
    cutoffTime: initial?.cutoffTime ?? "14:00",
    dispatchDays: (initial?.dispatchDays ?? ["mon", "tue", "wed", "thu", "fri"]) as WeekdayKey[],
    holidaysText: (initial?.holidays ?? []).join("\n"),
    majorTownsText: (initial?.majorTowns ?? []).join("\n"),
  });
  const save = useSaveNote();

  function setField<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    save.edit(key);
  }

  function toggleDispatchDay(day: WeekdayKey) {
    setForm((current) => ({
      ...current,
      dispatchDays: current.dispatchDays.includes(day)
        ? current.dispatchDays.filter((item) => item !== day)
        : [...current.dispatchDays, day],
    }));
    save.edit("dispatchDays");
  }

  function parseLines(text: string) {
    return text
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }

  return (
    <form
      className="space-y-3"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await saveSettingsAction({
          section: "deliveryEstimate",
          storeId: data.storeId,
          dispatchTown: form.dispatchTown.trim(),
          dispatchCounty: form.dispatchCounty.trim(),
          timezone: form.timezone.trim(),
          localMinDays: Number(form.localMinDays),
          localMaxDays: Number(form.localMaxDays),
          majorMinDays: Number(form.majorMinDays),
          majorMaxDays: Number(form.majorMaxDays),
          remoteMinDays: Number(form.remoteMinDays),
          remoteMaxDays: Number(form.remoteMaxDays),
          cutoffTime: form.cutoffTime.trim(),
          dispatchDays: form.dispatchDays,
          holidays: parseLines(form.holidaysText),
          majorTowns: parseLines(form.majorTownsText),
        });
        save.report(result);
        if ("ok" in result) router.refresh();
      }}
    >
      <Accordion title="Delivery estimates">
        <div className="space-y-3">
          <p className="text-xs text-muted">
            Leave dispatch town blank to keep delivery estimates unconfigured. Delivery days skip Sundays and listed holidays.
          </p>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              Dispatch town
              <input
                className={inputClass(save.invalid("dispatchTown"))}
                value={form.dispatchTown}
                onChange={(event) => setField("dispatchTown", event.target.value)}
                placeholder="Shop town or city"
              />
            </label>
            <label className="block text-sm">
              Dispatch county / region
              <input
                className={inputClass(save.invalid("dispatchCounty"))}
                value={form.dispatchCounty}
                onChange={(event) => setField("dispatchCounty", event.target.value)}
                placeholder="County or region"
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              Timezone (IANA)
              <input
                className={inputClass(save.invalid("timezone"))}
                value={form.timezone}
                onChange={(event) => setField("timezone", event.target.value)}
                placeholder="e.g. Europe/London"
              />
            </label>
            <label className="block text-sm">
              Cut-off time
              <input
                type="time"
                className={inputClass(save.invalid("cutoffTime"))}
                value={form.cutoffTime}
                onChange={(event) => setField("cutoffTime", event.target.value)}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              Local min days
              <input
                type="number"
                min={0}
                max={365}
                className={inputClass(save.invalid("localMinDays"))}
                value={form.localMinDays}
                onChange={(event) => setField("localMinDays", event.target.value)}
              />
            </label>
            <label className="block text-sm">
              Local max days
              <input
                type="number"
                min={0}
                max={365}
                className={inputClass(save.invalid("localMaxDays"))}
                value={form.localMaxDays}
                onChange={(event) => setField("localMaxDays", event.target.value)}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              Major town min days
              <input
                type="number"
                min={0}
                max={365}
                className={inputClass(save.invalid("majorMinDays"))}
                value={form.majorMinDays}
                onChange={(event) => setField("majorMinDays", event.target.value)}
              />
            </label>
            <label className="block text-sm">
              Major town max days
              <input
                type="number"
                min={0}
                max={365}
                className={inputClass(save.invalid("majorMaxDays"))}
                value={form.majorMaxDays}
                onChange={(event) => setField("majorMaxDays", event.target.value)}
              />
            </label>
          </div>
          <div className="grid grid-cols-2 gap-3">
            <label className="block text-sm">
              Remote min days
              <input
                type="number"
                min={0}
                max={365}
                className={inputClass(save.invalid("remoteMinDays"))}
                value={form.remoteMinDays}
                onChange={(event) => setField("remoteMinDays", event.target.value)}
              />
            </label>
            <label className="block text-sm">
              Remote max days
              <input
                type="number"
                min={0}
                max={365}
                className={inputClass(save.invalid("remoteMaxDays"))}
                value={form.remoteMaxDays}
                onChange={(event) => setField("remoteMaxDays", event.target.value)}
              />
            </label>
          </div>
          <fieldset className="space-y-1.5 text-sm">
            <legend className="font-medium">Dispatch days</legend>
            <div className="flex flex-wrap gap-2">
              {WEEKDAYS.map((day) => {
                const checked = form.dispatchDays.includes(day.id);
                return (
                  <label key={day.id} className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${checked ? "border-ink bg-ink text-studio-active" : "border-line"}`}>
                    <input
                      type="checkbox"
                      className="sr-only"
                      checked={checked}
                      onChange={() => toggleDispatchDay(day.id)}
                    />
                    {day.label}
                  </label>
                );
              })}
            </div>
          </fieldset>
          <label className="block text-sm">
            Major towns
            <span className="mt-0.5 block text-xs text-muted">One town per line or comma-separated.</span>
            <textarea
              className={inputClass(save.invalid("majorTowns"))}
              rows={3}
              value={form.majorTownsText}
              onChange={(event) => setField("majorTownsText", event.target.value)}
              placeholder="List major towns for this market"
            />
          </label>
          <label className="block text-sm">
            Holidays
            <span className="mt-0.5 block text-xs text-muted">YYYY-MM-DD dates, one per line or comma-separated.</span>
            <textarea
              className={inputClass(save.invalid("holidays"))}
              rows={3}
              value={form.holidaysText}
              onChange={(event) => setField("holidaysText", event.target.value)}
              placeholder="2026-12-25"
            />
          </label>
          <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Save delivery estimates</button>
          <SaveNote note={save.note} />
        </div>
      </Accordion>
    </form>
  );
}

function HeroForms({ data }: { data: StorefrontPayload }) {
  const groups = [
    { key: "home", label: "Home", department: null as string | null, heroes: data.heroes.filter((hero) => !hero.department) },
    ...data.departments.map((department) => ({
      key: department.id,
      label: department.name,
      department: department.slug,
      heroes: data.heroes.filter((hero) => hero.department === department.slug),
    })),
  ];
  return (
    <div className="space-y-6">
      {groups.map((group) => (
        <section key={group.key} className="space-y-4">
          <h2 className="text-lg font-medium">{group.label}</h2>
          {group.heroes.map((hero) => (
            <HeroForm key={hero.id} hero={hero} storeId={data.storeId} />
          ))}
          <HeroCreate storeId={data.storeId} department={group.department} />
        </section>
      ))}
    </div>
  );
}

function HeroForm({ hero, storeId }: { hero: Hero; storeId: string }) {
  const router = useRouter();
  const [form, setForm] = useState(hero);
  const save = useSaveNote();
  function change<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    save.edit(key);
  }
  return (
    <form
      className="space-y-3 min-w-0 overflow-hidden rounded-2xl bg-white p-4 sm:p-5"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await saveHeroAction({
          storeId,
          id: form.id,
          eyebrow: form.eyebrow,
          headline: form.headline,
          image: form.image,
          buttonLabel: form.buttonLabel,
        });
        save.report(result);
        if ("ok" in result) router.refresh();
      }}
    >
      <div className="flex items-center justify-between">
        <h3 className="font-medium">{hero.eyebrow || "Hero"}</h3>
        <button
          type="button"
          className="text-sm underline"
          onClick={async () => {
            await deleteHeroAction(storeId, hero.id);
            router.refresh();
          }}
        >
          Delete
        </button>
      </div>
      <label className="block text-sm">Eyebrow<input className={inputClass(save.invalid("eyebrow"))} value={form.eyebrow} onChange={(event) => change("eyebrow", event.target.value)} /></label>
      <label className="block text-sm">Headline<textarea className={inputClass(save.invalid("headline"))} rows={2} value={form.headline} onChange={(event) => change("headline", event.target.value)} /></label>
      <label className="block text-sm">Button<input className={inputClass(save.invalid("buttonLabel"))} value={form.buttonLabel} onChange={(event) => change("buttonLabel", event.target.value)} /></label>
      <div className={save.invalid("image") ? "rounded-lg border border-sale p-2" : ""}>
        <ImageField label="Background image" value={form.image} onChange={(image) => change("image", image)} />
      </div>
      <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Save hero</button>
      <SaveNote note={save.note} />
    </form>
  );
}

function HeroCreate({ storeId, department }: { storeId: string; department: string | null }) {
  const router = useRouter();
  const [form, setForm] = useState({ eyebrow: "", headline: "", image: "", buttonLabel: "Shop" });
  const save = useSaveNote();
  function change<K extends keyof typeof form>(key: K, value: (typeof form)[K]) {
    setForm((current) => ({ ...current, [key]: value }));
    save.edit(key);
  }
  return (
    <form
      className="space-y-3 rounded-2xl border border-dashed border-line bg-white p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        const result = await addHeroAction({ storeId, department, ...form });
        save.report(result);
        if ("ok" in result) {
          setForm({ eyebrow: "", headline: "", image: "", buttonLabel: "Shop" });
          router.refresh();
        }
      }}
    >
      <h3 className="font-medium">Add hero</h3>
      <label className="block text-sm">Eyebrow<input className={inputClass(save.invalid("eyebrow"))} value={form.eyebrow} onChange={(event) => change("eyebrow", event.target.value)} /></label>
      <label className="block text-sm">Headline<textarea className={inputClass(save.invalid("headline"))} rows={2} value={form.headline} onChange={(event) => change("headline", event.target.value)} /></label>
      <label className="block text-sm">Button<input className={inputClass(save.invalid("buttonLabel"))} value={form.buttonLabel} onChange={(event) => change("buttonLabel", event.target.value)} /></label>
      <div className={save.invalid("image") ? "rounded-lg border border-sale p-2" : ""}>
        <ImageField label="Background image" value={form.image} onChange={(image) => change("image", image)} />
      </div>
      <button className="rounded-full bg-ink px-5 py-2 text-sm text-canvas" type="submit">Add hero</button>
      <SaveNote note={save.note} />
    </form>
  );
}

export function Highlights({ data }: { data: StorefrontPayload }) {
  const router = useRouter();
  const [image, setImage] = useState("");
  const [categoryName, setCategoryName] = useState("");
  const save = useSaveNote();
  const items = [...data.highlights].sort((a, b) => a.sort - b.sort);
  return (
    <div className="space-y-4 min-w-0">
      <h2 className="text-lg font-medium">Category strip</h2>
      {items.map((item, index) => (
        <div key={item.id} className="flex items-center gap-3 border-t border-line py-3">
          <MediaImage src={item.image} alt="" className="h-20 w-16 object-cover" />
          <div className="flex min-w-0 flex-1 flex-col gap-2">
            {item.categoryName ? <p className="truncate text-sm">{item.categoryName}</p> : null}
            <button
              type="button"
              className="text-sm underline"
              disabled={index === 0}
              onClick={async () => {
                const ids = items.map((entry) => entry.id);
                const swapped = [...ids];
                [swapped[index - 1], swapped[index]] = [swapped[index], swapped[index - 1]];
                await moveHighlightAction(data.storeId, swapped);
                router.refresh();
              }}
            >
              Up
            </button>
            <button
              type="button"
              className="text-sm underline"
              onClick={async () => {
                await deleteHighlightAction(data.storeId, item.id);
                router.refresh();
              }}
            >
              Delete
            </button>
          </div>
        </div>
      ))}
      <div className={save.invalid("image") ? "rounded-lg border border-sale p-2" : ""}>
        <ImageField label="New category image" value={image} onChange={(value) => { setImage(value); save.edit("image"); }} />
      </div>
      <label className="block text-sm">
        Category
        <select className={inputClass(save.invalid("categoryName"))} value={categoryName} onChange={(event) => { setCategoryName(event.target.value); save.edit("categoryName"); }}>
          <option value="">Choose a category</option>
          {data.categories.map((category) => (
            <option key={category.id} value={category.name}>{category.name}</option>
          ))}
        </select>
      </label>
      <button
        type="button"
        className="rounded-full bg-ink px-5 py-2 text-sm text-canvas"
        onClick={async () => {
          const result = await addHighlightAction(data.storeId, image, categoryName);
          save.report("error" in result ? result : { ok: true });
          if ("ok" in result) {
            setImage("");
            setCategoryName("");
            router.refresh();
          }
        }}
      >
        Add to category strip
      </button>
      <SaveNote note={save.note} />
    </div>
  );
}

function DragHandle({ label, onShift }: { label: string; onShift: (direction: -1 | 1) => void }) {
  const startY = useRef(0);
  return (
    <button
      type="button"
      aria-label={`Reorder ${label}`}
      className="cursor-grab touch-none px-1 text-lg leading-none text-muted"
      onPointerDown={(event) => {
        startY.current = event.clientY;
        event.currentTarget.setPointerCapture(event.pointerId);
      }}
      onPointerMove={(event) => {
        if (!event.currentTarget.hasPointerCapture(event.pointerId)) return;
        const delta = event.clientY - startY.current;
        if (Math.abs(delta) < 28) return;
        onShift(delta > 0 ? 1 : -1);
        startY.current = event.clientY;
      }}
    >
      ⋮⋮
    </button>
  );
}

function moveIds(ids: string[], index: number, direction: -1 | 1) {
  const next = index + direction;
  if (next < 0 || next >= ids.length) return null;
  const swapped = [...ids];
  [swapped[index], swapped[next]] = [swapped[next], swapped[index]];
  return swapped;
}

export function Categories({ data }: { data: StorefrontPayload }) {
  const router = useRouter();
  const save = useSaveNote();
  const owned = data.departments.filter((entry) => !entry.shared);
  const shared = data.departments.filter((entry) => entry.shared);
  const presets = departmentPresets(data.settings.industry).filter((preset) => !owned.some((entry) => entry.name.toLowerCase() === preset.toLowerCase()));

  return (
    <div className="min-w-0">
      <DepartmentCatalogue
        data={data}
        presets={presets}
        onDone={(note) => {
          save.report(note === "Saved" || note === "Order saved" || !note ? { ok: true } : { error: note, field: "name" });
          router.refresh();
        }}
      />
      {shared.length > 0 ? (
        <div className="mx-auto mt-10 max-w-2xl">
          <h3 className="text-sm font-medium">Departments from other shops</h3>
          <ul className="mt-2 space-y-1 text-sm text-muted">
            {shared.map((entry) => (
              <li key={entry.id}>{entry.name}</li>
            ))}
          </ul>
        </div>
      ) : null}
      <SaveNote note={save.note} />
    </div>
  );
}

function alertsFor(alerts: StockAlert[], colorName: string, sizeLabel: string, productId?: string) {
  return alerts.filter((alert) => alert.productId === productId && alert.colorName === colorName && alert.sizeLabel === sizeLabel);
}

function blankProduct(data: StorefrontPayload): ProductDraft {
  const department = data.departments[0]?.slug ?? "";
  const category = data.categories.find((item) => item.department === department)?.name ?? "";
  return {
    name: "",
    subtitle: "",
    description: "",
    deliveryReturns: DEMO_DELIVERY_RETURNS,
    priceKes: "",
    compareAtKes: "",
    membersOnly: false,
    badge: "",
    gender: "unisex",
    kids: false,
    active: true,
    departments: [{ department, category }],
    colors: [{ name: "Black", hex: "#111111" }],
    sizes: [{ label: "M" }],
    stock: [{ colorName: "Black", sizeLabel: "M", quantity: 1 }],
    images: [{ image: "", alt: "", colorName: "Black" }],
    tags: [],
    sourceShop: null,
    details: {},
    socialCaptions: {},
    weightKg: "",
    lengthCm: "",
    widthCm: "",
    heightCm: "",
    shippingCategory: "",
  };
}

type ProductDraft = {
  id?: string;
  name: string;
  subtitle: string;
  description: string;
  deliveryReturns: string;
  priceKes: string;
  compareAtKes: string;
  membersOnly: boolean;
  badge: string;
  gender: Gender;
  kids: boolean;
  active: boolean;
  departments: { department: Department; category: string }[];
  colors: { name: string; hex: string }[];
  sizes: { label: string }[];
  stock: {
    colorName: string;
    sizeLabel: string;
    quantity: number;
    hidden?: boolean;
    weightKg?: number | null;
    lengthCm?: number | null;
    widthCm?: number | null;
    heightCm?: number | null;
    shippingCategory?: string | null;
  }[];
  images: { image: string; alt: string; colorName: string }[];
  tags: string[];
  sourceShop: SourceShop | null;
  details: Record<string, string>;
  socialCaptions: SocialCaptions;
  weightKg: string;
  lengthCm: string;
  widthCm: string;
  heightCm: string;
  shippingCategory: string;
};

function fromProduct(product: Product): ProductDraft {
  return {
    id: product.id,
    name: product.name,
    subtitle: product.subtitle,
    description: product.description,
    deliveryReturns: product.deliveryReturns,
    priceKes: String(product.priceCents / 100),
    compareAtKes: product.compareAtPriceCents ? String(product.compareAtPriceCents / 100) : "",
    membersOnly: product.membersOnly,
    badge: product.badge ?? "",
    gender: product.gender,
    kids: product.kids,
    active: product.active,
    departments: product.departments,
    colors: product.colors.map((color) => ({ name: color.name, hex: color.hex })),
    sizes: product.sizes.map((size) => ({ label: size.label })),
    stock: product.stock,
    images: product.images.map((image) => ({
      image: image.image,
      alt: image.alt,
      colorName: product.colors.find((color) => color.id === image.colorId)?.name ?? "",
    })),
    tags: product.tags,
    details: product.details ?? {},
    socialCaptions: product.socialCaptions ?? {},
    sourceShop: product.sourceShop,
    weightKg: product.weightKg != null ? String(product.weightKg) : "",
    lengthCm: product.lengthCm != null ? String(product.lengthCm) : "",
    widthCm: product.widthCm != null ? String(product.widthCm) : "",
    heightCm: product.heightCm != null ? String(product.heightCm) : "",
    shippingCategory: product.shippingCategory ?? "",
  };
}

function StockEditor({ data, product }: { data: StorefrontPayload; product: Product }) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Record<string, string>>({});
  const [error, setError] = useState<string | null>(null);
  const lock = useRef(false);
  const groups = new Map<string, Product["stock"]>();
  for (const row of product.stock.filter((item) => !item.hidden)) {
    const name = row.colorName || "Default";
    groups.set(name, [...(groups.get(name) ?? []), row]);
  }
  async function commit(row: Product["stock"][number], quantity: number) {
    if (lock.current || !Number.isFinite(quantity)) return;
    lock.current = true;
    setError(null);
    const result = await setVariantQuantityAction(data.storeId, product.id, row.colorName, row.sizeLabel, quantity);
    lock.current = false;
    if ("error" in result && result.error) {
      setError(result.error);
      return;
    }
    router.refresh();
  }
  return (
    <div className="mt-2">
      <button type="button" className="underline" onClick={() => setOpen((value) => !value)}>{open ? "Hide stock" : "Stock"}</button>
      {open ? (
        <div className="mt-2 space-y-3">
          {[...groups.entries()].map(([colour, rows]) => (
            <div key={colour}>
              <p className="font-medium">{colour}</p>
              <div className="mt-1 flex flex-wrap gap-3">
                {rows.map((row) => {
                  const key = `${row.colorName}|${row.sizeLabel}`;
                  const shown = draft[key] ?? String(row.quantity);
                  return (
                    <div key={key} className="flex items-center gap-1">
                      <span>{row.sizeLabel || "One size"}</span>
                      <button type="button" className="rounded-full border border-line px-2" onClick={() => void commit(row, Math.max(0, row.quantity - 1))}>−</button>
                      <input
                        className="w-16 rounded-lg border border-line px-2 py-1"
                        inputMode="numeric"
                        value={shown}
                        onChange={(event) => setDraft((current) => ({ ...current, [key]: event.target.value }))}
                        onBlur={() => {
                          const quantity = Number(shown);
                          if (Number.isFinite(quantity) && quantity !== row.quantity) void commit(row, quantity);
                        }}
                      />
                      <button type="button" className="rounded-full border border-line px-2" onClick={() => void commit(row, row.quantity + 1)}>+</button>
                    </div>
                  );
                })}
              </div>
            </div>
          ))}
          {error ? <p className="text-sale">{error}</p> : null}
        </div>
      ) : null}
    </div>
  );
}

export function Products({ data, alerts, onStudio }: { data: StorefrontPayload; alerts: StockAlert[]; onStudio: () => void }) {
  const router = useRouter();
  const [catalog, setCatalog] = useState(data.products);
  const [editing, setEditing] = useState<ProductDraft | null>(null);
  const [editingService, setEditingService] = useState<Product | null>(null);
  const [addingService, setAddingService] = useState(false);
  const [visibility, setVisibility] = useState<Record<string, boolean>>({});
  const [visibilityError, setVisibilityError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  useEffect(() => {
    setCatalog(data.products);
  }, [data.products]);
  const needle = query.trim().toLowerCase();
  const products = needle ? catalog.filter((product) => product.name.toLowerCase().includes(needle)) : catalog;
  function rememberProduct(product: Product) {
    setCatalog((current) => {
      const index = current.findIndex((entry) => entry.id === product.id);
      if (index < 0) return [product, ...current];
      const next = [...current];
      next[index] = product;
      return next;
    });
  }
  if (addingService) {
    return (
      <ServiceForm
        data={data}
        onDone={(product) => {
          if (product) rememberProduct(product);
          setAddingService(false);
        }}
      />
    );
  }
  if (editingService) {
    return (
      <ServiceForm
        data={data}
        initial={editingService}
        onDone={(product) => {
          if (product) rememberProduct(product);
          else if (product === null && editingService?.id) setCatalog((current) => current.filter((entry) => entry.id !== editingService.id));
          setEditingService(null);
        }}
      />
    );
  }
  if (editing) {
    return (
      <ProductForm
        data={data}
        initial={editing}
        alerts={alerts}
        onDone={(product) => {
          if (product) rememberProduct(product);
          else if (product === null && editing?.id) setCatalog((current) => current.filter((entry) => entry.id !== editing.id));
          setEditing(null);
        }}
        onStudio={onStudio}
      />
    );
  }
  return (
    <div className="min-w-0 overflow-hidden rounded-2xl bg-white p-4 sm:p-5">
      <div className="flex items-center justify-between">
        <h1 className="text-lg font-medium">Products</h1>
        {data.settings.slug === CUSTOMS_SLUG ? null : (
          <div className="flex gap-2">
            <button type="button" className="rounded-full border border-line px-4 py-2 text-xs" onClick={() => setAddingService(true)}>Add a service</button>
            <button type="button" className="rounded-full bg-ink px-4 py-2 text-xs text-canvas" onClick={() => setEditing(blankProduct(data))}>
              Add product
            </button>
          </div>
        )}
      </div>
      <label className="mt-4 block text-sm">
        Search products
        <input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Product name" />
      </label>
      <ul className="mt-4 divide-y divide-line">
        {products.map((product) => {
          const visible = visibility[product.id] ?? product.active;
          return (
            <li key={product.id} className="py-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-3">
              <div className="min-w-0">
                <p className="break-words font-medium">
                  {product.name}{" "}
                  {product.listingKind === "service" ? <span className="ml-1 rounded-full bg-canvas px-2 py-0.5 text-xs font-normal text-muted">Service</span> : null}
                  {alerts.filter((alert) => alert.productId === product.id).map((alert) => (
                    <SeenDot key={alert.id} id={alert.id} />
                  ))}
                </p>
                <label className="mt-1 flex items-center gap-2">
                  <input
                    type="checkbox"
                    checked={visible}
                    onChange={async (event) => {
                      const active = event.target.checked;
                      setVisibility((current) => ({ ...current, [product.id]: active }));
                      setVisibilityError(null);
                      const result = await setProductActiveAction(data.storeId, product.id, active);
                      if ("error" in result && result.error) {
                        setVisibility((current) => ({ ...current, [product.id]: !active }));
                        setVisibilityError(result.error);
                        return;
                      }
                      setCatalog((current) => current.map((entry) => entry.id === product.id ? { ...entry, active } : entry));
                      router.refresh();
                    }}
                  />
                  Visible on the storefront
                </label>
                {shouldHideServicePrice(product) ? (
                  data.settings.plan !== "link" && product.membersOnly ? <p className="text-muted">Members only</p> : null
                ) : (
                  <p className="text-muted">{data.settings.plan !== "link" && product.membersOnly ? "Members only · " : ""}{product.listingKind === "service" ? "Estimate: " : ""}{formatMoney(product.priceCents, data.settings.currency)}</p>
                )}
                {data.settings.slug === CUSTOMS_SLUG ? (
                  <p className="text-muted">Shop: {product.sourceShop.name}{product.sourceShop.location ? ` · ${product.sourceShop.location}` : ""}</p>
                ) : null}
              </div>
              <div className="flex shrink-0 gap-3">
                <button
                  type="button"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full hover:bg-canvas"
                  aria-label={`Edit ${product.listingKind === "service" ? "service " : ""}${product.name}`}
                  title={`Edit ${product.listingKind === "service" ? "service " : ""}${product.name}`}
                  onClick={() => {
                    if (product.listingKind === "service") setEditingService(product);
                    else setEditing(fromProduct(product));
                  }}
                >
                  <Pencil aria-hidden="true" className="h-4 w-4" />
                </button>
                <button
                  type="button"
                  className="inline-flex h-9 w-9 items-center justify-center rounded-full text-sale hover:bg-canvas"
                  aria-label={`Delete ${product.name}`}
                  title={`Delete ${product.name}`}
                  onClick={async () => {
                    if (!window.confirm(`Delete ${product.name}?`)) return;
                    await deleteProductAction(data.storeId, product.id);
                    setCatalog((current) => current.filter((entry) => entry.id !== product.id));
                    router.refresh();
                  }}
                >
                  <Trash2 aria-hidden="true" className="h-4 w-4" />
                </button>
              </div>
              </div>
              {product.listingKind === "service" ? null : <StockEditor data={data} product={product} />}
            </li>
          );
        })}
      </ul>
      {products.length === 0 ? <p className="mt-3 text-sm text-muted">No products match that search.</p> : null}
      {visibilityError ? <p className="mt-3 text-sm text-sale">{visibilityError}</p> : null}
    </div>
  );
}

type ImageGroup = { colorName: string; alt: string; links: string[] };

function toImageGroups(images: ProductDraft["images"]): ImageGroup[] {
  const groups: ImageGroup[] = [];
  for (const image of images) {
    const existing = groups.find((group) => group.colorName === image.colorName && group.alt === image.alt);
    if (existing) existing.links.push(image.image);
    else groups.push({ colorName: image.colorName, alt: image.alt, links: [image.image] });
  }
  return groups.length > 0 ? groups : [{ colorName: "", alt: "", links: [""] }];
}

function photosForColor(groups: ImageGroup[], colorName: string) {
  const key = colorName.trim().toLowerCase();
  return groups.reduce((count, group) => count + (group.colorName.trim().toLowerCase() === key ? group.links.length : 0), 0);
}

function imagesFromGroups(groups: ImageGroup[]) {
  const rows = groups.flatMap((group) =>
    group.links
      .map((image) => image.trim())
      .filter(Boolean)
      .map((image) => ({ image, alt: group.alt, colorName: group.colorName || null })),
  );
  return rows.length > 0 ? rows : [{ image: "", alt: "", colorName: null }];
}

function ProductForm({ data, initial, alerts, onDone, onStudio }: { data: StorefrontPayload; initial: ProductDraft; alerts: StockAlert[]; onDone: (product?: Product | null) => void; onStudio: () => void }) {
  const router = useRouter();
  const [form, setForm] = useState(initial);
  const [imageGroups, setImageGroups] = useState(() =>
    toImageGroups(initial.images).map((group) => ({ ...group, alt: group.alt.trim() || initial.name })),
  );
  const [message, setMessage] = useState<string | null>(null);
  const [messageKind, setMessageKind] = useState<"error" | "success">("error");
  const [channels, setChannels] = useState<{ provider: string; connected: boolean; connectable: boolean }[]>([]);
  const [publishedChannels, setPublishedChannels] = useState<string[]>([]);
  const [publishResults, setPublishResults] = useState<ChannelPublishResult[]>([]);
  const [pendingRepost, setPendingRepost] = useState<{ channel: PublishTarget; alreadyPublished: string[] } | null>(null);
  const [publishing, setPublishing] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);
  const [deleting, setDeleting] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/studio/${encodeURIComponent(data.settings.slug)}/channels`)
      .then((r) => (r.ok ? r.json().catch(() => null) : null))
      .then((j: { channels?: { provider: string; connected: boolean; connectable: boolean }[] } | null) => {
        if (!cancelled && j && Array.isArray(j.channels)) setChannels(j.channels);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [data.settings.slug]);

  useEffect(() => {
    if (!form.id) return;
    let cancelled = false;
    void fetch(`/api/studio/${encodeURIComponent(data.settings.slug)}/products?id=${encodeURIComponent(form.id)}`)
      .then((r) => (r.ok ? r.json().catch(() => null) : null))
      .then((j: { publishedChannels?: string[] } | null) => {
        if (!cancelled && j?.publishedChannels) setPublishedChannels(j.publishedChannels);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [data.settings.slug, form.id]);

  const channelConnected = (provider: string) => channels.find((c) => c.provider === provider)?.connected ?? false;
  const shopUrlPreview = form.id && typeof window !== "undefined" ? `${window.location.origin}/${data.settings.slug}/p/${form.id}` : undefined;

  function patchList<T>(key: "departments" | "colors" | "sizes" | "images", index: number, patch: Partial<T>) {
    setForm((current) => {
      const list = [...current[key]] as T[];
      list[index] = { ...list[index], ...patch };
      return { ...current, [key]: list };
    });
  }

  function validateCaptions(forPublishChannel?: PublishTarget | string[]) {
    const targets =
      Array.isArray(forPublishChannel)
        ? SOCIAL_PLATFORM_IDS.filter((id) => forPublishChannel.includes(id))
        : forPublishChannel === "instagram" || forPublishChannel === "facebook"
        ? [forPublishChannel]
        : SOCIAL_PLATFORM_IDS.filter((id) => channelConnected(id));
    for (const platform of targets) {
      const text = form.socialCaptions[platform]?.text ?? "";
      if (!text.trim()) continue;
      const check = validateSocialCaption(platform, text, {
        shopUrl: shopUrlPreview,
        forPublish: Boolean(forPublishChannel),
      });
      if (!check.valid) {
        return `${SOCIAL_PLATFORMS[platform].label} caption: ${check.errors[0]}`;
      }
    }
    return null;
  }

  function productPayload() {
    const images = imagesFromGroups(imageGroups);
    const stock = stockCombinations(form.colors, form.sizes, form.stock);
    return {
      id: form.id,
      name: form.name,
      subtitle: form.subtitle,
      description: form.description,
      deliveryReturns: form.deliveryReturns,
      priceKes: Number(form.priceKes),
      compareAtKes: form.compareAtKes.trim() ? Number(form.compareAtKes) : null,
      badge: form.badge.trim() ? form.badge.trim() : null,
      gender: form.gender,
      kids: form.kids,
      active: form.active,
      departments: form.departments,
      colors: form.colors,
      sizes: form.sizes,
      stock,
      images,
      tags: form.tags,
      details: form.details,
      socialCaptions: form.socialCaptions,
      weightKg: form.weightKg.trim() ? Number(form.weightKg) : null,
      lengthCm: form.lengthCm.trim() ? Number(form.lengthCm) : null,
      widthCm: form.widthCm.trim() ? Number(form.widthCm) : null,
      heightCm: form.heightCm.trim() ? Number(form.heightCm) : null,
      shippingCategory: form.shippingCategory.trim() ? form.shippingCategory.trim() : null,
      membersOnly: data.settings.plan === "link" ? false : form.membersOnly,
      listingKind: "product" as const,
    };
  }

  async function save() {
    if (saving || publishing) return;
    const captionError = validateCaptions();
    if (captionError) {
      setMessageKind("error");
      setMessage(captionError);
      return;
    }
    setSaving(true);
    setMessage(null);
    try {
      const result = await saveProductAction(data.storeId, productPayload());
      if ("error" in result) {
        setMessageKind("error");
        setMessage(result.error || "The product could not be saved");
        return;
      }
      setForm((current) => ({ ...current, id: result.id }));
      setMessageKind("success");
      setMessage(form.id ? "Changes saved to the shop database." : "Product saved to the shop database.");
      router.refresh();
    } finally {
      setSaving(false);
    }
  }

  async function publish(
    channel: PublishTarget,
    options?: { retryChannels?: string[]; confirmRepost?: boolean },
  ) {
    if (publishing || saving) return;
    const captionError = validateCaptions(options?.retryChannels ?? channel);
    if (captionError) {
      setMessageKind("error");
      setMessage(captionError);
      return;
    }
    const targetSocials = options?.retryChannels
      ? options.retryChannels.filter((id) => id === "instagram" || id === "facebook")
      : channel === "all"
      ? ["instagram", "facebook"]
      : channel === "website"
      ? []
      : [channel];
    if (!options?.confirmRepost && !options?.retryChannels) {
      const already = targetSocials.filter((id) => channelConnected(id) && publishedChannels.includes(id));
      if (already.length > 0) {
        setPendingRepost({ channel, alreadyPublished: already });
        return;
      }
    }
    setPendingRepost(null);
    const product = productPayload();
    const id = product.id || crypto.randomUUID();
    product.id = id;
    setPublishing(options?.retryChannels ? "retry" : channel);
    setMessage(null);
    try {
      const response = await fetch(`/api/studio/${encodeURIComponent(data.settings.slug)}/products`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": crypto.randomUUID() },
        body: JSON.stringify({
          action: "publish",
          channel,
          product,
          retryChannels: options?.retryChannels,
          confirmRepost: options?.confirmRepost === true,
        }),
      });
      const json = (await response.json().catch(() => ({}))) as {
        ok?: boolean;
        error?: string;
        id?: string;
        active?: boolean;
        results?: ChannelPublishResult[];
        publishedChannels?: string[];
        needsRepostConfirm?: boolean;
        alreadyPublishedChannels?: string[];
      };
      if (json.needsRepostConfirm && json.alreadyPublishedChannels?.length) {
        setPendingRepost({ channel, alreadyPublished: json.alreadyPublishedChannels });
        return;
      }
      if (!response.ok || (!json.ok && !json.results?.length)) {
        setMessageKind("error");
        setMessage(json.error || "The product could not be published");
        return;
      }
      const nextResults = json.results ?? [];
      setPublishResults((current) => {
        if (!options?.retryChannels) return nextResults;
        const replaced = new Map(nextResults.map((item) => [(item.provider || item.channel).toLowerCase(), item]));
        const kept = current.filter((item) => !replaced.has((item.provider || item.channel).toLowerCase()));
        return [...kept, ...nextResults];
      });
      if (json.publishedChannels) setPublishedChannels(json.publishedChannels);
      const hasFailed = nextResults.some((r) => !r.ok && !r.skipped);
      setMessageKind(hasFailed ? "error" : "success");
      setMessage(hasFailed ? "Some channels failed. Retry only the failed channels below." : "Published.");
      const savedId = json.id || id;
      setForm((current) => ({ ...current, id: savedId, active: typeof json.active === "boolean" ? json.active : current.active }));
      router.refresh();
    } finally {
      setPublishing(null);
    }
  }

  const primaryImageKey = imagesFromGroups(imageGroups).find((img) => img.image)?.image || "";

  return (
    <form
      className="space-y-3 min-w-0 overflow-hidden rounded-2xl bg-white p-4 sm:p-5"
      onSubmit={(event) => { event.preventDefault(); void save(); }}
    >
      <button type="button" className="text-sm underline" onClick={() => onDone()}>Back to products</button>
      <div className="flex items-center justify-between gap-3">
        <h2 className="text-lg font-medium">{form.id ? "Edit product" : "New product"}</h2>
        {form.id || data.settings.industry === "electronics-gadgets" ? null : <button type="button" className="rounded-full border border-line px-4 py-2 text-sm" onClick={onStudio}>Use AI Product Studio</button>}
      </div>
      {form.sourceShop ? (
        <label className="block text-sm">Shop
          <input readOnly className="mt-1 w-full rounded-lg border border-line bg-canvas px-3 py-2" value={`${form.sourceShop.name}${form.sourceShop.location ? ` · ${form.sourceShop.location}` : ""}`} />
        </label>
      ) : null}
      <label className="block text-sm">Name<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={form.name} onChange={(event) => {
        const name = event.target.value;
        const previous = form.name;
        setForm({ ...form, name });
        setImageGroups((current) => current.map((group) => (group.alt.trim() === "" || group.alt === previous ? { ...group, alt: name } : group)));
      }} /></label>
      <label className="block text-sm">Subtitle<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" placeholder="optional" value={form.subtitle} onChange={(event) => setForm({ ...form, subtitle: event.target.value })} /></label>
      <label className="block text-sm">{data.settings.currency === "GBP" ? "Price in pounds" : "Price in KES"}<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={form.priceKes} onChange={(event) => setForm({ ...form, priceKes: event.target.value })} /></label>
      <label className="block text-sm">{data.settings.currency === "GBP" ? "Compare-at price in pounds" : "Compare-at price in KES"}<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={form.compareAtKes} onChange={(event) => setForm({ ...form, compareAtKes: event.target.value })} /></label>
      {data.settings.plan === "link" ? null : (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={form.membersOnly} onChange={(event) => setForm({ ...form, membersOnly: event.target.checked })} />
            Members only
          </label>
          <p className="text-sm text-muted">Members pay the set price. Everyone else pays the compare-at price.</p>
        </>
      )}
      <label className="block text-sm">Badge<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" placeholder="optional" value={form.badge} onChange={(event) => setForm({ ...form, badge: event.target.value })} /></label>
      {data.settings.industry === "apparel" ? (
        <>
          <label className="block text-sm">Gender
            <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={form.gender} onChange={(event) => setForm({ ...form, gender: event.target.value as Gender })}>
              <option value="men">Men</option>
              <option value="women">Women</option>
              <option value="unisex">Unisex</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" checked={form.kids} onChange={(event) => setForm({ ...form, kids: event.target.checked })} /> Kids product</label>
        </>
      ) : null}
      <label className="block text-sm">Description<textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2" rows={4} value={form.description} onChange={(event) => setForm({ ...form, description: event.target.value })} /></label>
      <ProductDetailsFields
        industry={data.settings.industry}
        values={form.details}
        onChange={(key, value) => setForm({ ...form, details: { ...form.details, [key]: value } })}
      />
      <div className="space-y-2 rounded-xl border border-line bg-canvas/30 p-3">
        <div>
          <p className="text-sm font-medium">Shipping (optional)</p>
          <p className="text-xs text-muted">Blank means unknown. Variants inherit these values unless overridden below.</p>
        </div>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
          <label className="block text-xs">
            Weight (kg)
            <input
              type="number"
              min="0"
              step="any"
              className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm"
              value={form.weightKg}
              placeholder="e.g. 0.45"
              onChange={(event) => setForm({ ...form, weightKg: event.target.value })}
            />
          </label>
          <label className="block text-xs">
            Length (cm)
            <input
              type="number"
              min="0"
              step="any"
              className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm"
              value={form.lengthCm}
              onChange={(event) => setForm({ ...form, lengthCm: event.target.value })}
            />
          </label>
          <label className="block text-xs">
            Width (cm)
            <input
              type="number"
              min="0"
              step="any"
              className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm"
              value={form.widthCm}
              onChange={(event) => setForm({ ...form, widthCm: event.target.value })}
            />
          </label>
          <label className="block text-xs">
            Height (cm)
            <input
              type="number"
              min="0"
              step="any"
              className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm"
              value={form.heightCm}
              onChange={(event) => setForm({ ...form, heightCm: event.target.value })}
            />
          </label>
          <label className="col-span-2 block text-xs sm:col-span-1">
            Category
            <input
              type="text"
              className="mt-1 w-full rounded-lg border border-line bg-white px-2 py-1.5 text-sm"
              value={form.shippingCategory}
              placeholder="standard"
              onChange={(event) => setForm({ ...form, shippingCategory: event.target.value })}
            />
          </label>
        </div>
      </div>
      {/* <label className="block text-sm">Delivery and returns<textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2" rows={3} value={form.deliveryReturns} onChange={(event) => setForm({ ...form, deliveryReturns: event.target.value })} /></label> */}

      <div>
        <p className="text-sm font-medium">Departments</p>
        {form.departments.map((entry, index) => {
          const choices = data.categories.filter((category) => category.department === entry.department);
          const known = choices.some((category) => category.name === entry.category);
          return (
          <div key={`department-${index}`} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
            <select className="rounded-lg border border-line px-2 py-2 text-sm" value={entry.department} onChange={(event) => {
              const department = event.target.value as Department;
              const matches = data.categories.filter((item) => item.department === department);
              const category = matches.some((item) => item.name === entry.category) ? entry.category : matches[0]?.name ?? "";
              patchList("departments", index, { department, category });
            }}>
              {data.departments.map((department) => <option key={department.id} value={department.slug}>{departmentLabel(department.slug, data.departments)}</option>)}
            </select>
            <select className="rounded-lg border border-line px-2 py-2 text-sm" value={entry.category} onChange={(event) => patchList("departments", index, { category: event.target.value })}>
              {choices.length === 0 && !entry.category ? <option value="">No categories yet</option> : null}
              {choices.map((category) => <option key={category.id} value={category.name}>{category.name}</option>)}
              {entry.category && !known ? <option value={entry.category}>{entry.category}</option> : null}
            </select>
            <button type="button" className="text-sm underline" onClick={() => setForm({ ...form, departments: form.departments.filter((_, item) => item !== index) })}>Remove</button>
          </div>
          );
        })}
        <button type="button" className="mt-2 text-sm underline" onClick={() => {
          const department = data.departments[0]?.slug ?? "";
          const category = data.categories.find((item) => item.department === department)?.name ?? "";
          setForm({ ...form, departments: [...form.departments, { department, category }] });
        }}>Add department</button>
      </div>

      <div>
        <p className="text-sm font-medium">Colours</p>
        {form.colors.map((color, index) => (
          <div key={`color-${index}`} className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
            <input className="rounded-lg border border-line px-2 py-2 text-sm" value={color.name} onChange={(event) => patchList("colors", index, { name: event.target.value })} />
            <input type="color" aria-label="Colour" className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-white p-1" value={/^#[0-9a-fA-F]{6}$/.test(color.hex) ? color.hex : "#111111"} onChange={(event) => patchList("colors", index, { hex: event.target.value })} />
            <button type="button" className="text-sm underline" onClick={() => setForm({ ...form, colors: form.colors.filter((_, item) => item !== index) })}>Remove</button>
          </div>
        ))}
        <button type="button" className="mt-2 text-sm underline" onClick={() => setForm({ ...form, colors: [...form.colors, { name: "", hex: "#111111" }] })}>Add colour</button>
      </div>

      <div>
        <p className="text-sm font-medium">Sizes</p>
        {form.sizes.map((size, index) => (
          <div key={`size-${index}`} className="mt-2 flex flex-wrap items-center gap-2">
            <input className="flex-1 rounded-lg border border-line px-2 py-2 text-sm" value={size.label} onChange={(event) => patchList("sizes", index, { label: event.target.value })} />
            <button type="button" className="text-sm underline" onClick={() => setForm({ ...form, sizes: form.sizes.filter((_, item) => item !== index) })}>Remove</button>
          </div>
        ))}
        <button type="button" className="mt-2 text-sm underline" onClick={() => setForm({ ...form, sizes: [...form.sizes, { label: "" }] })}>Add size</button>
      </div>

      <div>
        <p className="text-sm font-medium">Stock by colour and size</p>
        <p className="mt-1 text-md text-muted">Available to sell for that colour and size. Checkout will not sell more than this. An unpaid checkout holds the quantity, and cancelling the order puts it back.</p>
        {stockCombinations(form.colors, form.sizes, form.stock).filter((row) => !row.hidden).map((row) => (
          <div key={`${row.colorName}|${row.sizeLabel}`} className="mt-2 space-y-1 rounded-lg border border-line/60 bg-canvas/20 p-2 text-sm">
            <div className="grid grid-cols-1 items-center gap-2 sm:grid-cols-[minmax(0,1fr)_6rem_auto]">
              <span className="flex items-center gap-2">
                {[row.colorName, row.sizeLabel].filter(Boolean).join(" / ") || "Default"}
                {alertsFor(alerts, row.colorName, row.sizeLabel, form.id).map((alert) => <SeenDot key={alert.id} id={alert.id} />)}
              </span>
              <input
                type="number"
                min={0}
                className="rounded-lg border border-line bg-white px-2 py-2"
                value={row.quantity}
                onChange={(event) => {
                  const quantity = Math.max(0, Math.floor(Number(event.target.value) || 0));
                  setForm((current) => {
                    const next = stockCombinations(current.colors, current.sizes, current.stock).map((entry) =>
                      entry.colorName === row.colorName && entry.sizeLabel === row.sizeLabel ? { ...entry, quantity } : entry,
                    );
                    return { ...current, stock: next };
                  });
                }}
              />
              <button
                type="button"
                className="text-sm underline"
                onClick={() => {
                  setForm((current) => {
                    const next = stockCombinations(current.colors, current.sizes, current.stock).map((entry) =>
                      entry.colorName === row.colorName && entry.sizeLabel === row.sizeLabel ? { ...entry, hidden: true, quantity: 0 } : entry,
                    );
                    return { ...current, stock: next };
                  });
                }}
              >
                Remove
              </button>
            </div>
            <details className="text-xs text-muted">
              <summary className="cursor-pointer select-none">Shipping overrides (optional — blank inherits product)</summary>
              <div className="mt-1.5 grid grid-cols-2 gap-1.5 sm:grid-cols-5">
                {(["weightKg", "lengthCm", "widthCm", "heightCm"] as const).map((field) => {
                  const labels: Record<typeof field, string> = { weightKg: "kg", lengthCm: "L cm", widthCm: "W cm", heightCm: "H cm" };
                  return (
                    <input
                      key={field}
                      type="number"
                      min="0"
                      step="any"
                      placeholder={labels[field]}
                      className="rounded border border-line bg-white px-2 py-1 text-xs text-ink"
                      value={row[field] ?? ""}
                      onChange={(event) => {
                        const raw = event.target.value.trim();
                        const val = raw === "" ? null : Number(raw);
                        setForm((current) => ({
                          ...current,
                          stock: stockCombinations(current.colors, current.sizes, current.stock).map((entry) =>
                            entry.colorName === row.colorName && entry.sizeLabel === row.sizeLabel ? { ...entry, [field]: val } : entry,
                          ),
                        }));
                      }}
                    />
                  );
                })}
                <input
                  type="text"
                  placeholder="category"
                  className="col-span-2 rounded border border-line bg-white px-2 py-1 text-xs text-ink sm:col-span-1"
                  value={row.shippingCategory ?? ""}
                  onChange={(event) => {
                    const raw = event.target.value;
                    setForm((current) => ({
                      ...current,
                      stock: stockCombinations(current.colors, current.sizes, current.stock).map((entry) =>
                        entry.colorName === row.colorName && entry.sizeLabel === row.sizeLabel
                          ? { ...entry, shippingCategory: raw.trim() ? raw : null }
                          : entry,
                      ),
                    }));
                  }}
                />
              </div>
            </details>
          </div>
        ))}
      </div>

      <div className="space-y-3">
        <p className="text-sm font-medium">Images</p>
        <p className="text-md text-muted">Each colour can have up to {MAX_PRODUCT_IMAGES} photos.</p>
        {imageGroups.map((group, index) => {
          const colorFull = photosForColor(imageGroups, group.colorName) >= MAX_PRODUCT_IMAGES;
          return (
          <div key={`image-group-${index}`} className="space-y-2 rounded-xl border border-line p-3">
            <input
              className="w-full rounded-lg border border-line px-2 py-2 text-sm"
              placeholder="Colour name these images belong to"
              value={group.colorName}
              onChange={(event) => {
                const colorName = event.target.value;
                setImageGroups((current) => current.map((entry, item) => (item === index ? { ...entry, colorName } : entry)));
              }}
            />
            <input
              className="w-full rounded-lg border border-line px-2 py-2 text-sm"
              placeholder="Alt text"
              value={group.alt}
              onChange={(event) => {
                const alt = event.target.value;
                setImageGroups((current) => current.map((entry, item) => (item === index ? { ...entry, alt } : entry)));
              }}
            />
            {group.links.map((link, linkIndex) => (
              <div key={`image-link-${index}-${linkIndex}`}>
                <ImageField
                  label={group.links.length > 1 ? `Image link ${linkIndex + 1}` : "Image link or upload"}
                  value={link}
                  onChange={(value) => {
                    setImageGroups((current) =>
                      current.map((entry, item) =>
                        item === index ? { ...entry, links: entry.links.map((itemLink, itemIndex) => (itemIndex === linkIndex ? value : itemLink)) } : entry,
                      ),
                    );
                  }}
                />
                {group.links.length > 1 ? (
                  <button
                    type="button"
                    className="mt-2 text-sm underline"
                    onClick={() => {
                      setImageGroups((current) =>
                        current.map((entry, item) =>
                          item === index ? { ...entry, links: entry.links.filter((_, itemIndex) => itemIndex !== linkIndex) } : entry,
                        ),
                      );
                    }}
                  >
                    Remove link
                  </button>
                ) : null}
              </div>
            ))}
            <div className="flex flex-wrap gap-4">
            <label className={`inline-flex cursor-pointer items-center rounded-lg border-2 border-ink bg-white px-3 py-2 text-sm font-medium ${colorFull ? "pointer-events-none opacity-40" : ""}`}>
              Choose files
              <input
                type="file"
                accept="image/*,.heic,.heif"
                form="upload-detached"
                multiple
                className="sr-only"
                disabled={colorFull}
                onChange={(event) => {
                  const files = [...(event.target.files ?? [])];
                  event.target.value = "";
                  void (async () => {
                    try {
                      const room = MAX_PRODUCT_IMAGES - photosForColor(imageGroups, group.colorName);
                      const chosen = files.slice(0, Math.max(0, room));
                      const uploaded: string[] = [];
                      for (const file of chosen) uploaded.push(await uploadImageFile(file));
                      if (uploaded.length === 0) return;
                      setImageGroups((current) =>
                        current.map((entry, item) => {
                          if (item !== index) return entry;
                          const links = [...entry.links.filter(Boolean), ...uploaded].slice(0, MAX_PRODUCT_IMAGES);
                          return { ...entry, links: links.length > 0 ? links : [""] };
                        }),
                      );
                    } catch (error) {
                      setMessageKind("error");
                      setMessage(error instanceof Error ? error.message : "Upload failed");
                    }
                  })();
                }}
              />
            </label>
            <div className="flex flex-wrap gap-4">
              <button
                type="button"
                className="text-sm underline disabled:opacity-40"
                disabled={colorFull}
                onClick={() => {
                  setImageGroups((current) =>
                    current.map((entry, item) => {
                      if (item !== index || photosForColor(current, entry.colorName) >= MAX_PRODUCT_IMAGES) return entry;
                      return { ...entry, links: [...entry.links, ""] };
                    }),
                  );
                }}
              >
                Add image link
              </button>
              <button
                type="button"
                className="text-sm underline"
                onClick={() => setImageGroups((current) => current.filter((_, item) => item !== index))}
              >
                Remove images
              </button>
            </div>
            </div>
          </div>
          );
        })}
        <button
          type="button"
          className="text-sm underline"
          onClick={() => {
            setImageGroups((current) => [...current, { colorName: "", alt: form.name, links: [""] }]);
          }}
        >
          Add image
        </button>
      </div>

      <SocialCaptionsSection
        slug={data.settings.slug}
        listingKind="product"
        value={form.socialCaptions}
        onChange={(socialCaptions) => setForm((current) => ({ ...current, socialCaptions }))}
        connectedChannels={channels}
        shopUrlPreview={shopUrlPreview}
        context={{
          name: form.name,
          subtitle: form.subtitle,
          description: form.description,
          details: form.details,
          priceMajor: Number(form.priceKes) > 0 ? Number(form.priceKes) : null,
          currency: data.settings.currency,
          imageKey: primaryImageKey || null,
        }}
        disabled={saving || publishing !== null || deleting}
      />

      <PublishActionsPanel
        listingKind="product"
        hasId={Boolean(form.id)}
        isLive={form.active}
        hasImage={Boolean(primaryImageKey)}
        instagramConnected={channelConnected("instagram")}
        facebookConnected={channelConnected("facebook")}
        publishedChannels={publishedChannels}
        saving={saving}
        publishing={publishing}
        deleting={deleting}
        results={publishResults}
        pendingRepost={pendingRepost}
        onSave={() => void save()}
        onPublish={(channel) => void publish(channel)}
        onConfirmRepost={() => {
          if (!pendingRepost) return;
          void publish(pendingRepost.channel, { confirmRepost: true });
        }}
        onCancelRepost={() => setPendingRepost(null)}
        onRetryFailed={(providers) => void publish("all", { retryChannels: providers })}
        onDelete={async () => {
          if (!form.id) return;
          setDeleting(true);
          try {
            await deleteProductAction(data.storeId, form.id);
            router.refresh();
            onDone(null);
          } finally {
            setDeleting(false);
          }
        }}
      />
      <Notice message={message} kind={messageKind} />
    </form>
  );
}

export function StorefrontPanels({ data }: { data: StorefrontPayload }) {
  return (
    <div className="space-y-4">
      <Accordion title="Announcement"><AnnouncementForm data={data} /></Accordion>
      <Accordion title="Heroes"><HeroForms data={data} /></Accordion>
      <Accordion title="Category strip"><Highlights data={data} /></Accordion>
      <Accordion title="Main categories"><Categories data={data} /></Accordion>
    </div>
  );
}

export function ShopSettingsPanels({ data }: { data: StorefrontPayload }) {
  return (
    <div className="space-y-4">
      <StoreForm data={data} allowPassword={false} credentials={false} />
      <Accordion title="Business rules">
        <FooterEditor data={data} embedded />
      </Accordion>
    </div>
  );
}

export function AlertsPanel({ data, alerts }: { data: StorefrontPayload; alerts: StockAlert[] }) {
  return (
    <section className="rounded-2xl bg-white p-4">
      <h2 className="text-lg font-medium">Alerts</h2>
      {alerts.length === 0 ? <p className="mt-2 text-sm text-muted">No new sold-out alerts.</p> : (
        <ul className="mt-3 space-y-2 text-sm">
          {alerts.map((alert) => {
            const product = data.products.find((item) => item.id === alert.productId);
            return (
              <li key={alert.id} className="flex items-center gap-2 border-t border-line py-2">
                <SeenDot id={alert.id} />
                <span>{[product?.name, alert.colorName, alert.sizeLabel].filter(Boolean).join(" · ")} is sold out</span>
              </li>
            );
          })}
        </ul>
      )}
    </section>
  );
}
