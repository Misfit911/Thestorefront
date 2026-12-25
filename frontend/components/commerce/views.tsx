"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { Pencil, Trash2, Warehouse } from "lucide-react";
import { Toast } from "@/components/commerce/toast";
import { industryLabel } from "@/lib/industries";
import { formatMoney, formatShopTime } from "@/lib/money";
import { useActionLocks } from "@/lib/commerce/lock";

const pageCache = new Map<string, { at: number; value: unknown }>();

class StudioFetchError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

async function load<T>(url: string): Promise<T> {
  const hit = pageCache.get(url);
  if (hit && Date.now() - hit.at < 15_000) return hit.value as T;
  const response = await fetch(url, { cache: "no-store" });
  if (!response.ok) {
    const body = (await response.json().catch(() => ({}))) as { error?: string };
    const message =
      body.error ||
      (response.status === 401
        ? "Please sign in to Studio again."
        : response.status === 403
          ? "This account cannot open this shop."
          : response.status === 404
            ? "This shop was not found."
            : "Could not load this page right now.");
    throw new StudioFetchError(response.status, message);
  }
  const value = (await response.json()) as T;
  pageCache.set(url, { at: Date.now(), value });
  return value;
}

function LoadErrorState({ message, status, onRetry }: { message: string; status?: number; onRetry: () => void }) {
  return (
    <div role="alert" className="space-y-3 rounded-xl border border-line p-4 text-sm">
      <p>{message}</p>
      <div className="flex flex-wrap gap-2">
        {status === 401 ? (
          <Link href="/studio" className="inline-flex h-10 items-center rounded-full bg-ink px-4 text-xs text-canvas">
            Sign in
          </Link>
        ) : (
          <button type="button" className="h-10 rounded-full border border-line px-4 text-xs" onClick={onRetry}>
            Try again
          </button>
        )}
      </div>
    </div>
  );
}

function forget(slug: string) {
  for (const key of pageCache.keys()) if (key.includes(`/api/studio/${slug}`)) pageCache.delete(key);
}

function media(image: string) {
  return image ? `/api/media/${image.split("/").map(encodeURIComponent).join("/")}?w=400` : "";
}

function Pager({ page, pageSize, total, onPage }: { page: number; pageSize: number; total: number; onPage: (page: number) => void }) {
  const pages = Math.max(1, Math.ceil(total / pageSize));
  return (
    <div className="flex flex-wrap items-center gap-2 text-sm">
      <button type="button" className="h-11 rounded-full border border-line px-3" disabled={page <= 1} onClick={() => onPage(page - 1)}>Previous</button>
      <span>Page {page} of {pages} · {total} results</span>
      <button type="button" className="h-11 rounded-full border border-line px-3" disabled={page >= pages} onClick={() => onPage(page + 1)}>Next</button>
    </div>
  );
}

