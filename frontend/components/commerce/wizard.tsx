"use client";

import imageCompression from "browser-image-compression";
import { Camera, ImagePlus, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { Toast } from "@/components/commerce/toast";
import { VariationEditor } from "@/components/commerce/variations";
import { useActionLocks } from "@/lib/commerce/lock";
import { draftNeedsAttention, duplicateSizeMessage, emptyVariation, generatedBadge, sellerFromVariations, stockMatrix, type CommerceDraft, type ColourVariation, type FieldSource, type SellerInput } from "@/lib/commerce/draft";

type ImageRow = { id: string; thumbKey: string; isBaseline: boolean };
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

const badge: Record<FieldSource, string> = {
  generated: "Generated",
  provided: "Provided",
  verify: "Verify",
  missing: "Missing",
  approved: "",
  edited: "Edited",
  defaulted: "",
};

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
  const [preview, setPreview] = useState<CommerceDraft | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error" | "warning"; message: string } | null>(null);
  const [cardNote, setCardNote] = useState<Record<string, { kind: "success" | "error"; message: string }>>({});
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Item | null>(null);
  const cards = useRef<Record<string, HTMLElement | null>>({});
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

  async function upload(sessionId: string, list: FileList | null) {
    if (!list?.length || !batch || busy) return;
    setBusy(sessionId);
    setError(null);
    try {
      for (const file of [...list].slice(0, 5)) {
        const compressed = await imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1500, useWebWorker: true, fileType: "image/webp" });
        try {
          const signed = await send<{ uploadUrl: string; key: string }>(`/api/studio/${slug}/photos`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId, contentType: compressed.type || "image/webp" }),
          });
          const put = await fetch(signed.uploadUrl, { method: "PUT", body: compressed, headers: { "Content-Type": compressed.type || "image/webp" } });
          if (!put.ok) throw new Error("direct");
          await send(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, key: signed.key, colourName: "Default" }) });
        } catch {
          const form = new FormData();
          form.set("file", compressed, "photo.webp");
          form.set("sessionId", sessionId);
          form.set("colourName", "Default");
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

  function touch(draft: CommerceDraft, key: string, patch: Partial<CommerceDraft>): CommerceDraft {
    return { ...draft, ...patch, fields: { ...draft.fields, [key]: "edited" } };
  }

  async function act(item: Item, body: Record<string, unknown>, lockName: string) {
    if (!batch) return;
    await locks.run(lockName, async () => {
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
        if (json.instagram && !json.instagram.skipped && json.instagram.ok === false) {
          setCardNote((current) => ({ ...current, [item.sessionId]: { kind: "error", message: json.instagram?.detail || "Instagram did not publish. The website copy was saved." } }));
        } else if (body.action === "save") {
          const message = body.publish ? "Published." : "Draft saved.";
          setCardNote((current) => ({ ...current, [item.sessionId]: { kind: "success", message } }));
          setNotice({ kind: "success", message });
          if (!body.publish) setOpen(null);
          locks.clearKey(lockName);
        } else if (body.action === "regenerate") {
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
      }
    });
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
        <p className="text-xs text-muted">{step === "generating" ? `${batch.done} of ${batch.total}` : "Fashion and clothing"}</p>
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
              {item.images.length === 0 ? <div className="grid h-24 place-items-center rounded-xl border border-dashed border-line text-sm text-muted">Add a photograph</div> : null}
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
                  <input className="sr-only" type="file" accept="image/*" capture="environment" disabled={item.images.length >= 5 || busy === item.sessionId} onChange={(event) => { void upload(item.sessionId, event.target.files); event.target.value = ""; }} />
                </label>
                <label className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-line px-3 text-sm">
                  <ImagePlus className="h-4 w-4" aria-hidden /> Library
                  <input className="sr-only" type="file" accept="image/*" multiple disabled={item.images.length >= 5 || busy === item.sessionId} onChange={(event) => { void upload(item.sessionId, event.target.files); event.target.value = ""; }} />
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
              <article key={item.sessionId} ref={(node) => { cards.current[item.sessionId] = node; }} className="min-w-0 scroll-mt-24 rounded-2xl border border-line p-3">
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
                  {draft ? <button type="button" className="h-11 shrink-0 rounded-full border border-line px-3 text-sm" onClick={() => openReview(expanded ? "" : item.sessionId)}>{expanded ? "Hide" : "Review"}</button> : null}
                </div>
                {expanded && draft ? (
                  <div className="mt-3 space-y-3">
                    <ReviewFields
                      draft={draft}
                      catalogue={batch?.catalogue ?? []}
                      onChange={(next) => void edit(item, next)}
                      onApprove={() => void act(item, { action: "approve", jobId: item.jobId, key: "priceKes" }, `approve:${item.sessionId}:price`)}
                    />
                    <div className="flex flex-wrap items-center gap-2">
                      <button type="button" disabled={locks.busy(`save:${item.sessionId}`)} className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => void act(item, { action: "save", jobId: item.jobId, publish: false, instagram: false }, `save:${item.sessionId}`)}>{locks.busy(`save:${item.sessionId}`) ? "Saving…" : "Save draft"}</button>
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
                      <button type="button" className="h-11 rounded-full border border-line px-3 text-sm" onClick={() => setPreview(draft)}>Preview</button>
                      <button type="button" disabled={locks.busy(`publish:${item.sessionId}`) || draftNeedsAttention(draft)} className="h-11 rounded-full bg-ink px-4 text-sm text-[#07111f] disabled:opacity-40" onClick={() => void act(item, { action: "save", jobId: item.jobId, publish: true, instagram: true }, `publish:${item.sessionId}`)}>{locks.busy(`publish:${item.sessionId}`) ? "Publishing…" : "Publish"}</button>
                    </div>
                    {cardNote[item.sessionId] ? <Toast kind={cardNote[item.sessionId].kind} message={cardNote[item.sessionId].message} /> : null}
                    <button type="button" className="inline-flex h-11 items-center gap-2 text-sm text-sale" onClick={() => setConfirmDelete(item)}>
                      <Trash2 className="h-4 w-4" /> Delete generated product
                    </button>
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
          <div className="max-h-[80dvh] w-full max-w-md overflow-auto rounded-t-2xl bg-canvas p-4 sm:rounded-2xl" onClick={(event) => event.stopPropagation()}>
            <button type="button" className="float-right grid h-11 w-11 place-items-center" onClick={() => setPreview(null)} aria-label="Close"><X className="h-4 w-4" /></button>
            <h2 className="text-lg font-semibold">{preview.name}</h2>
            <p className="text-sm text-muted">{preview.subtitle}</p>
            <p className="mt-3 text-sm">{preview.description}</p>
            <p className="mt-3 text-sm font-medium">KES {preview.priceKes?.toLocaleString("en-KE")}</p>
          </div>
        </div>
      ) : null}
      {confirmDelete ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-canvas p-4">
            <h2 className="text-base font-semibold">Delete generated product</h2>
            <p className="mt-2 text-sm">Delete {confirmDelete.commerce?.name || "this generated product"}? This does not remove a product that is already in the catalogue.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button type="button" className="h-11 rounded-full bg-sale px-4 text-sm text-white" onClick={() => void act(confirmDelete, { action: "discard", batchId: batch.id, sessionId: confirmDelete.sessionId }, `discard:${confirmDelete.sessionId}`)}>Delete</button>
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

function ReviewFields({ draft, catalogue, onChange, onApprove }: { draft: CommerceDraft; catalogue: Catalogue[]; onChange: (draft: CommerceDraft) => void; onApprove: () => void }) {
  function set(patch: Partial<CommerceDraft>, key: string) {
    onChange({ ...draft, ...patch, fields: { ...draft.fields, [key]: "edited" } });
  }
  const colours = draft.colours.length > 0 ? draft.colours : [{ name: "", hex: "#111111" }];
  const sizes = draft.sizes.length > 0 ? draft.sizes : [""];
  const departments = draft.departments.length > 0 ? draft.departments : [{ department: catalogue[0]?.slug ?? "", category: "" }];
  const stock = stockMatrix(draft.colours, draft.sizes, draft.stock);
  return (
    <>
      <Field label="Name" value={draft.name} source={draft.fields.name} onChange={(name) => set({ name }, "name")} />
      <Field label="Subtitle" value={draft.subtitle} source={draft.fields.subtitle} onChange={(subtitle) => set({ subtitle }, "subtitle")} />
      <Field label="Price in KES" value={draft.priceKes ? String(draft.priceKes) : ""} source={draft.fields.priceKes} onChange={(value) => set({ priceKes: Number(value) || null }, "priceKes")} onApprove={onApprove} />
      <Field label="Compare-at price in KES" value={draft.compareAtKes ? String(draft.compareAtKes) : ""} source={draft.fields.compareAtKes} onChange={(value) => set({ compareAtKes: Number(value) || null }, "compareAtKes")} />
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={Boolean(draft.membersOnly)} onChange={(event) => set({ membersOnly: event.target.checked }, "membersOnly")} />
        Members only
      </label>
      <p className="text-sm text-muted">Members pay the set price. Everyone else pays the compare-at price.</p>
      <Field label="Badge" value={draft.badge} source={draft.fields.badge} onChange={(badgeText) => set({ badge: badgeText }, "badge")} />
      <label className="block text-sm">
        Gender
        <select className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" value={draft.gender} onChange={(event) => set({ gender: event.target.value as CommerceDraft["gender"] }, "gender")}>
          <option value="men">Men</option>
          <option value="women">Women</option>
          <option value="unisex">Unisex</option>
        </select>
      </label>
      <label className="flex items-center gap-2 text-sm">
        <input type="checkbox" checked={draft.kids} onChange={(event) => set({ kids: event.target.checked }, "kids")} />
        Kids product
      </label>
      <Field label="Description" value={draft.description} source={draft.fields.description} multiline onChange={(description) => set({ description }, "description")} />
      <Field label="Tags" value={(draft.tags ?? []).join(", ")} source={draft.fields.tags} onChange={(value) => set({ tags: value.split(",").map((tag) => tag.trim()).filter(Boolean) }, "tags")} />
      <div>
        <p className="text-sm font-medium">Departments <SourceMark source={draft.fields.departments} value={draft.departments.map((entry) => entry.department).join(" ")} /></p>
        {departments.map((entry, index) => {
          const choices = catalogue.find((department) => department.slug === entry.department)?.categories ?? [];
          return (
            <div key={`department-${index}`} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <select className="h-11 rounded-lg border border-line bg-transparent px-2 text-sm" value={entry.department} onChange={(event) => {
                const department = event.target.value;
                const names = catalogue.find((item) => item.slug === department)?.categories ?? [];
                const next = departments.map((item, itemIndex) => itemIndex === index ? { department, category: names.includes(entry.category) ? entry.category : names[0] ?? "" } : item);
                set({ departments: next.filter((item) => item.department) }, "departments");
              }}>
                {catalogue.map((department) => <option key={department.slug} value={department.slug}>{department.name}</option>)}
                {entry.department && !catalogue.some((department) => department.slug === entry.department) ? <option value={entry.department}>{entry.department}</option> : null}
              </select>
              <select className="h-11 rounded-lg border border-line bg-transparent px-2 text-sm" value={entry.category} onChange={(event) => set({ departments: departments.map((item, itemIndex) => itemIndex === index ? { ...item, category: event.target.value } : item) }, "departments")}>
                {choices.map((category) => <option key={category} value={category}>{category}</option>)}
                {entry.category && !choices.includes(entry.category) ? <option value={entry.category}>{entry.category}</option> : null}
              </select>
              <button type="button" className="text-sm underline" onClick={() => set({ departments: departments.filter((_, item) => item !== index) }, "departments")}>Remove</button>
            </div>
          );
        })}
        <button type="button" className="mt-2 text-sm underline" onClick={() => {
          const department = catalogue[0]?.slug ?? "";
          const category = catalogue[0]?.categories[0] ?? "";
          set({ departments: [...draft.departments, { department, category }] }, "departments");
        }}>Add department</button>
      </div>
      <div>
        <p className="text-sm font-medium">Colours <SourceMark source={draft.fields.colours} value={draft.colours.map((colour) => colour.name).join(" ")} /></p>
        {colours.map((colour, index) => (
          <div key={`colour-${index}`} className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
            <input className="h-11 rounded-lg border border-line bg-transparent px-2 text-sm" value={colour.name} onChange={(event) => {
              const next = colours.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item);
              set({ colours: next.filter((item) => item.name.trim()), stock: stockMatrix(next, sizes, draft.stock) }, "colours");
            }} />
            <input type="color" aria-label="Colour" className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-transparent p-1" value={/^#[0-9a-fA-F]{6}$/.test(colour.hex) ? colour.hex : "#111111"} onChange={(event) => set({ colours: colours.map((item, itemIndex) => itemIndex === index ? { ...item, hex: event.target.value } : item) }, "colours")} />
            <button type="button" className="text-sm underline" onClick={() => {
              const next = colours.filter((_, item) => item !== index);
              set({ colours: next.filter((item) => item.name.trim()), stock: stockMatrix(next, sizes, draft.stock) }, "colours");
            }}>Remove</button>
          </div>
        ))}
        <button type="button" className="mt-2 text-sm underline" onClick={() => set({ colours: [...colours, { name: "", hex: "#111111" }] }, "colours")}>Add colour</button>
      </div>
      <div>
        <p className="text-sm font-medium">Sizes <SourceMark source={draft.fields.sizes} value={draft.sizes.join(" ")} /></p>
        {sizes.map((size, index) => (
          <div key={`size-${index}`} className="mt-2 flex flex-wrap items-center gap-2">
            <input className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-2 text-sm" value={size} onChange={(event) => {
              const next = sizes.map((item, itemIndex) => itemIndex === index ? event.target.value : item);
              set({ sizes: next.map((item) => item.trim()).filter(Boolean), stock: stockMatrix(colours, next, draft.stock) }, "sizes");
            }} />
            <button type="button" className="text-sm underline" onClick={() => {
              const next = sizes.filter((_, item) => item !== index);
              set({ sizes: next.map((item) => item.trim()).filter(Boolean), stock: stockMatrix(colours, next, draft.stock) }, "sizes");
            }}>Remove</button>
          </div>
        ))}
        <button type="button" className="mt-2 text-sm underline" onClick={() => set({ sizes: [...sizes, ""] }, "sizes")}>Add size</button>
      </div>
      <div>
        <p className="text-sm font-medium">Stock by colour and size <SourceMark source={draft.fields.stock} value={stock.map((row) => String(row.quantity)).join(" ")} /></p>
        <p className="mt-1 text-xs text-muted">Available to sell for that colour and size.</p>
        {stock.map((row) => (
          <div key={`${row.colorName}|${row.sizeLabel}`} className="mt-2 grid grid-cols-1 items-center gap-2 text-sm sm:grid-cols-[minmax(0,1fr)_6rem]">
            <span>{[row.colorName, row.sizeLabel].filter(Boolean).join(" / ") || "Default"}</span>
            <input type="number" min={0} className="h-11 rounded-lg border border-line bg-transparent px-2" value={row.quantity} onChange={(event) => {
              const quantity = Math.max(0, Math.floor(Number(event.target.value) || 0));
              set({ stock: stock.map((entry) => entry.colorName === row.colorName && entry.sizeLabel === row.sizeLabel ? { ...entry, quantity } : entry) }, "stock");
            }} />
          </div>
        ))}
      </div>
      {["priceKes", "sizes", "colours", "stock"].some((key) => draft.fields[key] === "verify") ? (
        <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => {
          const fields = { ...draft.fields };
          for (const key of ["priceKes", "sizes", "colours", "stock"]) if (fields[key] === "verify") fields[key] = "approved";
          onChange({ ...draft, fields });
        }}>Approve suggested price, colour, size, and stock</button>
      ) : null}
    </>
  );
}

