"use client";

import imageCompression from "browser-image-compression";
import { Camera, ImagePlus, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { ReviewFields } from "@/components/commerce/review-fields";
import { Toast } from "@/components/commerce/toast";
import { VariationEditor } from "@/components/commerce/variations";
import { useActionLocks } from "@/lib/commerce/lock";
import { duplicateSizeMessage, emptyVariation, sellerFromVariations, stockIsSellable, type CommerceDraft, type ColourVariation, type SellerInput } from "@/lib/commerce/draft";
import { MAX_PRODUCT_IMAGES } from "@/lib/stores";

type ImageRow = { id: string; thumbKey: string; colourName: string; isBaseline: boolean };
type Item = {
  sessionId: string;
  status: string;
  error: string;
  seller: SellerInput;
  images: ImageRow[];
  commerce: CommerceDraft | null;
  jobId: string | null;
  saved?: boolean;
};
type Catalogue = { slug: string; name: string; categories: string[] };
type Batch = { id: string; status: string; total: number; done: number; items: Item[]; catalogue?: Catalogue[] };

const exampleNotes = "Washed linen shirt, pale blue, relaxed fit, sizes S M L, KES 4,500. Soft collar, button front, everyday wear.";

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const json = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(json.error || "Request failed");
  return json;
}

function photoUrl(key: string) {
  return `/api/admin/ai-studio/uploads/file?key=${encodeURIComponent(key)}`;
}