export function OverviewView({ slug }: { slug: string }) {
  const [data, setData] = useState<{ capacity: { message: string }; counts: { total: number; active: number; drafts: number; low: number; publishedThisMonth: number; inventoryValue: number; instagramPosts: number; facebookPosts: number }; shop: { name: string; currency?: string; timezone?: string }; activity: { id: string; productName: string; type: string; status: string; detail: string; createdAt: string }[] } | null>(null);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  const [page, setPage] = useState(1);
  useEffect(() => {
    let cancelled = false;
    void load<NonNullable<typeof data>>(`/api/studio/${encodeURIComponent(slug)}`)
      .then((value) => {
        if (!cancelled) {
          setError(null);
          setData(value);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError({
            message: err instanceof Error ? err.message : "Could not load overview.",
            status: err instanceof StudioFetchError ? err.status : undefined,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug, retryTick]);
  function retryOverview() {
    setError(null);
    forget(slug);
    setRetryTick((tick) => tick + 1);
  }
  if (error && !data) return <LoadErrorState message={error.message} status={error.status} onRetry={retryOverview} />;
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  const money = formatMoney(data.counts.inventoryValue, data.shop.currency || "KES");
  const cards = [
    ["Products", data.counts.total],
    ["Active", data.counts.active],
    ["Drafts", data.counts.drafts],
    ["Low stock", data.counts.low],
    ["Inventory value", money],
    ["Published this month", data.counts.publishedThisMonth],
    ["Instagram posts", data.counts.instagramPosts ?? 0],
    ["Facebook posts", data.counts.facebookPosts ?? 0],
  ];
  const activity = data.activity ?? [];
  const shown = activity.slice((page - 1) * 4, page * 4);
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">{data.shop.name}</h1>
      <p className="text-sm text-muted">{data.capacity.message}</p>
      <dl className="grid grid-cols-2 gap-2">
        {cards.map(([label, value]) => (
          <div key={String(label)} className="rounded-xl border border-line p-3">
            <dt className="text-xs text-muted">{label}</dt>
            <dd className="mt-1 text-lg font-semibold">{value}</dd>
          </div>
        ))}
      </dl>
      <div className="grid grid-cols-2 gap-2">
        <Link className="rounded-xl border border-line px-3 py-4 text-sm" href={`/${slug}/studio/product-studio`}>Create product</Link>
        <Link className="rounded-xl border border-line px-3 py-4 text-sm" href={`/${slug}/studio/inventory`}>Manage inventory</Link>
        <Link className="rounded-xl border border-line px-3 py-4 text-sm" href={`/${slug}/studio/publishing`}>Publishing queue</Link>
        <Link className="rounded-xl border border-line px-3 py-4 text-sm" href={`/${slug}/studio/social`}>Social channels</Link>
      </div>
      <section className="space-y-2">
        <h2 className="text-sm font-semibold">Recent activity</h2>
        {shown.length === 0 ? <p className="text-sm text-muted">No activity yet.</p> : null}
        <ul className="space-y-2">
          {shown.map((row) => (
            <li key={row.id} className="rounded-xl border border-line p-3 text-sm">
              <p className="font-medium">{row.productName}</p>
              <p className="text-xs text-muted capitalize">{row.type} · {row.status} · {formatShopTime(row.createdAt, data.shop.timezone || "Africa/Nairobi")}</p>
              <p>{row.detail}</p>
            </li>
          ))}
        </ul>
        <Pager page={page} pageSize={4} total={activity.length} onPage={setPage} />
      </section>
    </div>
  );
}

type ProductListRow = { id: string; name: string; subtitle: string; priceCents: number; active: boolean; stock: number; image: string; sku: string };

export function ProductsView({ slug, initial }: { slug: string; initial?: { products: ProductListRow[]; total: number } }) {
  type Row = ProductListRow;
  const [rows, setRows] = useState<Row[]>(initial?.products ?? []);
  const [total, setTotal] = useState(initial?.total ?? 0);
  const [loading, setLoading] = useState(false);
  const primed = useRef(Boolean(initial));
  const [query, setQuery] = useState("");
  const [page, setPage] = useState(1);
  const [note, setNote] = useState<{ kind: "success" | "error"; message: string } | null>(null);
  const [edit, setEdit] = useState<{ id: string; name: string; subtitle: string; priceKes: string; payload: Record<string, unknown> } | null>(null);
  const locks = useActionLocks();
  const pageSize = 20;
  async function reload(nextPage = page) {
    const params = new URLSearchParams({ q: query, status: "active", page: String(nextPage), pageSize: String(pageSize), sort: "updated" });
    const json = await load<{ products: Row[]; total: number }>(`/api/studio/${slug}/products?${params}`);
    setRows(json.products);
    setTotal(json.total);
  }
  useEffect(() => {
    if (primed.current) {
      primed.current = false;
      return;
    }
    setLoading(true);
    void reload(1).finally(() => setLoading(false));
  }, [slug, query]);
  const [channels, setChannels] = useState<{ provider: string; connected: boolean }[]>([]);
  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/studio/${encodeURIComponent(slug)}/channels`)
      .then((r) => (r.ok ? r.json().catch(() => null) : null))
      .then((j: { channels?: { provider: string; connected: boolean }[] } | null) => {
        if (!cancelled && j && Array.isArray(j.channels)) setChannels(j.channels);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [slug]);
  const channelConnected = (provider: string) => channels.some((c) => c.provider === provider && c.connected);
  async function mutate(action: string, body: Record<string, unknown>, lockName: string) {
    await locks.run(lockName, async () => {
      const key = locks.operationKey(lockName);
      const response = await fetch(`/api/studio/${slug}/products`, { method: "POST", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ ...body, action, idempotencyKey: key }) });
      const json = (await response.json()) as { error?: string; results?: { channel: string; ok: boolean; detail: string }[] };
      if (!response.ok) {
        setNote({ kind: "error", message: json.error || "The product could not be updated" });
        return;
      }
      locks.clearKey(lockName);
      if (action === "publish" && json.results) {
        const ok = json.results.filter((r) => r.ok).map((r) => r.channel);
        const skipped = json.results.filter((r) => !r.ok && /skipped|not connected/i.test(r.detail)).map((r) => r.channel);
        const failed = json.results.filter((r) => !r.ok && !/skipped|not connected/i.test(r.detail)).map((r) => `${r.channel}: ${r.detail}`);
        const parts = [] as string[];
        if (ok.length) parts.push(`Published: ${ok.join(", ")}`);
        if (skipped.length) parts.push(`Skipped (not connected): ${skipped.join(", ")}`);
        if (failed.length) parts.push(`Failed: ${failed.join("; ")}`);
        setNote({ kind: failed.length ? "error" : "success", message: parts.join(". ") || "Published." });
      } else {
        setNote({ kind: "success", message: "Saved." });
      }
      forget(slug);
      await reload();
    });
  }
  async function openEdit(id: string) {
    const json = await load<{ product: { id: string; name: string; subtitle: string; description: string; deliveryReturns: string; priceCents: number; compareAtPriceCents: number | null; membersOnly: boolean; badge: string | null; gender: "men" | "women" | "unisex"; kids: boolean; active: boolean; tags: string[]; sku: string; barcode: string; weight: string; seoTitle: string; seoDescription: string; marketing: string; details?: Record<string, string> | null }; colors: { name: string; hex: string; id: string }[]; sizes: { label: string }[]; stock: { colorName: string; sizeLabel: string; quantity: number; hidden: boolean }[]; images: { image: string; alt: string; colorId: string | null }[]; departments: { department: string; category: string }[] }>(`/api/studio/${slug}/products?id=${id}`);
    const colors = new Map(json.colors.map((color) => [color.id, color.name]));
    setEdit({
      id,
      name: json.product.name,
      subtitle: json.product.subtitle,
      priceKes: String(json.product.priceCents / 100),
      payload: {
        id: json.product.id,
        name: json.product.name,
        subtitle: json.product.subtitle,
        description: json.product.description,
        deliveryReturns: json.product.deliveryReturns,
        priceKes: json.product.priceCents / 100,
        compareAtKes: json.product.compareAtPriceCents == null ? null : json.product.compareAtPriceCents / 100,
        membersOnly: json.product.membersOnly,
        badge: json.product.badge,
        gender: json.product.gender,
        kids: json.product.kids,
        active: json.product.active,
        tags: json.product.tags,
        sku: json.product.sku,
        barcode: json.product.barcode,
        weight: json.product.weight,
        seoTitle: json.product.seoTitle,
        seoDescription: json.product.seoDescription,
        marketing: json.product.marketing,
        ...(json.product.details && typeof json.product.details === "object" && !Array.isArray(json.product.details) ? { details: json.product.details } : {}),
        departments: json.departments,
        colors: json.colors.map((color) => ({ name: color.name, hex: color.hex })),
        sizes: json.sizes.map((size) => ({ label: size.label })),
        stock: json.stock,
        images: json.images.map((image) => ({ image: image.image, alt: image.alt, colorName: image.colorId ? colors.get(image.colorId) ?? null : null })),
      },
    });
  }
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">Products</h1>
      {note ? <Toast kind={note.kind} message={note.message} onClose={() => setNote(null)} /> : null}
      <div className="flex flex-wrap gap-2">
        <input className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3" placeholder="Search name, SKU, or barcode" value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} />
      </div>
      {loading && rows.length === 0 ? <div className="h-24 animate-pulse rounded-xl bg-canvas" /> : null}
      {!loading && rows.length === 0 ? <p className="text-sm text-muted">No products match.</p> : null}
      <ul className="space-y-2">
        {rows.map((row) => (
          <li key={row.id} className="rounded-xl border border-line p-3">
            <div className="flex gap-3">
              {row.image ? <img alt="" src={media(row.image)} className="h-14 w-14 rounded-lg object-cover" /> : <span className="grid h-14 w-14 place-items-center rounded-lg bg-canvas text-xs text-muted">No image</span>}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{row.name}</p>
                <p className="truncate text-xs text-muted">{row.subtitle}</p>
                <p className="text-xs">KES {(row.priceCents / 100).toLocaleString("en-KE")} · {row.stock} in stock</p>
              </div>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <label className="flex min-h-11 items-center gap-2 text-sm">
                <input type="checkbox" checked={row.active} onChange={(event) => void mutate("visibility", { id: row.id, active: event.target.checked }, `visible:${row.id}`)} />
                Visible in the storefront
              </label>
              <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line" title="Edit" aria-label={`Edit ${row.name}`} aria-expanded={edit?.id === row.id} onClick={() => { if (edit?.id === row.id) setEdit(null); else void openEdit(row.id); }}><Pencil className="h-4 w-4" /></button>
              <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line text-sale" title="Delete" aria-label={`Delete ${row.name}`} onClick={() => { if (window.confirm(`Delete ${row.name}?`)) void mutate("delete", { id: row.id }, `delete:${row.id}`); }}><Trash2 className="h-4 w-4" /></button>
            </div>
                          {edit?.id === row.id ? (
                <form className="mt-3 grid gap-2" onSubmit={(event) => {
                  event.preventDefault();
                  if (!edit) return;
                  void mutate("update", { product: { ...edit.payload, name: edit.name, subtitle: edit.subtitle, priceKes: Number(edit.priceKes) } }, `save:${row.id}`);
                }}>
                  <input aria-invalid={note?.kind === "error"} className="h-11 rounded-lg border border-line bg-transparent px-3" aria-label="Name" value={edit.name} onChange={(event) => setEdit({ ...edit, name: event.target.value })} />
                  <input aria-invalid={note?.kind === "error"} className="h-11 rounded-lg border border-line bg-transparent px-3" aria-label="Subtitle" value={edit.subtitle} onChange={(event) => setEdit({ ...edit, subtitle: event.target.value })} />
                  <input aria-invalid={note?.kind === "error"} className="h-11 w-32 rounded-lg border border-line bg-transparent px-3" aria-label="Price" inputMode="decimal" value={edit.priceKes} onChange={(event) => setEdit({ ...edit, priceKes: event.target.value })} />
                  <div className="flex flex-wrap gap-2">
                    <button type="button" className="h-11 rounded-full bg-ink px-4 text-sm text-canvas" onClick={() => { if (!edit) return; void mutate("update", { product: { ...edit.payload, name: edit.name, subtitle: edit.subtitle, priceKes: Number(edit.priceKes) } }, `save:${row.id}`); }}>Save</button>
                    {(["website","instagram","facebook","all"] as const).map((channel) => {
                      const disabled = (channel === "instagram" && !channelConnected("instagram")) || (channel === "facebook" && !channelConnected("facebook"));
                      const hint = channel === "instagram" && disabled ? "Connect Instagram in Settings" : channel === "facebook" && disabled ? "Connect Facebook in Settings" : undefined;
                      return (
                        <button key={channel} type="button" disabled={disabled} title={hint} className="h-11 rounded-full border border-line px-4 text-sm disabled:opacity-40" onClick={() => { if (!edit || disabled) return; void mutate("publish", { product: { ...edit.payload, name: edit.name, subtitle: edit.subtitle, priceKes: Number(edit.priceKes) }, channel }, `publish:${row.id}:${channel}`); }}>
                          {channel === "all" ? "Publish all" : `Publish ${channel === "website" ? "shop" : channel}`}
                        </button>
                      );
                    })}
                  </div>
                  {(!channelConnected("instagram") || !channelConnected("facebook")) ? <p className="text-xs text-muted">{!channelConnected("instagram") ? "Instagram: Connect Instagram in Settings. " : ""}{!channelConnected("facebook") ? "Facebook: Connect Facebook in Settings." : ""}</p> : null}
                </form>
              ) : null}
          </li>
        ))}
      </ul>
      <Pager page={page} pageSize={pageSize} total={total} onPage={(next) => { setPage(next); void reload(next); }} />
    </div>
  );
}

export function InventoryView({ slug }: { slug: string }) {
  type Row = { id: string; productId: string; name: string; colorName: string; sizeLabel: string; available: number; reserved: number; current: number; low: boolean; image: string; sku: string };
  type Proposal = { id: string; name: string; colorName: string; sizeLabel: string; previousQuantity: number; proposedQuantity: number; reason: string; status: string };
  const [data, setData] = useState<{ rows: Row[]; proposals: Proposal[]; canDecide: boolean; total: number; page: number; categories: string[] } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [status, setStatus] = useState("all");
  const [category, setCategory] = useState("all");
  const [sort, setSort] = useState("name");
  const [page, setPage] = useState(1);
  const [stockFor, setStockFor] = useState<string | null>(null);
  async function reload(nextPage = page) {
    setError(null);
    const params = new URLSearchParams({ q: query, status, category, sort, page: String(nextPage), pageSize: "20" });
    setData(await load(`/api/studio/${encodeURIComponent(slug)}/inventory?${params}`));
  }
  useEffect(() => {
    void reload(1).catch((err) => {
      setError(err instanceof Error ? err.message : "Could not load inventory.");
    });
  }, [slug, query, status, category, sort]);
  async function updateStock(row: Row, quantity: number) {
    const response = await fetch(`/api/studio/${slug}/products`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "stock", id: row.productId, colorName: row.colorName, sizeLabel: row.sizeLabel, quantity, expected: row.available }),
    });
    const json = (await response.json()) as { error?: string };
    if (!response.ok) setError(json.error || "Stock could not be updated");
    else {
      setError(null);
      setStockFor(null);
      forget(slug);
      await reload();
    }
  }
  if (!data && error) return <LoadErrorState message={error} onRetry={() => void reload(1).catch((err) => setError(err instanceof Error ? err.message : "Could not load inventory."))} />;
  if (!data) return <p className="text-sm text-muted">Loading inventory…</p>;
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">Inventory</h1>
      {error ? <Toast kind="error" message={error} onClose={() => setError(null)} /> : null}
      <h2 className="text-sm font-semibold">Low stock and sold out</h2>
      {data.rows.filter((row) => row.low || row.available <= 0).length === 0 ? <p className="text-sm text-muted">Nothing is low or sold out.</p> : null}
      <ul className="space-y-2">
        {data.rows.filter((row) => row.low || row.available <= 0).map((row) => (
          <li key={`warn-${row.id}`} className="rounded-xl border border-line p-3 text-sm">
            <p className="font-medium">{row.name}</p>
            <p className="text-xs text-muted">{row.colorName || "One colour"} · {row.sizeLabel || "One size"}</p>
            <p className="text-xs text-sale">{row.available <= 0 ? "Sold out" : "Low stock"} · {row.available} available</p>
          </li>
        ))}
      </ul>
      <div className="flex flex-wrap gap-2">
        <input className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3" placeholder="Search name, SKU, or barcode" value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} />
        <select className="h-11 rounded-lg border border-line bg-transparent px-3" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="all">All stock</option>
          <option value="in">In stock</option>
          <option value="low">Low stock</option>
          <option value="out">Out of stock</option>
        </select>
        <select className="h-11 rounded-lg border border-line bg-transparent px-3" value={category} onChange={(event) => { setPage(1); setCategory(event.target.value); }}>
          <option value="all">All categories</option>
          {data.categories.map((name) => <option key={name} value={name}>{name}</option>)}
        </select>
        <select className="h-11 rounded-lg border border-line bg-transparent px-3" value={sort} onChange={(event) => setSort(event.target.value)}>
          <option value="name">Name</option>
          <option value="stock">Stock quantity</option>
          <option value="updated">Last updated</option>
        </select>
      </div>
      {data.rows.length === 0 ? <p className="text-sm text-muted">No inventory matches.</p> : null}
      <ul className="space-y-2">
        {data.rows.map((row) => (
          <li key={row.id} className="rounded-xl border border-line p-3 text-sm">
            <div className="flex gap-3">
            {row.image ? <img alt="" src={media(row.image)} className="h-14 w-14 shrink-0 rounded-lg object-cover" /> : <span className="grid h-14 w-14 shrink-0 place-items-center rounded-lg bg-canvas text-[10px] text-muted">No image</span>}
            <div className="min-w-0 flex-1">
              <p className="font-medium">{row.name}</p>
              <p className="text-xs text-muted">{row.colorName || "One colour"} · {row.sizeLabel || "One size"}</p>
              <p className="mt-1">Current {row.current} · Available {row.available} · Reserved {row.reserved}</p>
              {row.low ? <p className="text-xs text-sale">Low stock</p> : null}
              <div className="mt-2 flex flex-wrap items-center gap-2">
                <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line" title="Stock" aria-label={`Stock for ${row.name}`} aria-expanded={stockFor === row.id} onClick={() => setStockFor((current) => (current === row.id ? null : row.id))}><Warehouse className="h-4 w-4" /></button>
              </div>
              {stockFor === row.id ? (
                <form className="mt-2 flex flex-wrap items-center gap-2" onSubmit={(event) => { event.preventDefault(); const data = new FormData(event.currentTarget); void updateStock(row, Number(data.get("quantity"))); }}>
                  <input name="quantity" defaultValue={row.available} inputMode="numeric" className="h-11 w-20 rounded-lg border border-line bg-transparent px-2" aria-label="Quantity" />
                  <button type="submit" className="h-11 rounded-full border border-line px-3">Update</button>
                </form>
              ) : null}
            </div>
            </div>
          </li>
        ))}
      </ul>
      <Pager page={page} pageSize={20} total={data.total} onPage={(next) => { setPage(next); void reload(next); }} />
    </div>
  );
}

export function ChannelsView({ slug, mode = "social" }: { slug: string; mode?: "social" | "publishing" }) {
  type Post = { id: string; provider: string; status: string; detail: string; productName: string; image: string; createdAt: string };
  const [data, setData] = useState<{ channels: { provider: string; status: string; accountName: string; connectable: boolean; connected: boolean; requested?: boolean }[]; posts: Post[]; total: number; degraded?: boolean } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sent, setSent] = useState<Record<string, boolean>>({});
  const [sending, setSending] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [provider, setProvider] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  async function reload(nextPage = page) {
    setError(null);
    const params = new URLSearchParams({ q: query, provider, status, page: String(nextPage), pageSize: "20" });
    setData(await load(`/api/studio/${encodeURIComponent(slug)}/channels?${params}`));
  }
  useEffect(() => {
    void reload(1).catch((err) => setError(err instanceof Error ? err.message : "Could not load channels."));
  }, [slug, query, provider, status]);
  async function connect(target: "instagram" | "facebook") {
    setError(null); setNotice(null); setSending(target);
    try {
      const response = await fetch(`/api/studio/${encodeURIComponent(slug)}/channels`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ provider: target }) });
      const json = (await response.json().catch(() => ({}))) as { error?: string; message?: string; requested?: boolean; ok?: boolean };
      if (!response.ok) setError(json.error || `Could not connect ${target}`);
      else {
        if (json.requested) setSent((current) => ({ ...current, [target]: true }));
        setNotice(json.message ?? (json.requested ? "connection request sent" : `${target} is connected`));
        await reload();
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : `Could not connect ${target}`);
    } finally {
      setSending(null);
    }
  }
  if (!data && error) return <LoadErrorState message={error} onRetry={() => void reload(1).catch((err) => setError(err instanceof Error ? err.message : "Could not load channels."))} />;
  if (!data) return <p className="text-sm text-muted">{mode === "publishing" ? "Loading publishing…" : "Loading channels…"}</p>;
  return (
    <div className="space-y-4">
      <h1 className="text-lg font-semibold">{mode === "publishing" ? "Publishing" : "Social channels"}</h1>
      {error ? <Toast kind="error" message={error} onClose={() => setError(null)} /> : null}
      {notice ? <p className="text-sm text-muted">{notice}</p> : null}
      {mode === "social" ? (
        <ul className="space-y-2">
          {data.channels.map((channel) => (
            <li key={channel.provider} className="rounded-xl border border-line p-3 text-sm">
              <p className="font-medium">{channel.provider === "instagram" ? "Instagram account link" : channel.provider === "facebook" ? "Facebook page" : channel.provider}</p>
              <p className="text-xs text-muted">{channel.connected ? `${channel.accountName || "Connected"} · ${channel.status}` : channel.requested || sent[channel.provider] ? "Request sent" : `Not connected · ${channel.status}`}</p>
              {channel.connectable && !channel.connected ? <button type="button" disabled={Boolean(channel.requested || sent[channel.provider] || sending === channel.provider)} className="mt-2 h-11 rounded-full border border-line px-3 disabled:opacity-40" onClick={() => void connect(channel.provider as "instagram" | "facebook")}>Connect {channel.provider === "facebook" ? "Facebook" : "Instagram"}</button> : null}
              {!channel.connectable ? <p className="mt-2 text-xs text-muted">Connection slot reserved.</p> : null}
            </li>
          ))}
        </ul>
      ) : <p className="text-sm text-muted">The website is always a destination. Connected Instagram/Facebook channels are included when you publish to all.</p>}
      <div className="flex flex-wrap gap-2">
        <input className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3" placeholder="Search product or detail" value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} />
        <select className="h-11 rounded-lg border border-line bg-transparent px-3" value={provider} onChange={(event) => { setPage(1); setProvider(event.target.value); }}>
          <option value="all">All platforms</option>
          <option value="website">Website</option>
          <option value="instagram">Instagram</option>
          <option value="facebook">Facebook</option>
        </select>
        <select className="h-11 rounded-lg border border-line bg-transparent px-3" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="all">All statuses</option>
          <option value="published">Published</option>
          <option value="draft">Draft</option>
          <option value="failed">Failed</option>
        </select>
      </div>
      <h2 className="text-sm font-semibold">{mode === "publishing" ? "Recent publishing" : "Recent posts"}</h2>
      {data.degraded ? (
        <p className="text-sm text-muted">Recent posts could not be loaded right now. Try refreshing in a moment.</p>
      ) : data.posts.length === 0 ? (
        <p className="text-sm text-muted">Nothing has been published yet.</p>
      ) : null}
      <ul className="space-y-2">
        {data.posts.map((post) => (
          <li key={post.id} className="flex gap-3 rounded-xl border border-line p-3 text-sm">
            {post.image ? <img alt="" src={media(post.image)} className="h-12 w-12 rounded-lg object-cover" /> : <span className="h-12 w-12 rounded-lg bg-canvas" />}
            <div>
              <p className="font-medium">{post.productName}</p>
              <p className="capitalize">{post.provider} · {post.status}</p>
              <p className="text-xs text-muted">{new Date(post.createdAt).toLocaleString()}</p>
              {post.detail ? <p className="text-xs text-muted">{post.detail}</p> : null}
            </div>
          </li>
        ))}
      </ul>
      <Pager page={page} pageSize={20} total={data.total} onPage={(next) => { setPage(next); void reload(next); }} />
    </div>
  );
}

export function ActivityView({ slug }: { slug: string }) {
  type Row = { id: string; productName: string; image: string; type: string; status: string; detail: string; createdAt: string };
  const [data, setData] = useState<{ rows: Row[]; total: number } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [query, setQuery] = useState("");
  const [type, setType] = useState("all");
  const [status, setStatus] = useState("all");
  const [page, setPage] = useState(1);
  async function reload(nextPage = page) {
    setError(null);
    const params = new URLSearchParams({ q: query, type, status, page: String(nextPage), pageSize: "12" });
    setData(await load(`/api/studio/${encodeURIComponent(slug)}/activity?${params}`));
  }
  useEffect(() => {
    void reload(1).catch((err) => setError(err instanceof Error ? err.message : "Could not load activity."));
  }, [slug, query, type, status]);
  if (!data && error) return <LoadErrorState message={error} onRetry={() => void reload(1).catch((err) => setError(err instanceof Error ? err.message : "Could not load activity."))} />;
  if (!data) return <p className="text-sm text-muted">Loading activity…</p>;
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">AI activity</h1>
      <div className="flex flex-wrap gap-2">
        <input className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-3" placeholder="Search product or detail" value={query} onChange={(event) => { setPage(1); setQuery(event.target.value); }} />
        <select className="h-11 rounded-lg border border-line bg-transparent px-3" value={type} onChange={(event) => { setPage(1); setType(event.target.value); }}>
          <option value="all">All types</option>
          <option value="generation">Generation</option>
          <option value="website">Website</option>
          <option value="instagram">Instagram</option>
        </select>
        <select className="h-11 rounded-lg border border-line bg-transparent px-3" value={status} onChange={(event) => { setPage(1); setStatus(event.target.value); }}>
          <option value="all">All statuses</option>
          <option value="completed">Completed</option>
          <option value="failed">Failed</option>
          <option value="published">Published</option>
        </select>
      </div>
      {data.rows.length === 0 ? <p className="text-sm text-muted">No activity matches.</p> : null}
      <ul className="space-y-2">
        {data.rows.map((row) => (
          <li key={`${row.type}-${row.id}`} className="flex gap-3 rounded-xl border border-line p-3 text-sm">
            {row.image ? <img alt="" src={media(row.image)} className="h-12 w-12 rounded-lg object-cover" /> : <span className="h-12 w-12 rounded-lg bg-canvas" />}
            <div>
              <p className="font-medium">{row.productName}</p>
              <p className="capitalize">{row.type} · {row.status}</p>
              <p className="text-xs text-muted">{new Date(row.createdAt).toLocaleString()}</p>
              <p>{row.detail}</p>
            </div>
          </li>
        ))}
      </ul>
      <Pager page={page} pageSize={12} total={data.total} onPage={(next) => { setPage(next); void reload(next); }} />
    </div>
  );
}

export function SettingsView({ slug }: { slug: string }) {
  const [data, setData] = useState<{ shop: { name: string; plan: string; industry?: string; currency?: string }; staff: { fullName: string; role: string }; capacity: { message: string } } | null>(null);
  const [error, setError] = useState<{ message: string; status?: number } | null>(null);
  const [retryTick, setRetryTick] = useState(0);
  useEffect(() => {
    let cancelled = false;
    void load<NonNullable<typeof data>>(`/api/studio/${encodeURIComponent(slug)}`)
      .then((value) => {
        if (!cancelled) {
          setError(null);
          setData(value);
        }
      })
      .catch((err) => {
        if (!cancelled) {
          setError({
            message: err instanceof Error ? err.message : "Could not load settings.",
            status: err instanceof StudioFetchError ? err.status : undefined,
          });
        }
      });
    return () => {
      cancelled = true;
    };
  }, [slug, retryTick]);
  function retrySettings() {
    setError(null);
    forget(slug);
    setRetryTick((tick) => tick + 1);
  }
  if (error && !data) return <LoadErrorState message={error.message} status={error.status} onRetry={retrySettings} />;
  if (!data) return <p className="text-sm text-muted">Loading…</p>;
  return (
    <div className="space-y-1 text-sm">
      <h1 className="text-lg font-semibold">Settings</h1>
      <p>{data.shop.name}</p>
      <p className="text-muted">Plan {data.shop.plan} · {data.capacity.message}</p>
      <p>Category: {industryLabel(data.shop.industry ?? "apparel")}</p>
      <p>Currency: {data.shop.currency === "GBP" ? "GBP" : "KES"}</p>
      <p>Signed in as {data.staff.fullName} · {data.staff.role.replaceAll("_", " ")}</p>
    </div>
  );
}