function SourceMark({ source, value }: { source?: FieldSource; value: string }) {
  if (generatedBadge(source, value)) return <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] text-muted">Generated</span>;
  if (source === "provided" || source === "edited") return <span className="rounded-full bg-canvas px-2 py-0.5 text-[11px] text-muted">{source === "edited" ? "Edited" : "Provided"}</span>;
  return null;
}

function Field({ label, value, source, onChange, onApprove, multiline }: { label: string; value: string; source?: FieldSource; onChange: (value: string) => void; onApprove?: () => void; multiline?: boolean }) {
  const generated = generatedBadge(source, value);
  const text = generated ? "Generated" : source === "verify" || source === "missing" || source === "provided" || source === "edited" ? badge[source] : "";
  return (
    <label className="block text-sm">
      <span className="flex items-center justify-between gap-2">
        {label}
        {text ? <span className={`rounded-full px-2 py-0.5 text-[11px] ${source === "verify" || source === "missing" ? "bg-sale/15 text-sale" : "bg-canvas text-muted"}`}>{text}</span> : null}
      </span>
      {multiline ? <textarea className="mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2" rows={4} value={value} onChange={(event) => onChange(event.target.value)} /> : <input className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" value={value} onChange={(event) => onChange(event.target.value)} />}
      {source === "verify" && onApprove ? <button type="button" className="mt-2 h-11 rounded-full border border-line px-4 text-sm" onClick={onApprove}>Approve</button> : null}
    </label>
  );
}