export function ProductWizard({ slug, initialBatch }: { slug: string; initialBatch?: string }) {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [step, setStep] = useState<"products" | "describe" | "generating" | "review">("products");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [open, setOpen] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ draft: CommerceDraft; image: string | null } | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error" | "warning"; message: string } | null>(null);
  const [cardNote, setCardNote] = useState<Record<string, { kind: "success" | "error"; message: string }>>({});
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Item | null>(null);
  const [flagged, setFlagged] = useState(false);
  const [instagramOn, setInstagramOn] = useState(false);
  const cards = useRef<Record<string, HTMLElement | null>>({});
  const flushReview = useRef<(() => Promise<CommerceDraft | void>) | null>(null);
  const locks = useActionLocks();
  const batchRef = useRef(batch);
  const stepRef = useRef(step);
  batchRef.current = batch;
  stepRef.current = step;

  async function refresh(id: string) {
    const json = await send<{ batch: Batch }>(`/api/studio/${slug}/batches/${id}`);
    setBatch(json.batch);
    if (json.batch.status === "ready") setStep("review");
    else if (json.batch.status === "running") setStep("generating");
    return json.batch;
  }

  useEffect(() => {
    let stop = false;
    async function boot() {
      try {
        if (initialBatch) {
          await refresh(initialBatch);
          return;
        }
        const created = await send<{ id: string }>(`/api/studio/${slug}/batches`, { method: "POST", headers: { "content-type": "application/json" }, body: "{}" });
        if (!stop) await refresh(created.id);
      } catch (reason) {
        if (!stop) setError(reason instanceof Error ? reason.message : "Studio could not be opened");
      }
    }
    void boot();
    return () => {
      stop = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [slug, initialBatch]);

  useEffect(() => {
    void fetch(`/api/studio/${slug}/channels`)
      .then((response) => response.json())
      .then((json: { channels?: { provider: string; connected: boolean }[] }) => {
        setInstagramOn(Boolean(json.channels?.some((channel) => channel.provider === "instagram" && channel.connected)));
      })
      .catch(() => undefined);
  }, [slug]);

  useEffect(() => {
    if (!batch || step !== "generating") return;
    const timer = window.setInterval(() => void refresh(batch.id).catch(() => undefined), 3000);
    return () => window.clearInterval(timer);
  }, [batch?.id, step]);

  function unsaved() {
    const current = batchRef.current;
    return stepRef.current === "review" && Boolean(current?.items.some((item) => item.commerce && !item.saved));
  }

  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!unsaved()) return;
      event.preventDefault();
      event.returnValue = "";
    }
    function onClick(event: MouseEvent) {
      if (!unsaved() || leaveHref) return;
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href") || "";
      if (!href.startsWith("/") || href.includes("/product-studio")) return;
      event.preventDefault();
      event.stopPropagation();
      setLeaveHref(href);
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [leaveHref]);

  async function removePhoto(sessionId: string, imageId: string) {
    if (!batch) return;
    setError(null);
    setBatch((current) => {
      if (!current) return current;
      return {
        ...current,
        items: current.items.map((item) => {
          if (item.sessionId !== sessionId) return item;
          const images = item.images.filter((image) => image.id !== imageId);
          const removed = item.images.find((image) => image.id === imageId);
          if (removed?.isBaseline && images[0] && !images.some((image) => image.isBaseline)) images[0] = { ...images[0], isBaseline: true };
          return { ...item, images };
        }),
      };
    });
    try {
      await send(`/api/studio/${slug}/photos`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, imageId }) });
      await refresh(batch.id);
      setNotice({ kind: "success", message: "Photograph removed." });
    } catch (reason) {
      await refresh(batch.id).catch(() => undefined);
      setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "The photograph could not be removed" });
    }
  }

  async function makePrimary(sessionId: string, imageId: string) {
    if (!batch) return;
    setError(null);
    try {
      await send(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, imageId, baseline: true }) });
      await refresh(batch.id);
    } catch (reason) {
      setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "The primary photograph could not be changed" });
    }
  }

  async function addProduct() {
    if (!batch) return;
    await locks.run("add-product", async () => {
      setError(null);
      try {
        await send(`/api/studio/${slug}/batches`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ batchId: batch.id }) });
        await refresh(batch.id);
      } catch (reason) {
        setError(reason instanceof Error ? reason.message : "Could not add a product");
      }
    });
  }

  async function upload(sessionId: string, list: FileList | null, colourName = "Default") {
    if (!list?.length || !batch || busy) return;
    setBusy(sessionId);
    setError(null);
    const colour = colourName.trim() || "Default";
    try {
      const current = batch.items.find((item) => item.sessionId === sessionId);
      const used = current?.images.filter((image) => image.colourName.toLowerCase() === colour.toLowerCase()).length ?? 0;
      for (const file of [...list].slice(0, Math.max(0, MAX_PRODUCT_IMAGES - used))) {
        const compressed = await imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1500, useWebWorker: true, fileType: "image/webp" });
        try {
          const signed = await send<{ uploadUrl: string; key: string }>(`/api/studio/${slug}/photos`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId, contentType: compressed.type || "image/webp", colourName: colour }),
          });
          const put = await fetch(signed.uploadUrl, { method: "PUT", body: compressed, headers: { "Content-Type": compressed.type || "image/webp" } });
          if (!put.ok) throw new Error("direct");
          await send(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, key: signed.key, colourName: colour }) });
        } catch {
          const form = new FormData();
          form.set("file", compressed, "photo.webp");
          form.set("sessionId", sessionId);
          form.set("colourName", colour);
          await send(`/api/studio/${slug}/photos`, { method: "POST", body: form });
        }
      }
      await refresh(batch.id);
    } catch (reason) {
      setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "Save the photo as a JPEG and try again." });
    } finally {
      setBusy(null);
    }
  }

  function updateSeller(sessionId: string, patch: Partial<SellerInput>) {
    setBatch((current) => {
      if (!current) return current;
      return { ...current, items: current.items.map((entry) => (entry.sessionId === sessionId ? { ...entry, seller: { ...entry.seller, ...patch } } : entry)) };
    });
  }

  function updateVariations(sessionId: string, seller: SellerInput, variations: ColourVariation[]) {
    const duplicate = duplicateSizeMessage(variations);
    if (duplicate) setNotice({ kind: "warning", message: duplicate });
    updateSeller(sessionId, sellerFromVariations(seller, variations));
  }

  async function saveNotes(item: Item, seller: SellerInput) {
    await send(`/api/studio/${slug}/batches/${item.sessionId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(seller) });
  }

  async function generate() {
    if (!batch) return;
    await locks.run("generate", async () => {
      setError(null);
      try {
        for (const item of batch.items) {
          const duplicate = duplicateSizeMessage(item.seller.variations);
          if (duplicate) throw new Error(duplicate);
          await saveNotes(item, item.seller);
        }
        const key = locks.operationKey(`generate:${batch.id}`);
        await send(`/api/studio/${slug}/batches`, { method: "PUT", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ batchId: batch.id, idempotencyKey: key }) });
        setStep("generating");
        await refresh(batch.id);
        locks.clearKey(`generate:${batch.id}`);
      } catch (reason) {
        setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "Generation could not start" });
      }
    });
  }

  async function edit(item: Item, draft: CommerceDraft) {
    if (!item.jobId) return;
    const json = await send<{ draft: CommerceDraft }>(`/api/studio/${slug}/drafts`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "edit", jobId: item.jobId, draft }),
    });
    setBatch((current) => current && { ...current, items: current.items.map((entry) => entry.sessionId === item.sessionId ? { ...entry, commerce: json.draft } : entry) });
  }

  async function act(item: Item, body: Record<string, unknown>, lockName: string) {
    if (!batch) return;
    await locks.run(lockName, async () => {
      if (body.action === "save") {
        const flushed = await flushReview.current?.();
        if (body.publish && flushed && !stockIsSellable(flushed)) throw new Error("Enter a stock quantity above 0 before publishing.");
      }
      setCardNote((current) => ({ ...current, [item.sessionId]: undefined as never }));
      const key = locks.operationKey(lockName);
      try {
        const json = await send<{ draft?: CommerceDraft; batch?: Batch; instagram?: { skipped?: boolean; ok?: boolean; detail?: string }; error?: string }>(`/api/studio/${slug}/drafts`, {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": key },
          body: JSON.stringify({ ...body, idempotencyKey: key }),
        });
        if (json.batch) setBatch(json.batch);
        else if (json.draft) await refresh(batch.id);
        if (body.action === "save") {
          const results = (json as { results?: { channel: string; ok: boolean; detail: string }[] }).results ?? [];
          const failed = results.filter((result) => !result.ok);
          const message = results.length ? results.map((result) => `${result.channel}: ${result.ok ? result.detail : result.detail}`).join(" ") : body.channel === "draft" ? "Draft saved." : "Published.";
          setNotice({ kind: failed.length ? "error" : "success", message });
          setBatch((current) => current && { ...current, items: current.items.map((entry) => entry.sessionId === item.sessionId ? { ...entry, saved: true } : entry) });
          setOpen(null);
          locks.clearKey(lockName);
        } else if (body.action === "regenerate" || body.action === "retry") {
          setCardNote((current) => ({ ...current, [item.sessionId]: { kind: "success", message: "Updated." } }));
          locks.clearKey(lockName);
        } else if (body.action === "discard") {
          setNotice({ kind: "success", message: "Generated product removed." });
          setConfirmDelete(null);
          locks.clearKey(lockName);
        }
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : "That action could not be completed";
        setCardNote((current) => ({ ...current, [item.sessionId]: { kind: "error", message } }));
        setNotice({ kind: "error", message });
        if (body.action === "discard") void refresh(batch.id);
      }
    });
  }

  function needsVerify(draft: CommerceDraft | null) {
    return Boolean(draft && Object.values(draft.fields).some((value) => value === "verify"));
  }

  async function publishAll() {
    if (!batch) return;
    const items = batch.items.filter((item) => item.commerce && !item.saved && item.jobId && item.status === "completed");
    if (items.some((item) => needsVerify(item.commerce))) {
      setFlagged(true);
      setNotice({ kind: "error", message: "Review the products highlighted in red before publishing." });
      return;
    }
    for (const item of items) {
      await act(item, { action: "save", jobId: item.jobId, channel: "all", publish: true }, `publish:${item.sessionId}`);
    }
  }

  function openReview(sessionId: string) {
    setOpen(sessionId);
    window.setTimeout(() => cards.current[sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  if (!batch) return <p className="text-sm text-muted">{error || "Opening Product Studio…"}</p>;
  const ready = batch.items.every((item) => item.images.length > 0);
  const reviewItems = batch.items.filter((item) => !item.saved);

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Product Studio</h1>
        {step === "review" && batch.status === "ready" ? (
          <button type="button" className="h-11 rounded-full bg-ink px-4 text-sm text-[#07111f]" onClick={() => void publishAll()}>Publish all</button>
        ) : (
          <p className="text-xs text-muted">{step === "generating" ? `${batch.done} of ${batch.total}` : "Fashion and clothing"}</p>
        )}
      </div>
      {error ? <Toast kind="error" message={error} onClose={() => setError(null)} /> : null}
      {notice ? <Toast kind={notice.kind} message={notice.message} onClose={() => setNotice(null)} /> : null}
      {step === "generating" ? (
        <div className="space-y-2 rounded-2xl border border-line p-4">
          <p className="text-sm">Generating product details. You can leave this page.</p>
          <div className="h-2 overflow-hidden rounded-full bg-canvas">
            <div className="h-full bg-link" style={{ width: `${batch.total ? (batch.done / batch.total) * 100 : 0}%` }} />
          </div>
        </div>
      ) : null}
      {step === "products" ? (
        <div className="space-y-4">
          {batch.items.map((item, index) => (
            <article key={item.sessionId} className="space-y-3 rounded-2xl border border-line p-3">
              <p className="text-sm font-medium">Product {index + 1}</p>
              {item.images.length === 0 ? <div className="grid h-24 place-items-center rounded-xl border border-dashed border-line text-sm text-muted">Add upto 5 photographs</div> : null}
              <div className="flex gap-2 overflow-x-auto p-2">
                {item.images.map((image) => (
                  <div key={image.id} className="relative shrink-0 p-1.5">
                    <button type="button" className={`block h-20 w-20 overflow-hidden rounded-lg ${image.isBaseline ? "outline outline-2 outline-offset-2 outline-emerald-500" : ""}`} aria-label={image.isBaseline ? "Primary photograph" : "Make this the primary photograph"} onClick={() => void makePrimary(item.sessionId, image.id)}>
                      <img alt="" src={photoUrl(image.thumbKey)} className="h-20 w-20 object-cover" />
                    </button>
                    <button type="button" className="absolute right-0 top-0 grid h-11 w-11 place-items-center" aria-label="Remove photo" onClick={(event) => { event.stopPropagation(); void removePhoto(item.sessionId, image.id); }}>
                      <span className="grid h-6 w-6 place-items-center rounded-full bg-black/75 text-white"><X className="h-3.5 w-3.5" /></span>
                    </button>
                  </div>
                ))}
              </div>
              {busy === item.sessionId ? <p className="text-xs text-muted">Preparing photo…</p> : null}
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-line px-3 text-sm">
                  <Camera className="h-4 w-4" aria-hidden /> Camera
                  <input className="sr-only" type="file" accept="image/*" capture="environment" disabled={item.images.filter((image) => image.colourName.toLowerCase() === "default").length >= MAX_PRODUCT_IMAGES || busy === item.sessionId} onChange={(event) => { void upload(item.sessionId, event.target.files); event.target.value = ""; }} />
                </label>
                <label className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-line px-3 text-sm">
                  <ImagePlus className="h-4 w-4" aria-hidden /> Library
                  <input className="sr-only" type="file" accept="image/*" multiple disabled={item.images.filter((image) => image.colourName.toLowerCase() === "default").length >= MAX_PRODUCT_IMAGES || busy === item.sessionId} onChange={(event) => { void upload(item.sessionId, event.target.files); event.target.value = ""; }} />
                </label>
              </div>
            </article>
          ))}
          {batch.items.some((item) => item.images.length > 0) && batch.items.length < 20 ? (
            <button type="button" className="h-11 w-full rounded-full border border-line text-sm sm:w-auto sm:px-4" disabled={locks.busy("add-product")} onClick={() => void addProduct()}>Add product</button>
          ) : null}
        </div>
      ) : null}
      {step === "describe" ? (
        <div className="space-y-4">
          {batch.items.map((item, index) => {
            const primary = item.images.find((image) => image.isBaseline) ?? item.images[0];
            const sections = item.seller.variations.length > 0 ? item.seller.variations : [emptyVariation()];
            return (
              <article key={item.sessionId} className="space-y-3 rounded-2xl border border-line p-3">
                <div className="flex gap-3">
                  {primary ? <img alt="" src={photoUrl(primary.thumbKey)} className="h-16 w-16 rounded-lg object-cover" /> : null}
                  <p className="text-sm font-medium">Product {index + 1}</p>
                </div>
                <label className="block text-sm">
                  Notes for this product
                  <textarea className="mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2" rows={4} maxLength={1000} placeholder="A sentence or keywords, for example: oversized, 90s, slightly faded, size L, only 2 left, sale" value={item.seller.notes} onChange={(event) => updateSeller(item.sessionId, { notes: event.target.value })} />
                  <span className="flex items-center justify-between text-xs text-muted">
                    <button type="button" className="underline" onClick={() => updateSeller(item.sessionId, { notes: exampleNotes })}>Use example</button>
                    {item.seller.notes.length}/1000
                  </span>
                </label>
                <label className="block text-sm">
                  Price
                  <input inputMode="decimal" className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" value={item.seller.priceKes ?? ""} onChange={(event) => updateSeller(item.sessionId, { priceKes: event.target.value ? Number(event.target.value) : null })} />
                </label>
                <VariationEditor sections={sections} onChange={(variations) => updateVariations(item.sessionId, item.seller, variations)} />
              </article>
            );
          })}
        </div>
      ) : null}
      {step === "review" ? (
        <div className="space-y-3">
          {reviewItems.length === 0 ? <p className="text-sm text-muted">Saved products are in Products.</p> : null}
          {reviewItems.map((item) => {
            const draft = item.commerce;
            const expanded = open === item.sessionId;
            return (
              <article key={item.sessionId} ref={(node) => { cards.current[item.sessionId] = node; }} aria-invalid={flagged && needsVerify(draft)} className={`min-w-0 scroll-mt-24 rounded-2xl border p-3 ${flagged && needsVerify(draft) ? "border-sale" : "border-line"}`}>
                <div className="flex gap-3">
                  <div className="flex shrink-0 gap-1">
                    {item.images.slice(0, 3).map((image) => (
                      <img key={image.id} alt="" src={photoUrl(image.thumbKey)} className={`h-14 w-14 rounded-lg object-cover ${image.isBaseline ? "outline outline-2 outline-offset-2 outline-emerald-500" : ""}`} />
                    ))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{draft?.name || "Needs another try"}</p>
                    <p className="truncate text-xs text-muted">{draft?.subtitle || item.error}</p>
                    {draft?.priceKes ? <p className="text-sm">KES {draft.priceKes.toLocaleString("en-KE")}</p> : null}
                  </div>
                  <button type="button" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line text-sale" aria-label="Delete product" onClick={() => setConfirmDelete(item)}><Trash2 className="h-4 w-4" /></button>
                  {draft ? <button type="button" className="h-11 shrink-0 rounded-full border border-line px-3 text-sm" onClick={() => openReview(expanded ? "" : item.sessionId)}>{expanded ? "Hide" : "Review"}</button> : <button type="button" className="h-11 shrink-0 rounded-full border border-line px-3 text-sm" disabled={locks.busy(`retry:${item.sessionId}`)} onClick={() => void act(item, { action: "retry", sessionId: item.sessionId }, `retry:${item.sessionId}`)}>{locks.busy(`retry:${item.sessionId}`) ? "Checking…" : "Regenerate"}</button>}
                </div>
                {expanded && draft ? (
                  <div className="mt-3 space-y-3">
                    <ReviewFields
                      draft={draft}
                      catalogue={batch?.catalogue ?? []}
                      images={item.images}
                      busy={busy === item.sessionId}
                      onChange={(next) => edit(item, next)}
                      onApprove={() => void act(item, { action: "approve", jobId: item.jobId, key: "priceKes" }, `approve:${item.sessionId}:price`)}
                      onUpload={(colour, files) => upload(item.sessionId, files, colour)}
                      onRemovePhoto={(imageId) => removePhoto(item.sessionId, imageId)}
                      onBindFlush={(flush) => { flushReview.current = flush; }}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" disabled={locks.busy(`save:${item.sessionId}`)} className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => void act(item, { action: "save", jobId: item.jobId, channel: "draft", publish: false }, `save:${item.sessionId}`)}>{locks.busy(`save:${item.sessionId}`) ? "Saving…" : "Save draft"}</button>
                      <details className="relative">
                        <summary className="grid h-11 cursor-pointer list-none place-items-center rounded-full border border-line px-3 text-sm"><RefreshCw className={`h-4 w-4 ${locks.pending?.startsWith(`regen:${item.sessionId}`) ? "animate-spin" : ""}`} /> <span className="sr-only">Regenerate</span></summary>
                        <div className="absolute right-0 z-30 mt-1 w-56 rounded-lg border border-line bg-canvas p-1 text-sm shadow">
                          {[
                            ["all", "Regenerate everything", []],
                            ["name", "Regenerate product title", []],
                            ["subtitle", "Regenerate short description", []],
                            ["description", "Regenerate full description", []],
                            ["selected", "Regenerate selected fields", ["name", "subtitle", "description"]],
                          ].map(([scope, label, keys]) => {
                            const lockName = `regen:${item.sessionId}:${scope}`;
                            return (
                              <button key={String(scope)} type="button" disabled={locks.busy(lockName)} className="block w-full rounded px-2 py-2 text-left disabled:opacity-50" onClick={() => void act(item, { action: "regenerate", sessionId: item.sessionId, scope, keys }, lockName)}>
                                {locks.busy(lockName) ? "Working…" : label}
                              </button>
                            );
                          })}
                        </div>
                      </details>
                      <button type="button" className="h-11 rounded-full border border-line px-3 text-sm" onClick={() => {
                        const primary = item.images.find((image) => image.isBaseline) ?? item.images[0];
                        setPreview({ draft, image: primary ? photoUrl(primary.thumbKey) : null });
                      }}>Preview</button>
                      <details className="relative">
                        <summary className="grid h-11 cursor-pointer list-none place-items-center rounded-full bg-ink px-4 text-sm text-[#07111f]">Publish</summary>
                        <div className="absolute right-0 z-30 mt-1 w-44 rounded-lg border border-line bg-canvas p-1 text-sm shadow">
                          <button type="button" className="block w-full rounded px-2 py-2 text-left" onClick={() => void act(item, { action: "save", jobId: item.jobId, channel: "website", publish: true }, `publish:${item.sessionId}`)}>Shop</button>
                          {instagramOn ? <button type="button" className="block w-full rounded px-2 py-2 text-left" onClick={() => void act(item, { action: "save", jobId: item.jobId, channel: "instagram", publish: true }, `publish:${item.sessionId}`)}>Instagram</button> : null}
                          <button type="button" className="block w-full rounded px-2 py-2 text-left" onClick={() => void act(item, { action: "save", jobId: item.jobId, channel: "all", publish: true }, `publish:${item.sessionId}`)}>All</button>
                        </div>
                      </details>
                    </div>
                    {cardNote[item.sessionId] ? <Toast kind={cardNote[item.sessionId].kind} message={cardNote[item.sessionId].message} /> : null}
                  </div>
                ) : null}
              </article>
            );
          })}
        </div>
      ) : null}
      {step === "products" || step === "describe" ? (
        <div className="lg:sticky lg:bottom-4">
          {step === "products" ? (
            <button type="button" disabled={!ready} className="h-12 w-full rounded-full bg-ink text-sm text-[#07111f] disabled:opacity-40" onClick={() => setStep("describe")}>Continue</button>
          ) : (
            <button type="button" disabled={locks.busy("generate")} className="h-12 w-full rounded-full bg-ink text-sm text-[#07111f] disabled:opacity-40" onClick={() => void generate()}>{locks.busy("generate") ? "Starting…" : "Generate"}</button>
          )}
        </div>
      ) : null}
      {preview ? (
        <div className="fixed inset-0 z-40 grid place-items-end bg-black/50 sm:place-items-center" onClick={() => setPreview(null)}>
          <div className="relative max-h-[80dvh] w-full max-w-md overflow-auto rounded-t-2xl bg-canvas p-4 sm:rounded-2xl" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="absolute right-2 top-2 grid h-11 w-11 place-items-center" onClick={() => setPreview(null)} aria-label="Close"><X className="h-4 w-4" /></button>
            {preview.image ? <img alt="" src={preview.image} className="mb-3 aspect-[4/5] w-full rounded-xl object-cover" /> : null}
            <h2 className="text-lg font-semibold" aria-invalid={preview.draft.fields.name === "verify"}>{preview.draft.name}</h2>
            <p className="text-sm text-muted" aria-invalid={preview.draft.fields.subtitle === "verify"}>{preview.draft.subtitle}</p>
            <p className="mt-3 text-sm" aria-invalid={preview.draft.fields.description === "verify"}>{preview.draft.description}</p>
            <p className="mt-3 text-sm font-medium" aria-invalid={preview.draft.fields.priceKes === "verify"}>KES {preview.draft.priceKes?.toLocaleString("en-KE")}</p>
          </div>
        </div>
      ) : null}
      {confirmDelete ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-canvas p-4">
            <h2 className="text-base font-semibold">Delete generated product</h2>
            <p className="mt-2 text-sm">Delete {confirmDelete.commerce?.name || "this generated product"}? A saved catalogue copy is deleted too.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button type="button" className="h-11 rounded-full bg-sale px-4 text-sm text-white" onClick={() => {
                const target = confirmDelete;
                setBatch((current) => current && { ...current, items: current.items.filter((entry) => entry.sessionId !== target.sessionId) });
                setConfirmDelete(null);
                void act(target, { action: "discard", batchId: batch.id, sessionId: target.sessionId }, `discard:${target.sessionId}`);
              }}>Delete</button>
            </div>
          </div>
        </div>
      ) : null}
      {leaveHref ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-canvas p-4">
            <h2 className="text-base font-semibold">Leave Product Studio?</h2>
            <p className="mt-2 text-sm">You have unsaved generated products. Leaving Product Studio may cause you to lose these products. Are you sure you want to leave?</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => setLeaveHref(null)}>Stay in Product Studio</button>
              <a className="inline-flex h-11 items-center rounded-full bg-ink px-4 text-sm text-[#07111f]" href={leaveHref}>Leave without saving</a>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
