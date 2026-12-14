"use client";

import imageCompression from "browser-image-compression";
import { Camera, ImagePlus, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { publishValidationFields, publishValidationMessage, ReviewFields } from "@/components/commerce/review-fields";
import { Toast } from "@/components/commerce/toast";
import { VariationEditor } from "@/components/commerce/variations";
import { useActionLocks } from "@/lib/commerce/lock";
import { duplicateSizeMessage, emptyVariation, sellerFromVariations, type CommerceDraft, type ColourVariation, type SellerInput } from "@/lib/commerce/draft";
import { variantLabels } from "@/lib/industries";
import { formatMoney } from "@/lib/money";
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

function exampleNotesFor(industry: string) {
  if (industry === "beauty-cosmetics") return "Matte lipstick, warm rose, 4 ml, KES 1,800. Comfortable on the lips, one coat covers.";
  if (industry === "furniture-hardware") return "Oak side table, natural finish, 45 cm wide, KES 12,000. One drawer, stands beside a sofa.";
  if (industry === "general-merchandise") return "Stainless steel bottle, 750 ml, silver, KES 2,400. Keeps drinks cold, leak-proof lid.";
  if (industry === "electronics-gadgets") return "Wireless earbuds, black, KES 3,500. Charging case included, about 6 hours of playback.";
  return "Washed linen shirt, pale blue, relaxed fit, sizes S M L, KES 4,500. Soft collar, button front, everyday wear.";
}

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const json = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(json.error || "Request failed");
  return json;
}

function photoUrl(key: string) {
  return `/api/admin/ai-studio/uploads/file?key=${encodeURIComponent(key)}`;
}

export function ProductWizard({ slug, initialBatch, memberPrices = true, storePrompt = "", currency = "KES", industry = "apparel" }: { slug: string; initialBatch?: string; memberPrices?: boolean; storePrompt?: string; currency?: string; industry?: string }) {
  const [batch, setBatch] = useState<Batch | null>(null);
  const [step, setStep] = useState<"products" | "describe" | "generating" | "review">("products");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<string | null>(null);
  const [waiting, setWaiting] = useState<Record<string, boolean>>({});
  const [priceText, setPriceText] = useState<Record<string, string>>({});
  const [publishQueue, setPublishQueue] = useState<string[]>([]);
  const uploadQueue = useRef<{ sessionId: string; files: File[]; colour: string }[]>([]);
  const uploadRunning = useRef(false);
  const [open, setOpen] = useState<string | null>(null);
  const [preview, setPreview] = useState<{ draft: CommerceDraft; image: string | null } | null>(null);
  const [notice, setNotice] = useState<{ kind: "success" | "error" | "warning"; message: string } | null>(null);
  const [cardNote, setCardNote] = useState<Record<string, { kind: "success" | "error"; message: string }>>({});
  const [leaveHref, setLeaveHref] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState<Item | null>(null);
  const [publishValidationIds, setPublishValidationIds] = useState<Set<string>>(() => new Set());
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
        if (stop) return;
        const json = await send<{ batch: Batch }>(`/api/studio/${slug}/batches/${created.id}`);
        let next = json.batch;
        if (next.status === "pending") next = await dropEmptyExtraProducts(next);
        if (stop) return;
        setBatch(next);
        if (next.status === "ready") setStep("review");
        else if (next.status === "running") setStep("generating");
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
    const stage = stepRef.current;
    return (stage === "review" || stage === "generating") && Boolean(current?.items.some((item) => !item.saved));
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

  async function dropEmptyExtraProducts(current: Batch) {
    const extras = current.items.slice(1).filter((item) => item.images.length === 0);
    if (!extras.length) return current;
    let latest = current;
    for (const item of extras) {
      const json = await send<{ batch: Batch }>(`/api/studio/${slug}/drafts`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ action: "discard", batchId: current.id, sessionId: item.sessionId }),
      });
      if (json.batch) latest = json.batch;
    }
    return latest;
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

  async function removeProduct(item: Item) {
    if (!batch) return;
    const index = batch.items.findIndex((entry) => entry.sessionId === item.sessionId);
    if (index <= 0) return;
    await locks.run(`remove-product:${item.sessionId}`, async () => {
      setError(null);
      setBatch((current) => current && { ...current, items: current.items.filter((entry) => entry.sessionId !== item.sessionId) });
      try {
        const json = await send<{ batch: Batch }>(`/api/studio/${slug}/drafts`, {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify({ action: "discard", batchId: batch.id, sessionId: item.sessionId }),
        });
        if (json.batch) setBatch(json.batch);
      } catch (reason) {
        await refresh(batch.id).catch(() => undefined);
        setError(reason instanceof Error ? reason.message : "The product could not be removed");
      }
    });
  }

  async function upload(sessionId: string, list: FileList | null, colourName = "Default") {
    if (!list?.length || !batch) return;
    uploadQueue.current.push({ sessionId, files: [...list], colour: colourName.trim() || "Default" });
    setWaiting((current) => ({ ...current, [sessionId]: true }));
    void drainUploads();
  }

  async function drainUploads() {
    if (uploadRunning.current || !batch) return;
    uploadRunning.current = true;
    while (uploadQueue.current.length) {
      const job = uploadQueue.current.shift();
      if (!job) break;
      setWaiting((current) => {
        const next = { ...current };
        delete next[job.sessionId];
        return next;
      });
      setBusy(job.sessionId);
      setError(null);
      const colour = job.colour;
      try {
      const current = batch.items.find((item) => item.sessionId === job.sessionId);
      const used = current?.images.filter((image) => image.colourName.toLowerCase() === colour.toLowerCase()).length ?? 0;
      for (const file of job.files.slice(0, Math.max(0, MAX_PRODUCT_IMAGES - used))) {
        const compressed = await imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1500, useWebWorker: true, fileType: "image/webp" });
        try {
          const signed = await send<{ uploadUrl: string; key: string }>(`/api/studio/${slug}/photos`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId: job.sessionId, contentType: compressed.type || "image/webp", colourName: colour }),
          });
          const put = await fetch(signed.uploadUrl, { method: "PUT", body: compressed, headers: { "Content-Type": compressed.type || "image/webp" } });
          if (!put.ok) throw new Error("direct");
          await send(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId: job.sessionId, key: signed.key, colourName: colour }) });
        } catch {
          const form = new FormData();
          form.set("file", compressed, "photo.webp");
          form.set("sessionId", job.sessionId);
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
    uploadRunning.current = false;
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
      setCardNote((current) => ({ ...current, [item.sessionId]: undefined as never }));
      const key = locks.operationKey(lockName);
      try {
        if (body.action === "save" && body.publish) {
          setPublishValidationIds((current) => new Set(current).add(item.sessionId));
          const flushed = open === item.sessionId ? await flushReview.current?.() : undefined;
          const currentDraft = flushed ?? item.commerce;
          if (!currentDraft) throw new Error("Review this product before publishing.");
          const invalid = publishValidationFields(currentDraft, industry);
          if (invalid.size > 0) {
            setOpen(item.sessionId);
            window.setTimeout(() => cards.current[item.sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
            throw new Error(publishValidationMessage(invalid));
          }
        } else if (body.action === "save") {
          await (open === item.sessionId ? flushReview.current?.() : undefined);
        }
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

  async function publishAll() {
    if (!batch) return;
    const items = batch.items.filter((item) => item.commerce && !item.saved && item.jobId && item.status === "completed" && !item.error);
    const flushed = open ? await flushReview.current?.().catch((reason: unknown) => {
      setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "The product changes could not be checked" });
      return undefined;
    }) : undefined;
    const invalidItems = items.flatMap((item) => {
      const currentDraft = item.sessionId === open && flushed ? flushed : item.commerce;
      if (!currentDraft) return [];
      const invalid = publishValidationFields(currentDraft, industry);
      return invalid.size > 0 ? [{ item, invalid }] : [];
    });
    if (invalidItems.length > 0) {
      const ids = invalidItems.map(({ item }) => item.sessionId);
      setPublishValidationIds((current) => new Set([...current, ...ids]));
      setCardNote((current) => ({
        ...current,
        ...Object.fromEntries(invalidItems.map(({ item, invalid }) => [item.sessionId, { kind: "error" as const, message: publishValidationMessage(invalid) }])),
      }));
      setNotice({ kind: "error", message: `Fix the highlighted fields in ${invalidItems.length === 1 ? "1 product" : `${invalidItems.length} products`} before publishing all.` });
      openReview(ids[0]);
      return;
    }
    setPublishQueue(items.map((item) => item.sessionId));
    for (const item of items) {
      setPublishQueue((current) => current.filter((id) => id !== item.sessionId));
      await act(item, { action: "save", jobId: item.jobId, channel: "all", publish: true }, `publish:${item.sessionId}`);
    }
    setPublishQueue([]);
  }

  async function saveAllDrafts() {
    if (!batch) return;
    const href = leaveHref;
    setError(null);
    try {
      for (const item of batch.items) {
        if (item.saved) continue;
        if (item.jobId && item.commerce) {
          await send(`/api/studio/${slug}/drafts`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "save", jobId: item.jobId, channel: "draft", publish: false }),
          });
        } else {
          await send(`/api/studio/${slug}/drafts`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ action: "keep", sessionId: item.sessionId, jobId: item.jobId }),
          });
        }
      }
      if (href) window.location.href = href;
    } catch (reason) {
      setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "The drafts could not be saved" });
    }
  }

  function openReview(sessionId: string) {
    setOpen(sessionId);
    window.setTimeout(() => cards.current[sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  if (!batch) return <p className="text-sm text-muted">{error || "Opening Product Studio…"}</p>;
  const ready = batch.items.every((item) => item.images.length > 0);
  const reviewItems = batch.items.filter((item) => !item.saved);
  const exampleNotes = exampleNotesFor(industry);
  const labels = variantLabels(industry);
  const reached = step === "products" ? 0 : step === "describe" ? 1 : step === "generating" ? 1 : 2;
  const tabs = [
    ["products", "Upload products"],
    ["describe", "Describe"],
    ["review", "Review"],
  ] as const;

  return (
    <div className="space-y-4 pb-8">
      <div className="flex items-center justify-between gap-3">
        <h1 className="text-lg font-semibold">Product Studio</h1>
        {step === "review" && batch.status === "ready" ? (
          <button type="button" className="h-11 rounded-full bg-ink px-4 text-sm text-[#07111f]" onClick={() => void publishAll()}>Publish all</button>
        ) : step === "generating" ? (
          <p className="text-xs text-muted">{batch.done} of {batch.total}</p>
        ) : null}
      </div>
      
      <div className="flex w-full max-w-full items-center gap-1.5 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden">
        {tabs.map(([id, label], index) => {
          const isCurrent = step === id;
          const isCompleted = index < reached && !isCurrent;

          return (
            <div key={id} className="flex shrink-0 items-center gap-1.5">
              <button
                type="button"
                disabled={index > reached}
                aria-current={isCurrent ? "step" : undefined}
                className={`flex h-8 text-studio-active shrink-0 items-center gap-1.5 rounded-full px-3 text-xs font-medium transition-colors disabled:opacity-40 ${
                  isCurrent
                    ? "bg-ink text-studio-active-text"
                    : isCompleted
                      ? "border border-ink/50 bg-muted text-canvas"
                      : "border border-line text-muted" 
                }`}
                onClick={() => {
                  if (index > reached) return;
                  if (id === "review" && step !== "review") return;
                  setStep(id);
                }}
              >
                <span
                  className={`grid size-4 shrink-0 place-items-center rounded-full text-[10px] font-semibold ${
                    isCurrent
                      ? "bg-ink text-[var(--studio-active-text)]"
                      : isCompleted
                        ? "bg-ink text-studio-active-text"
                        : "border border-current"
                  }`}
                >
                  {isCompleted ? "✓" : index + 1}
                </span>
                <span className="whitespace-nowrap">{label}</span>
              </button>

              {index < tabs.length - 1 ? (
                <div
                  aria-hidden="true"
                  className={`h-px w-3 shrink-0 transition-colors sm:w-5 ${
                    index < reached ? "bg-ink" : "bg-line"
                  }`}
                />
              ) : null}
            </div>
          );
        })}
      </div>

      {!storePrompt.trim() && (step === "generating" || step === "review") ? (
        <p className="rounded-xl border border-line bg-canvas px-3 py-2 text-sm">Add a store prompt in Settings to generate more accurate descriptions for the products.</p>
      ) : null}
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
            <article key={item.sessionId} className="relative space-y-3 rounded-2xl border border-line p-3">
              <div className={`flex items-start justify-between gap-2 ${index > 0 ? "pr-10" : ""}`}>
                <p className="text-sm font-medium">Product {index + 1}</p>
                {index > 0 ? (
                  <button type="button" className="absolute right-2 top-2 grid h-11 w-11 place-items-center" aria-label="Remove product" disabled={locks.busy(`remove-product:${item.sessionId}`)} onClick={() => void removeProduct(item)}>
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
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
              {waiting[item.sessionId] && busy !== item.sessionId ? <p className="text-xs text-muted">Waiting for queue</p> : null}
              {busy === item.sessionId ? <p className="text-xs text-muted">Preparing photo…</p> : null}
              <div className="flex flex-wrap gap-2">
                <label className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-line px-3 text-sm">
                  <Camera className="h-4 w-4" aria-hidden /> Camera
                  <input className="sr-only" type="file" accept="image/*" capture="environment" disabled={item.images.filter((image) => image.colourName.toLowerCase() === "default").length >= MAX_PRODUCT_IMAGES} onChange={(event) => { void upload(item.sessionId, event.target.files); event.target.value = ""; }} />
                </label>
                <label className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-line px-3 text-sm">
                  <ImagePlus className="h-4 w-4" aria-hidden /> Library
                  <input className="sr-only" type="file" accept="image/*" multiple disabled={item.images.filter((image) => image.colourName.toLowerCase() === "default").length >= MAX_PRODUCT_IMAGES} onChange={(event) => { void upload(item.sessionId, event.target.files); event.target.value = ""; }} />
                </label>
              </div>
            </article>
          ))}
          {batch.items.length < 20 ? (
            <button type="button" className="inline-flex h-11 w-full items-center justify-center rounded-full border border-line px-4 text-sm" disabled={locks.busy("add-product")} onClick={() => void addProduct()}>Add product</button>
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
                  <input inputMode="decimal" className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" value={priceText[item.sessionId] ?? (item.seller.priceKes ?? "")} onChange={(event) => { const text = event.target.value; setPriceText((current) => ({ ...current, [item.sessionId]: text })); const number = Number(text); updateSeller(item.sessionId, { priceKes: text.trim() === "" || !Number.isFinite(number) ? null : number }); }} />
                </label>
                <VariationEditor sections={sections} colourLabel={labels.colour} sizeLabel={labels.size} onChange={(variations) => updateVariations(item.sessionId, item.seller, variations)} />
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
              <article key={item.sessionId} ref={(node) => { cards.current[item.sessionId] = node; }} aria-invalid={Boolean(draft && publishValidationIds.has(item.sessionId) && publishValidationFields(draft, industry).size > 0)} className={`min-w-0 scroll-mt-24 rounded-2xl border p-3 ${draft && publishValidationIds.has(item.sessionId) && publishValidationFields(draft, industry).size > 0 ? "border-sale" : "border-line"}`}>
                <div className="flex gap-3">
                  <div className="flex shrink-0 gap-1">
                    {(item.images.find((image) => image.isBaseline) ? [item.images.find((image) => image.isBaseline)!] : item.images.slice(0, 1)).map((image) => (
                      <img key={image.id} alt="" src={photoUrl(image.thumbKey)} className="h-14 w-14 rounded-lg object-cover outline outline-2 outline-offset-2 outline-emerald-500" />
                    ))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{draft?.name || "Needs another try"}</p>
                    <p className="truncate text-xs text-muted">{draft?.subtitle || item.error}</p>
                    {draft?.priceKes ? <p className="text-sm">{formatMoney(Math.round(draft.priceKes * 100), currency === "GBP" ? "GBP" : "KES")}</p> : null}
                    {publishQueue.includes(item.sessionId) ? <p className="text-xs text-muted">Waiting for queue</p> : null}
                  </div>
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
                      memberPrices={memberPrices}
                      currency={currency}
                      industry={industry}
                      validationRequested={publishValidationIds.has(item.sessionId)}
                    />
                    {cardNote[item.sessionId] ? <Toast kind={cardNote[item.sessionId].kind} message={cardNote[item.sessionId].message} /> : null}
                  </div>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
                  <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line text-sale" aria-label="Delete product" onClick={() => setConfirmDelete(item)}><Trash2 className="h-4 w-4" /></button>
                  {draft ? <button type="button" className="h-11 rounded-full border border-line px-3 text-sm" onClick={() => openReview(expanded ? "" : item.sessionId)}>{expanded ? "Hide" : "Review"}</button> : null}
                  <button type="button" disabled={locks.busy(`save:${item.sessionId}`)} className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => void (draft && item.jobId ? act(item, { action: "save", jobId: item.jobId, channel: "draft", publish: false }, `save:${item.sessionId}`) : send(`/api/studio/${slug}/drafts`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "keep", sessionId: item.sessionId, jobId: item.jobId }) }).then(() => { setBatch((current) => current && { ...current, items: current.items.map((entry) => entry.sessionId === item.sessionId ? { ...entry, saved: true } : entry) }); setNotice({ kind: "success", message: "Draft saved." }); }).catch((reason: unknown) => setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "The draft could not be saved" })))}>{locks.busy(`save:${item.sessionId}`) ? "Saving…" : "Save draft"}</button>
                  {draft ? (
                    <>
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
                    </>
                  ) : (
                    <button type="button" className="grid h-11 w-11 place-items-center rounded-full border border-line" aria-label="Regenerate" disabled={locks.busy(`retry:${item.sessionId}`)} onClick={() => void act(item, { action: "retry", sessionId: item.sessionId }, `retry:${item.sessionId}`)}><RefreshCw className={`h-4 w-4 ${locks.busy(`retry:${item.sessionId}`) ? "animate-spin" : ""}`} /></button>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      ) : null}
      {step === "products" || step === "describe" ? (
        <div className="lg:sticky lg:bottom-4">
          {step === "products" ? (
            <button
            type="button"
            disabled={!ready}
            className="h-12 w-full rounded-full bg-ink text-[var(--studio-active-text)] text-sm font-medium transition-opacity disabled:opacity-40"
            onClick={() => setStep("describe")}
          >
            Continue
          </button>
          ) : (
            <button type="button" disabled={locks.busy("generate")} className="h-12 w-full rounded-full bg-ink text-sm text-canvas disabled:opacity-40" onClick={() => void generate()}>{locks.busy("generate") ? "Starting…" : "Generate"}</button>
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
            <p className="mt-3 text-sm font-medium" aria-invalid={preview.draft.fields.priceKes === "verify"}>{preview.draft.priceKes ? formatMoney(Math.round(preview.draft.priceKes * 100), currency === "GBP" ? "GBP" : "KES") : ""}</p>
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
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => setLeaveHref(null)}>Stay in Product Studio</button>
              <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => void saveAllDrafts()}>Save all as drafts</button>
              <a className="inline-flex h-11 items-center rounded-full bg-ink px-4 text-sm text-[#07111f]" href={leaveHref}>Leave without saving</a>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
