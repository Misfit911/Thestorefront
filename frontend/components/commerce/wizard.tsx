"use client";

import imageCompression from "browser-image-compression";
import { Camera, ImagePlus, RefreshCw, Trash2, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { publishValidationFields, publishValidationMessage, ReviewFields } from "@/components/commerce/review-fields";
import { ProductDetailsFields } from "@/components/commerce/product-details-fields";
import { Toast } from "@/components/commerce/toast";
import { VariationEditor } from "@/components/commerce/variations";
import { useActionLocks } from "@/lib/commerce/lock";
import { isTerminalUploadSessionError, navigationConfirms, reconcileItemActions, shouldApplyEdit, studioExitRisk, type ItemActionState, type ReviewSaveState } from "@/lib/commerce/studio-sync";
import { cleanProductDetails, duplicateSizeMessage, effectiveAttributes, emptyVariation, scopeVariations, sellerFromVariations, validateSellerFields, type CommerceDraft, type ColourVariation, type SellerInput } from "@/lib/commerce/draft";
import { imageColourId, imagesForGroup, merchantGroups, mergeGroupSections, photoStepIssue, storedColourKey, type PhotoLimits, type PhotoStepIssue } from "@/lib/commerce/colour-groups";
import { variantLabels, variantRules, type VariantSelection } from "@/lib/industries";
import { formatMoney } from "@/lib/money";
import {
  SOCIAL_PLATFORM_IDS,
  SOCIAL_PLATFORMS,
  socialCaptionsHaveEdited,
  validateSocialCaption,
} from "@/lib/social-captions";

type ImageRow = { id: string; thumbKey: string; colourName: string; isBaseline: boolean; colourId?: string; sort?: number };
type ColourGroup = { id: string; name: string; hex: string; sort: number };
type Item = {
  sessionId: string;
  status: string;
  error: string;
  seller: SellerInput;
  images: ImageRow[];
  colours?: ColourGroup[];
  commerce: CommerceDraft | null;
  jobId: string | null;
  saved?: boolean;
};

const GROUP_STYLES = [
  { border: "border-emerald-500", badge: "bg-emerald-500", chip: "border-emerald-600 bg-emerald-500/15" },
  { border: "border-sky-500", badge: "bg-sky-500", chip: "border-sky-600 bg-sky-500/15" },
  { border: "border-amber-500", badge: "bg-amber-500", chip: "border-amber-600 bg-amber-500/15" },
  { border: "border-violet-500", badge: "bg-violet-500", chip: "border-violet-600 bg-violet-500/15" },
  { border: "border-rose-500", badge: "bg-rose-500", chip: "border-rose-600 bg-rose-500/15" },
] as const;
type Catalogue = { slug: string; name: string; categories: string[] };
type Batch = { id: string; status: string; total: number; done: number; items: Item[]; catalogue?: Catalogue[] };
type UploadSession = {
  id: string;
  images?: { id: string; thumbKey: string; colourName: string; isBaseline: boolean; sort?: number }[];
  colours?: ColourGroup[];
};

function applyUploadSession(item: Item, session: UploadSession): Item {
  const colours = session.colours ?? item.colours ?? [];
  const images = (session.images ?? item.images).map((image) => ({
    id: image.id,
    thumbKey: image.thumbKey,
    colourName: image.colourName,
    isBaseline: image.isBaseline,
    colourId: imageColourId(image, colours),
    sort: image.sort,
  }));
  return { ...item, colours, images };
}

async function mapLimit<T>(items: T[], limit: number, run: (item: T) => Promise<void>) {
  let index = 0;
  async function worker() {
    while (index < items.length) {
      const current = items[index];
      index += 1;
      await run(current);
    }
  }
  await Promise.all(Array.from({ length: Math.min(limit, items.length) }, () => worker()));
}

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

export function ProductWizard({ slug, initialBatch, memberPrices = true, storePrompt = "", currency = "KES", industry = "apparel", photoLimits }: { slug: string; initialBatch?: string; memberPrices?: boolean; storePrompt?: string; currency?: string; industry?: string; photoLimits: PhotoLimits }) {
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
  const [channels, setChannels] = useState<{ provider: string; connected: boolean }[]>([]);
  const [reviewSaveState, setReviewSaveState] = useState<Record<string, ReviewSaveState>>({});
  const [itemActionState, setItemActionState] = useState<Record<string, ItemActionState>>({});
  const [bulkAction, setBulkAction] = useState<string | null>(null);
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [leaveReady, setLeaveReady] = useState(false);
  const [discardPrompt, setDiscardPrompt] = useState<{ count: number; noun: string; resolve: (value: boolean) => void } | null>(null);
  const [picking, setPicking] = useState<{ sessionId: string; colourId: string } | null>(null);
  const [photoIssue, setPhotoIssue] = useState<{ sessionId: string; field: PhotoStepIssue["field"]; message: string } | null>(null);
  const [sellerErrors, setSellerErrors] = useState<Record<string, Record<string, string>>>({});
  const [gallery, setGallery] = useState<{ title: string; images: string[] } | null>(null);
  const [confirmRegenCaptions, setConfirmRegenCaptions] = useState<{ item: Item; lockName: string } | null>(null);
  const channelConnected = (provider: string) => channels.some((channel) => channel.provider === provider && channel.connected);
  const connectedPlatforms = SOCIAL_PLATFORM_IDS.filter((platform) => channelConnected(platform));
  const cards = useRef<Record<string, HTMLElement | null>>({});
  const flushReview = useRef<(() => Promise<CommerceDraft>) | null>(null);
  const locks = useActionLocks();
  const batchRef = useRef(batch);
  const stepRef = useRef(step);
  const openRef = useRef<string | null>(null);
  const reviewSaveStateRef = useRef<Record<string, ReviewSaveState>>({});
  const bulkActionRef = useRef<string | null>(null);
  const publishQueueRef = useRef<string[]>([]);
  const itemActionStateRef = useRef<Record<string, ItemActionState>>({});
  const lockPendingRef = useRef<string | null>(null);
  const editEpochRef = useRef<Record<string, number>>({});
  batchRef.current = batch;
  stepRef.current = step;
  openRef.current = open;
  bulkActionRef.current = bulkAction;
  publishQueueRef.current = publishQueue;
  itemActionStateRef.current = itemActionState;
  lockPendingRef.current = locks.pending;

  function rulesFor(item: Item) {
    return variantRules(industry, effectiveAttributes(item.seller, industry));
  }

  

  async function refresh(id: string) {
    const json = await send<{ batch: Batch }>(`/api/studio/${slug}/batches/${id}`);
    setBatch(json.batch);
    setItemActionState((current) => reconcileItemActions(json.batch.items, current));
    if (json.batch.status === "ready" && stepRef.current === "generating" && !navigationConfirms("program", true)) setStep("review");
    return json.batch;
  }

  useEffect(() => {
    let stop = false;
    async function boot() {
      try {
        if (initialBatch) {
          const next = await refresh(initialBatch);
          if (stop) return;
          if (next.status === "ready") setStep("review");
          else if (next.status === "running") setStep("generating");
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
    let cancelled = false;
    void fetch(`/api/studio/${encodeURIComponent(slug)}/channels`)
      .then((response) => (response.ok ? response.json().catch(() => null) : null))
      .then((json: { channels?: { provider: string; connected: boolean }[] } | null) => {
        if (!cancelled && json && Array.isArray(json.channels)) setChannels(json.channels);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [slug]);

  useEffect(() => {
    if (!batch || step !== "generating") return;
    const timer = window.setInterval(() => void refresh(batch.id).catch(() => undefined), 3000);
    return () => window.clearInterval(timer);
  }, [batch?.id, step]);

  useEffect(() => {
    if (!batch || step !== "describe") return;
    const defaults = variantRules(industry);
    const attributes = { colour: defaults.colour, size: defaults.size };
    for (const item of batch.items) {
      if (item.seller.attributes) continue;
      updateSeller(item.sessionId, { attributes });
      void saveNotes(item, { ...item.seller, attributes }).catch(() => undefined);
    }
    // Persist the shown option checkboxes so a later photo refresh cannot snap them back.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [step, batch?.id, industry]);

  function setActionState(sessionId: string, state: ItemActionState) {
    setItemActionState((current) => ({ ...current, [sessionId]: state }));
  }

  function hasExitRisk() {
    const current = batchRef.current;
    const stage = stepRef.current;
    const saves = Object.values(reviewSaveStateRef.current);
    return studioExitRisk({
      reviewDirty: saves.some((state) => state.dirty),
      reviewSaving: saves.some((state) => state.saving),
      actionsRunning: Object.values(itemActionStateRef.current).some((state) => state.kind === "running"),
      publishQueued: publishQueueRef.current.length > 0,
      bulkRunning: bulkActionRef.current !== null,
      lockPending: lockPendingRef.current !== null,
      generatingUnfinished: stage === "generating" && current?.status !== "ready",
      shopUnsaved: (stage === "review" || stage === "generating") && Boolean(current?.items.some((item) => !item.saved)),
    });
  }

  function actionInFlight() {
    return bulkActionRef.current !== null
      || publishQueueRef.current.length > 0
      || lockPendingRef.current !== null
      || Object.values(itemActionStateRef.current).some((state) => state.kind === "running");
  }

  async function flushOpenReviewCard() {
    const sessionId = openRef.current;
    if (!sessionId) return true;
    const flush = flushReview.current;
    if (!flush) return true;
    try {
      await flush();
      return true;
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "The product changes could not be saved";
      setCardNote((current) => ({ ...current, [sessionId]: { kind: "error", message } }));
      setNotice({ kind: "error", message });
      setOpen(sessionId);
      return false;
    }
  }

  async function requestStepChange(next: "products" | "describe" | "generating" | "review") {
    if (next === stepRef.current) return true;
    if (navigationConfirms("user-tab", hasExitRisk())) return false;
    if (actionInFlight()) {
      setNotice({ kind: "error", message: "Wait for the current action to finish." });
      return false;
    }
    if (stepRef.current === "review") {
      const ok = await flushOpenReviewCard();
      if (!ok) return false;
      if (actionInFlight()) {
        setNotice({ kind: "error", message: "Wait for the current action to finish." });
        return false;
      }
    }
    setStep(next);
    return true;
  }

  useEffect(() => {
    function onBeforeUnload(event: BeforeUnloadEvent) {
      if (!hasExitRisk()) return;
      event.preventDefault();
      event.returnValue = "";
    }
    function onClick(event: MouseEvent) {
      if (leaveHref) return;
      const anchor = (event.target as HTMLElement | null)?.closest("a");
      if (!anchor) return;
      const href = anchor.getAttribute("href") || "";
      if (!href.startsWith("/") || href.includes("/product-studio")) return;
      if (!hasExitRisk()) return;
      event.preventDefault();
      event.stopPropagation();
      void (async () => {
        const ok = await flushOpenReviewCard();
        if (ok && !hasExitRisk()) {
          window.location.href = href;
          return;
        }
        if (!navigationConfirms("user-leave", hasExitRisk())) return;
        setLeaveReady(false);
        setLeaveHref(href);
      })();
    }
    window.addEventListener("beforeunload", onBeforeUnload);
    document.addEventListener("click", onClick, true);
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload);
      document.removeEventListener("click", onClick, true);
    };
  }, [leaveHref, itemActionState, publishQueue, bulkAction, locks.pending]);

  function patchSession(sessionId: string, session: UploadSession) {
    setBatch((current) => current && {
      ...current,
      items: current.items.map((item) => (item.sessionId === sessionId ? applyUploadSession(item, session) : item)),
    });
  }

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
          return { ...item, images };
        }),
      };
    });
    try {
      const json = await send<{ session?: UploadSession }>(`/api/studio/${slug}/photos`, { method: "DELETE", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, imageId }) });
      if (json.session) patchSession(sessionId, json.session);
      setNotice({ kind: "success", message: "Photograph removed." });
    } catch (reason) {
      await refresh(batch.id).catch(() => undefined);
      setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "The photograph could not be removed" });
    }
  }

  async function makePrimary(sessionId: string, imageId: string) {
    if (!batch) return;
    setError(null);
    setBatch((current) => current && {
      ...current,
      items: current.items.map((item) => item.sessionId === sessionId ? {
        ...item,
        images: item.images.map((image) => ({ ...image, isBaseline: image.id === imageId })),
      } : item),
    });
    try {
      const json = await send<{ session?: UploadSession }>(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, imageId, baseline: true }) });
      if (json.session) patchSession(sessionId, json.session);
    } catch (reason) {
      await refresh(batch.id).catch(() => undefined);
      setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "The primary photograph could not be changed" });
    }
  }

  async function dropEmptyExtraProducts(current: Batch) {
    const extras = current.items.slice(1).filter((item) => item.images.length === 0);
    if (!extras.length) return current;
    let latest = current;
    for (const item of extras) {
      const json = await draftRequest({ action: "discard", batchId: current.id, sessionId: item.sessionId });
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
        const json = await draftRequest({ action: "discard", batchId: batch.id, sessionId: item.sessionId });
        if (json.batch) setBatch(json.batch);
      } catch (reason) {
        await refresh(batch.id).catch(() => undefined);
        setError(reason instanceof Error ? reason.message : "The product could not be removed");
      }
    });
  }

  async function upload(sessionId: string, list: FileList | null, colourName = "Default") {
    if (!list?.length || !batch) return;
    uploadQueue.current.push({ sessionId, files: [...list], colour: colourName.trim() });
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
      const productRoom = Math.max(0, photoLimits.maxPhotosPerProduct - (current?.images.length ?? 0));
      const colourRoom = colour ? Math.max(0, photoLimits.maxPhotosPerColour - (current?.images.filter((image) => image.colourName.toLowerCase() === colour.toLowerCase()).length ?? 0)) : productRoom;
      const allowed = Math.min(productRoom, colourRoom);
      if (job.files.length > allowed) {
        setPhotoIssue({ sessionId: job.sessionId, field: colour ? "colours" : "photos", message: colour ? `A colour can have at most ${photoLimits.maxPhotosPerColour} photographs.` : `A product can have at most ${photoLimits.maxPhotosPerProduct} photographs.` });
        cards.current[job.sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" });
      }
      await mapLimit(job.files.slice(0, allowed), 2, async (file) => {
        const compressed = await imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1500, useWebWorker: true, fileType: "image/webp" });
        try {
          const signed = await send<{ uploadUrl: string; key: string }>(`/api/studio/${slug}/photos`, {
            method: "POST",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ sessionId: job.sessionId, contentType: compressed.type || "image/webp", colourName: colour }),
          });
          const put = await fetch(signed.uploadUrl, { method: "PUT", body: compressed, headers: { "Content-Type": compressed.type || "image/webp" } });
          if (!put.ok) throw new Error("direct");
          const finished = await send<{ session?: UploadSession }>(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId: job.sessionId, key: signed.key, colourName: colour }) });
          if (finished.session) patchSession(job.sessionId, finished.session);
        } catch (reason) {
          const message = reason instanceof Error ? reason.message : "";
          // 410/404 session errors won't be fixed by multipart fallback; surface them.
          if (isTerminalUploadSessionError(message)) throw reason instanceof Error ? reason : new Error(message);
          const form = new FormData();
          form.set("file", compressed, "photo.webp");
          form.set("sessionId", job.sessionId);
          form.set("colourName", colour);
          const uploaded = await send<{ session?: UploadSession }>(`/api/studio/${slug}/photos`, { method: "POST", body: form });
          if (uploaded.session) patchSession(job.sessionId, uploaded.session);
        }
      });
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Save the photo as a JPEG and try again.";
      const gone = isTerminalUploadSessionError(message);
      if (gone) {
        // Drop queued uploads for this dead session, replace it with a fresh one automatically.
        uploadQueue.current = uploadQueue.current.filter((entry) => entry.sessionId !== job.sessionId);
        setWaiting((current) => {
          const next = { ...current };
          delete next[job.sessionId];
          return next;
        });
        setBatch((current) => current && { ...current, items: current.items.filter((entry) => entry.sessionId !== job.sessionId) });
        try {
          await draftRequest({ action: "discard", batchId: batch.id, sessionId: job.sessionId }).catch(() => undefined);
          await send(`/api/studio/${slug}/batches`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ batchId: batch.id }) });
          await refresh(batch.id);
          setNotice({ kind: "success", message: "That upload session expired, so a new product card was created. Please upload the photos again." });
        } catch {
          await refresh(batch.id).catch(() => undefined);
          setNotice({ kind: "error", message: "This upload session expired. Refresh the page and add the product again." });
        }
      } else {
        setNotice({ kind: "error", message });
      }
      } finally {
        setBusy(null);
      }
    }
    uploadRunning.current = false;
  }

  const detailsRef = useRef<Record<string, Record<string, string>>>({});

  function updateSeller(sessionId: string, patch: Partial<SellerInput>) {
    setBatch((current) => {
      if (!current) return current;
      return { ...current, items: current.items.map((entry) => (entry.sessionId === sessionId ? { ...entry, seller: { ...entry.seller, ...patch } } : entry)) };
    });
  }

  function updateDetail(item: Item, key: string, value: string): SellerInput {
    const baseDetails = detailsRef.current[item.sessionId] ?? item.seller.details ?? {};
    const nextDetails = { ...baseDetails, [key]: value };
    detailsRef.current[item.sessionId] = nextDetails;
    updateSeller(item.sessionId, { details: nextDetails });
    return { ...item.seller, details: nextDetails };
  }

  function persistDetails(item: Item, overrideSeller?: SellerInput) {
    const latestDetails = detailsRef.current[item.sessionId] ?? overrideSeller?.details ?? item.seller.details;
    const latest: SellerInput = { ...(overrideSeller ?? item.seller), details: latestDetails };
    void saveNotes(item, latest).catch(() => undefined);
  }

  function updateVariations(sessionId: string, seller: SellerInput, variations: ColourVariation[]) {
    const rules = variantRules(industry, effectiveAttributes(seller, industry));
    const duplicate = rules.size ? duplicateSizeMessage(variations) : null;
    if (duplicate) setNotice({ kind: "warning", message: duplicate });
    const currentItem = batch?.items.find((entry) => entry.sessionId === sessionId);
    const previous = rules.colour ? mergeGroupSections(currentItem?.colours ?? [], seller.variations, [{ size: "", quantity: 1 }]) : [];
    const removed = rules.colour ? previous.filter((entry) => entry.id && !variations.some((next) => next.id === entry.id)) : [];
    setBatch((current) => {
      if (!current) return current;
      return {
        ...current,
        items: current.items.map((entry) => entry.sessionId === sessionId ? {
          ...entry,
          seller: sellerFromVariations(seller, variations),
          colours: (entry.colours ?? []).filter((colour) => !removed.some((section) => section.id === colour.id)),
        } : entry),
      };
    });
    for (const section of removed) {
      if (!section.id) continue;
      void send(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ sessionId, action: "remove-colour", colourId: section.id }) }).catch(() => undefined);
    }
  }

  function updateAttributes(sessionId: string, attributes: VariantSelection) {
    updateSeller(sessionId, { attributes });
    const item = batchRef.current?.items.find((entry) => entry.sessionId === sessionId);
    if (item) void saveNotes(item, { ...item.seller, attributes }).catch(() => undefined);
  }

  async function saveNotes(item: Item, seller: SellerInput) {
    const cleanedDetails = cleanProductDetails(seller.details);
    const payload: SellerInput = { ...seller };
    if (Object.keys(cleanedDetails).length > 0) {
      payload.details = cleanedDetails;
    } else {
      delete payload.details;
    }
    await send(`/api/studio/${slug}/batches/${item.sessionId}`, { method: "PATCH", headers: { "content-type": "application/json" }, body: JSON.stringify(payload) });
  }

  function defaultStockIfEmpty(seller: SellerInput): SellerInput {
    const variations = seller.variations.length > 0 ? seller.variations : [emptyVariation()];
    const hasAnyStock = seller.variations.some((section) => section.sizes.some((row) => row.quantity != null));
    if (hasAnyStock || seller.stockQuantity != null) return seller;
    const normalized = variations.map((section) => ({
      ...section,
      sizes: (section.sizes.length > 0 ? section.sizes : [{ size: "", quantity: null }]).map((row) => ({ ...row, quantity: 1 })),
    }));
    return sellerFromVariations({ ...seller, stockQuantity: 1 }, normalized);
  }

  async function generate() {
    if (!batch) return;
    await locks.run("generate", async () => {
      setError(null);
      try {
        const prepared = batch.items.map((item) => {
          const rules = rulesFor(item);
          const variations = rules.colour ? mergeGroupSections(item.colours ?? [], item.seller.variations, [{ size: "", quantity: 1 }]) : item.seller.variations;
          const base = { ...item.seller, attributes: { colour: rules.colour, size: rules.size } };
          return { item, seller: defaultStockIfEmpty(sellerFromVariations(base, variations.length > 0 ? variations : item.seller.variations)) };
        });
        setBatch((current) => current && { ...current, items: current.items.map((entry) => {
          const next = prepared.find((p) => p.item.sessionId === entry.sessionId);
          return next ? { ...entry, seller: next.seller } : entry;
        }) });
        const nextSellerErrors: Record<string, Record<string, string>> = {};
        let firstErrorMessage = "";
        for (const { item, seller } of prepared) {
          const duplicate = variantRules(industry, seller.attributes).size ? duplicateSizeMessage(seller.variations) : null;
          if (duplicate) throw new Error(duplicate);
          const check = validateSellerFields(seller, industry, { photoCount: item.images.length, requireForGeneration: true });
          if (!check.ok) {
            nextSellerErrors[item.sessionId] = check.errors;
            if (!firstErrorMessage) firstErrorMessage = check.messages[0] || "Check the required seller fields before generating.";
          }
        }
        setSellerErrors(nextSellerErrors);
        if (firstErrorMessage) {
          throw new Error(firstErrorMessage);
        }
        for (const { item, seller } of prepared) {
          await saveNotes(item, seller);
        }
        const key = locks.operationKey(`generate:${batch.id}`);
        await send(`/api/studio/${slug}/batches`, { method: "PUT", headers: { "content-type": "application/json", "idempotency-key": key }, body: JSON.stringify({ batchId: batch.id, idempotencyKey: key }) });
        stepRef.current = "generating";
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
    const sessionId = item.sessionId;
    const jobId = item.jobId;
    const epoch = (editEpochRef.current[sessionId] ?? 0) + 1;
    editEpochRef.current[sessionId] = epoch;
    const json = await send<{ draft: CommerceDraft }>(`/api/studio/${slug}/drafts`, {
      method: "POST",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ action: "edit", jobId, draft }),
    });
    if (!shouldApplyEdit(epoch, editEpochRef.current[sessionId] ?? 0)) return;
    setBatch((current) => {
      if (!current) return current;
      return { ...current, items: current.items.map((entry) => entry.sessionId === sessionId && entry.jobId === jobId ? { ...entry, commerce: json.draft } : entry) };
    });
  }

  function draftRequest(body: Record<string, unknown>) {
    const key = crypto.randomUUID();
    return send<{ batch?: Batch; draft?: CommerceDraft; results?: { channel: string; ok: boolean; detail: string }[] }>(`/api/studio/${slug}/drafts`, {
      method: "POST",
      headers: { "content-type": "application/json", "idempotency-key": key },
      body: JSON.stringify({ ...body, idempotencyKey: key }),
    });
  }

  async function act(item: Item, body: Record<string, unknown>, lockName: string) {
    if (!batch) return false;
    const batchId = batch.id;
    const actionName = body.action === "save" && body.publish ? "publish" : body.action === "save" ? "save-draft" : String(body.action ?? "");
    let ok = false;
    await locks.run(lockName, async () => {
      setActionState(item.sessionId, { kind: "running", action: actionName });
      setCardNote((current) => ({ ...current, [item.sessionId]: undefined as never }));
      const key = locks.operationKey(lockName);
      try {
        if (body.action === "save" && body.publish) {
          setPublishValidationIds((current) => new Set(current).add(item.sessionId));
          const flushed = openRef.current === item.sessionId ? await flushReview.current?.() : undefined;
          const currentDraft = flushed ?? item.commerce;
          if (!currentDraft) throw new Error("Review this product before publishing.");
          const invalid = publishValidationFields(currentDraft, industry);
          if (invalid.size > 0) {
            setOpen(item.sessionId);
            window.setTimeout(() => cards.current[item.sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
            throw new Error(publishValidationMessage(invalid, industry));
          }
          const targetPlatforms: readonly ("instagram" | "facebook")[] =
            body.channel === "instagram" || body.channel === "facebook"
              ? [body.channel]
              : connectedPlatforms;
          for (const platform of targetPlatforms) {
            const text = currentDraft.socialCaptions?.[platform]?.text ?? "";
            if (!text.trim()) continue;
            const check = validateSocialCaption(platform, text, { forPublish: true });
            if (!check.valid) {
              setOpen(item.sessionId);
              throw new Error(`${SOCIAL_PLATFORMS[platform].label} caption: ${check.errors[0]}`);
            }
          }
        } else if (body.action === "save") {
          if (openRef.current === item.sessionId) await flushReview.current?.();
        }
        const json = await send<{ draft?: CommerceDraft; batch?: Batch; results?: { channel: string; ok: boolean; detail: string }[] }>(`/api/studio/${slug}/drafts`, {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": key },
          body: JSON.stringify({ ...body, idempotencyKey: key }),
        });
        if (json.batch) setBatch(json.batch);
        else if (json.draft) await refresh(batchId);
        if (body.action === "save") {
          const results = json.results ?? [];
          const failed = results.filter((result) => !result.ok);
          const message = results.length ? results.map((result) => `${result.channel}: ${result.detail}`).join(" ") : body.channel === "draft" ? "Draft saved." : "Published.";
          setNotice({ kind: failed.length ? "error" : "success", message });
          setBatch((current) => current && { ...current, items: current.items.map((entry) => entry.sessionId === item.sessionId ? { ...entry, saved: body.channel === "draft" ? true : entry.saved || !failed.length } : entry) });
          if (!failed.length || body.channel === "draft") setOpen(null);
          const success = body.channel === "draft" ? true : !failed.length;
          setActionState(item.sessionId, { kind: success ? "success" : "error", action: actionName, message });
          locks.clearKey(lockName);
          ok = success;
          return;
        } else if (body.action === "regenerate" || body.action === "retry") {
          setCardNote((current) => ({ ...current, [item.sessionId]: { kind: "success", message: "Updated." } }));
          setActionState(item.sessionId, { kind: "success", action: actionName, message: "Updated." });
          locks.clearKey(lockName);
          ok = true;
          return;
        } else if (body.action === "discard") {
          setNotice({ kind: "success", message: "Generated product removed." });
          setConfirmDelete(null);
          setActionState(item.sessionId, { kind: "success", action: actionName, message: "Removed." });
          locks.clearKey(lockName);
          ok = true;
          return;
        } else {
          setActionState(item.sessionId, { kind: "success", action: actionName });
          ok = true;
        }
      } catch (reason) {
        const message = reason instanceof Error ? reason.message : "That action could not be completed";
        setCardNote((current) => ({ ...current, [item.sessionId]: { kind: "error", message } }));
        setNotice({ kind: "error", message });
        setActionState(item.sessionId, { kind: "error", action: actionName, message });
        if (body.action === "discard") void refresh(batchId).catch(() => undefined);
        // New user retry should get a new idempotency key; repeated same-click retries reuse the in-flight key.
        locks.clearKey(lockName);
        ok = false;
      }
    });
    return ok;
  }

  async function publishAll() {
    if (!batch || bulkAction) return;
    if (openRef.current) {
      const ok = await flushOpenReviewCard();
      if (!ok) return;
    }
    const currentBatch = batchRef.current ?? batch;
    const items = currentBatch.items.filter((item) => item.commerce && !item.saved && item.jobId && item.status === "completed" && !item.error);
    const invalidItems = items.flatMap((item) => {
      const currentDraft = item.commerce;
      if (!currentDraft) return [];
      const invalid = publishValidationFields(currentDraft, industry);
      return invalid.size > 0 ? [{ item, invalid }] : [];
    });
    if (invalidItems.length > 0) {
      const ids = invalidItems.map(({ item }) => item.sessionId);
      setPublishValidationIds((current) => new Set([...current, ...ids]));
      setCardNote((current) => ({
        ...current,
        ...Object.fromEntries(invalidItems.map(({ item, invalid }) => [item.sessionId, { kind: "error" as const, message: publishValidationMessage(invalid, industry) }])),
      }));
      setNotice({ kind: "error", message: `Fix the highlighted fields in ${invalidItems.length === 1 ? "1 product" : `${invalidItems.length} products`} before publishing all.` });
      void openReview(ids[0]);
      return;
    }
    setBulkAction("publish-all");
    setPublishQueue(items.map((item) => item.sessionId));
    let okCount = 0;
    let failCount = 0;
    for (const item of items) {
      setPublishQueue((current) => current.filter((id) => id !== item.sessionId));
      const ok = await act(item, { action: "save", jobId: item.jobId, channel: "all", publish: true }, `publish:${item.sessionId}`);
      if (ok) okCount += 1;
      else failCount += 1;
    }
    if (batch.id) await refresh(batch.id).catch(() => undefined);
    setPublishQueue([]);
    setBulkAction(null);
    setNotice({ kind: failCount ? "error" : "success", message: failCount ? `Published ${okCount} product${okCount === 1 ? "" : "s"}; ${failCount} failed.` : `Published ${okCount} product${okCount === 1 ? "" : "s"}.` });
  }

  function confirmDiscard(count: number, noun: string) {
    return new Promise<boolean>((resolve) => {
      setDiscardPrompt({ count, noun, resolve });
    });
  }

  async function retryFailed() {
    if (!batch || bulkAction) return;
    const items = batch.items.filter((item) => item.status === "failed" && !item.saved);
    if (items.length === 0) {
      setNotice({ kind: "success", message: "No failed products to retry." });
      return;
    }
    setBulkAction("retry-failed");
    let okCount = 0;
    let failCount = 0;
    for (const item of items) {
      const ok = await act(item, { action: "retry", sessionId: item.sessionId }, `retry:${item.sessionId}`);
      if (ok) okCount += 1; else failCount += 1;
    }
    if (batchRef.current?.id) await refresh(batchRef.current.id).catch(() => undefined);
    setBulkAction(null);
    setNotice({ kind: failCount ? "error" : "success", message: failCount ? `Retried ${okCount} product${okCount === 1 ? "" : "s"}; ${failCount} failed.` : `Retry started for ${okCount} product${okCount === 1 ? "" : "s"}.` });
  }

  async function discardFailed() {
    if (!batch || bulkAction) return;
    const items = batch.items.filter((item) => item.status === "failed" && !item.saved);
    if (items.length === 0) {
      setNotice({ kind: "success", message: "No failed products to discard." });
      return;
    }
    if (!await confirmDiscard(items.length, "failed product")) return;
    setBulkAction("discard-failed");
    let okCount = 0;
    let failCount = 0;
    for (const item of items) {
      const ok = await act(item, { action: "discard", batchId: batch.id, sessionId: item.sessionId }, `discard:${item.sessionId}`);
      if (ok) okCount += 1; else failCount += 1;
    }
    await refresh(batch.id).catch(() => undefined);
    setBulkAction(null);
    setNotice({ kind: failCount ? "error" : "success", message: failCount ? `Discarded ${okCount} product${okCount === 1 ? "" : "s"}; ${failCount} failed.` : `Discarded ${okCount} failed product${okCount === 1 ? "" : "s"}.` });
  }

  async function discardSelected() {
    if (!batch || bulkAction) return;
    const items = batch.items.filter((item) => selectedIds.has(item.sessionId) && !item.saved);
    if (items.length === 0) {
      setNotice({ kind: "warning", message: "Select products to discard." });
      return;
    }
    if (!await confirmDiscard(items.length, "selected product")) return;
    setBulkAction("discard-selected");
    let okCount = 0;
    let failCount = 0;
    for (const item of items) {
      const ok = await act(item, { action: "discard", batchId: batch.id, sessionId: item.sessionId }, `discard:${item.sessionId}`);
      if (ok) okCount += 1;
      else failCount += 1;
    }
    setSelectedIds(new Set());
    await refresh(batch.id).catch(() => undefined);
    setBulkAction(null);
    setNotice({ kind: failCount ? "error" : "success", message: failCount ? `Discarded ${okCount} selected product${okCount === 1 ? "" : "s"}; ${failCount} failed.` : `Discarded ${okCount} selected product${okCount === 1 ? "" : "s"}.` });
  }

  async function saveAllDrafts() {
    if (!batch || bulkAction) return;
    const href = leaveHref;
    setError(null);
    setBulkAction("save-all");
    if (openRef.current) {
      const ok = await flushOpenReviewCard();
      if (!ok) {
        setBulkAction(null);
        return;
      }
    }
    let savedCount = 0;
    let failCount = 0;
    const failed: string[] = [];
    for (const item of batchRef.current?.items ?? []) {
      if (item.saved) continue;
      const actionName = item.jobId && item.commerce ? "save-draft" : "keep";
      setActionState(item.sessionId, { kind: "running", action: actionName });
      try {
        const key = locks.operationKey(`bulk-save:${item.sessionId}`);
        if (item.jobId && item.commerce) {
          await send(`/api/studio/${slug}/drafts`, {
            method: "POST",
            headers: { "content-type": "application/json", "idempotency-key": key },
            body: JSON.stringify({ action: "save", jobId: item.jobId, channel: "draft", publish: false, idempotencyKey: key }),
          });
        } else {
          await send(`/api/studio/${slug}/drafts`, {
            method: "POST",
            headers: { "content-type": "application/json", "idempotency-key": key },
            body: JSON.stringify({ action: "keep", sessionId: item.sessionId, jobId: item.jobId, idempotencyKey: key }),
          });
        }
        locks.clearKey(`bulk-save:${item.sessionId}`);
        savedCount += 1;
        setActionState(item.sessionId, { kind: "success", action: actionName, message: "Draft saved." });
        setBatch((current) => current && { ...current, items: current.items.map((entry) => entry.sessionId === item.sessionId ? { ...entry, saved: true } : entry) });
      } catch (reason) {
        failCount += 1;
        const message = reason instanceof Error ? reason.message : "The draft could not be saved";
        failed.push(item.commerce?.name?.trim() || "Untitled product");
        locks.clearKey(`bulk-save:${item.sessionId}`);
        setActionState(item.sessionId, { kind: "error", action: actionName, message });
        setCardNote((current) => ({ ...current, [item.sessionId]: { kind: "error", message } }));
      }
    }
    if (batch.id) await refresh(batch.id).catch(() => undefined);
    setBulkAction(null);
    if (failCount > 0) {
      setLeaveReady(false);
      setNotice({ kind: "error", message: `Saved ${savedCount} draft${savedCount === 1 ? "" : "s"}; ${failCount} failed${failed.length ? `: ${failed.slice(0, 2).join(", ")}${failed.length > 2 ? "…" : ""}` : ""}.` });
      return;
    }
    setNotice({ kind: "success", message: savedCount > 0 ? `Saved ${savedCount} draft${savedCount === 1 ? "" : "s"}.` : "All drafts are already saved." });
    if (href) setLeaveReady(true);
  }

  async function keepItem(item: Item) {
    const lockName = `keep:${item.sessionId}`;
    await locks.run(lockName, async () => {
      setActionState(item.sessionId, { kind: "running", action: "keep" });
      const key = locks.operationKey(lockName);
      try {
        await send(`/api/studio/${slug}/drafts`, {
          method: "POST",
          headers: { "content-type": "application/json", "idempotency-key": key },
          body: JSON.stringify({ action: "keep", sessionId: item.sessionId, jobId: item.jobId, idempotencyKey: key }),
        });
        locks.clearKey(lockName);
        setActionState(item.sessionId, { kind: "success", action: "keep", message: "Draft saved." });
        setBatch((current) => current && { ...current, items: current.items.map((entry) => entry.sessionId === item.sessionId ? { ...entry, saved: true } : entry) });
        setNotice({ kind: "success", message: "Draft saved." });
      } catch (reason) {
        locks.clearKey(lockName);
        const message = reason instanceof Error ? reason.message : "The draft could not be saved";
        setActionState(item.sessionId, { kind: "error", action: "keep", message });
        setNotice({ kind: "error", message });
      }
    });
  }

  async function openReview(sessionId: string) {
    if (sessionId && openRef.current && sessionId !== openRef.current) {
      const ok = await flushOpenReviewCard();
      if (!ok) return;
    }
    if (!sessionId && openRef.current) {
      const ok = await flushOpenReviewCard();
      if (!ok) return;
    }
    setOpen(sessionId || null);
    if (sessionId) window.setTimeout(() => cards.current[sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
  }

  async function assignPhoto(item: Item, image: ImageRow, colourId: string) {
    const group = (item.colours ?? []).find((colour) => colour.id === colourId);
    if (!group || !batch) return;
    const already = imageColourId(image, item.colours ?? []) === colourId;
    if (!already && imagesForGroup(item.images, group).length >= photoLimits.maxPhotosPerColour) {
      setPhotoIssue({ sessionId: item.sessionId, field: "colours", message: `A colour can have at most ${photoLimits.maxPhotosPerColour} photographs.` });
      cards.current[item.sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const nextName = already ? "" : storedColourKey(group);
    setPhotoIssue((current) => (current?.sessionId === item.sessionId ? null : current));
    setBatch((current) => current && ({
      ...current,
      items: current.items.map((entry) => entry.sessionId === item.sessionId ? {
        ...entry,
        images: entry.images.map((photo) => photo.id === image.id ? { ...photo, colourName: nextName, colourId: already ? "" : colourId } : photo),
      } : entry),
    }));
    try {
      const json = await send<{ session?: UploadSession }>(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "assign", sessionId: item.sessionId, imageId: image.id, colourId: already ? "" : colourId }) });
      if (json.session) patchSession(item.sessionId, json.session);
    } catch (reason) {
      await refresh(batch.id).catch(() => undefined);
      setPhotoIssue({ sessionId: item.sessionId, field: "colours", message: reason instanceof Error ? reason.message : "The photograph could not be assigned" });
    }
  }

  async function chooseColour(item: Item) {
    if (!batch) return;
    const groups = merchantGroups(item.colours ?? []);
    const colourLabel = variantLabels(industry).colour;
    if (groups.length >= photoLimits.maxColours) {
      setPhotoIssue({ sessionId: item.sessionId, field: "colours", message: `A product can have at most ${photoLimits.maxColours} colours.` });
      cards.current[item.sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    const last = groups[groups.length - 1];
    if (last && imagesForGroup(item.images, last).length === 0) {
      setPicking({ sessionId: item.sessionId, colourId: last.id });
      setPhotoIssue({ sessionId: item.sessionId, field: "colours", message: `Assign a photograph to ${colourLabel} ${groups.length}.` });
      cards.current[item.sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" });
      return;
    }
    try {
      const created = await send<{ colourId: string; session?: UploadSession }>(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "colour", sessionId: item.sessionId }) });
      if (created.session) patchSession(item.sessionId, created.session);
      setPicking({ sessionId: item.sessionId, colourId: created.colourId });
      setPhotoIssue((current) => (current?.sessionId === item.sessionId ? null : current));
    } catch (reason) {
      setPhotoIssue({ sessionId: item.sessionId, field: "colours", message: reason instanceof Error ? reason.message : "The colour could not be added" });
    }
  }

  async function removeColour(item: Item, colourId: string) {
    if (!batch) return;
    setPicking((current) => (current?.colourId === colourId ? null : current));
    setBatch((current) => current && ({
      ...current,
      items: current.items.map((entry) => entry.sessionId === item.sessionId ? {
        ...entry,
        colours: (entry.colours ?? []).filter((colour) => colour.id !== colourId),
        images: entry.images.map((image) => imageColourId(image, entry.colours ?? []) === colourId ? { ...image, colourName: "", colourId: "" } : image),
        seller: { ...entry.seller, variations: entry.seller.variations.filter((section) => section.id !== colourId) },
      } : entry),
    }));
    try {
      const json = await send<{ session?: UploadSession }>(`/api/studio/${slug}/photos`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify({ action: "remove-colour", sessionId: item.sessionId, colourId }) });
      if (json.session) patchSession(item.sessionId, json.session);
    } catch (reason) {
      await refresh(batch.id).catch(() => undefined);
      setPhotoIssue({ sessionId: item.sessionId, field: "colours", message: reason instanceof Error ? reason.message : "The colour could not be removed" });
    }
  }

  function continuePhotos() {
    if (!batch) return;
    const colourLabel = variantLabels(industry).colour;
    for (const item of batch.items) {
      const issue = photoStepIssue({ images: item.images, colours: item.colours ?? [], colourLabel });
      if (issue) {
        setPhotoIssue({ sessionId: item.sessionId, ...issue });
        window.setTimeout(() => cards.current[item.sessionId]?.scrollIntoView({ behavior: "smooth", block: "start" }), 40);
        return;
      }
    }
    setPhotoIssue(null);
    setPicking(null);
    setStep("describe");
  }

  function actionStatusText(state: ItemActionState | undefined) {
    if (!state) return null;
    if (state.kind === "running") {
      const label = state.action === "publish" ? "Publishing…" : state.action === "discard" ? "Discarding…" : state.action === "retry" ? "Retrying…" : state.action === "regenerate" ? "Regenerating…" : "Saving…";
      return <p className="text-xs text-muted">{label}</p>;
    }
    if (state.kind === "error") return <p className="text-xs text-sale">{state.message || "Needs another try"}</p>;
    return <p className="text-xs text-muted">{state.message || "Saved."}</p>;
  }

  if (!batch) return <p className="text-sm text-muted">{error || "Opening Product Studio…"}</p>;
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
  {step === "generating" ? (
    <p className="text-xs text-muted">{batch.done} of {batch.total}</p>
  ) : step === "review" && batch.status === "ready" ? (
    <button
      type="button"
      disabled={bulkAction !== null}
      className="h-8 shrink-0 whitespace-nowrap rounded-full bg-ink px-3 text-sm text-[var(--studio-active-text)] disabled:opacity-50"
      onClick={() => void publishAll()}
    >
      Publish all
    </button>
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
                  void requestStepChange(id);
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

      {step === "review" && batch.status === "ready" ? (
  <div className="flex w-full max-w-full flex-nowrap items-center gap-2 overflow-x-auto pb-1 [scrollbar-width:none] [&::-webkit-scrollbar]:hidden [&>:first-child]:ml-auto">
    <button type="button" disabled={bulkAction !== null} className="h-8 shrink-0 whitespace-nowrap rounded-full border border-line px-3 text-xs disabled:opacity-50" onClick={() => void retryFailed()}>Retry failed</button>
    <button type="button" disabled={bulkAction !== null} className="h-8 shrink-0 whitespace-nowrap rounded-full border border-line px-3 text-xs disabled:opacity-50" onClick={() => void discardFailed()}>Discard failed</button>
    <button type="button" disabled={bulkAction !== null || selectedIds.size === 0} className="h-8 shrink-0 whitespace-nowrap rounded-full border border-line px-3 text-xs disabled:opacity-50" onClick={() => void discardSelected()}>Discard selected{selectedIds.size ? ` (${selectedIds.size})` : ""}</button>
  </div>
) : null}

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
          {batch.items.map((item, index) => {
            const groups = merchantGroups(item.colours ?? []);
            const activeId = picking?.sessionId === item.sessionId ? picking.colourId : "";
            const issue = photoIssue?.sessionId === item.sessionId ? photoIssue : null;
            const mark = (field: PhotoStepIssue["field"]) => issue?.field === field ? "ring-2 ring-sale ring-offset-2" : "";
            const last = groups[groups.length - 1];
            const canAddColour = groups.length < photoLimits.maxColours && (!last || imagesForGroup(item.images, last).length > 0);
            return (
              <article key={item.sessionId} ref={(node) => { cards.current[item.sessionId] = node; }} className={`relative scroll-mt-24 space-y-3 rounded-2xl border p-3 ${issue ? "border-sale" : "border-line"}`}>
              <div className={`flex items-start justify-between gap-2 ${index > 0 ? "pr-10" : ""}`}>
                <p className="text-sm font-medium">Product {index + 1}</p>
                {index > 0 ? (
                  <button type="button" className="absolute right-2 top-2 grid h-11 w-11 place-items-center" aria-label="Remove product" disabled={locks.busy(`remove-product:${item.sessionId}`)} onClick={() => void removeProduct(item)}>
                    <X className="h-4 w-4" />
                  </button>
                ) : null}
              </div>
              {item.images.length === 0 ? <div className={`grid h-24 place-items-center rounded-xl border border-dashed border-line text-sm text-muted ${mark("photos")}`}>Add up to {photoLimits.maxPhotosPerProduct} photographs</div> : null}
              <div className={`flex gap-2 overflow-x-auto p-2 ${mark("primary")} ${mark("assignment")}`}>
                {item.images.map((image) => {
                  const colourId = imageColourId(image, item.colours ?? []);
                  const groupIndex = groups.findIndex((group) => group.id === colourId);
                  const style = groupIndex >= 0 ? GROUP_STYLES[groupIndex % GROUP_STYLES.length] : null;
                  return (
                    <div key={image.id} className="relative w-20 shrink-0">
                      <button type="button" className={`relative block h-20 w-20 overflow-hidden rounded-lg border-2 ${style ? style.border : "border-line"}`} aria-label={style ? `${labels.colour} ${groupIndex + 1} photograph` : "Photograph"} onClick={() => { if (activeId) void assignPhoto(item, image, activeId); }}>
                        <img alt="" src={photoUrl(image.thumbKey)} className="h-20 w-20 object-cover" />
                      </button>
                      <button type="button" className="absolute right-0 top-0 grid h-11 w-11 place-items-center" aria-label="Remove photo" onClick={(event) => { event.stopPropagation(); void removePhoto(item.sessionId, image.id); }}>
                        <span className="grid h-6 w-6 place-items-center rounded-full bg-black/75 text-white"><X className="h-3.5 w-3.5" /></span>
                      </button>
                      <button type="button" aria-pressed={image.isBaseline} className={`mt-2 h-5 w-full rounded-lg border text-[12px] ${image.isBaseline ? "border-ink bg-ink text-canvas" : "border-line"}`} onClick={() => void makePrimary(item.sessionId, image.id)}>{image.isBaseline ? "Primary" : "Set primary"}</button>
                    </div>
                  );
                })}
              </div>
              {waiting[item.sessionId] && busy !== item.sessionId ? <p className="text-xs text-muted">Waiting for queue</p> : null}
              {busy === item.sessionId ? <p className="text-xs text-muted">Preparing photo…</p> : null}
              {item.images.length > 0 ? (
                <div className={`space-y-2 ${mark("colours")}`}>
                  {activeId ? <p className="text-xs text-muted">Select photographs for {labels.colour} {groups.findIndex((group) => group.id === activeId) + 1}. Select one again to remove it.</p> : null}
                  <div className="flex flex-wrap gap-2">
                    {groups.map((group, groupIndex) => {
                      const style = GROUP_STYLES[groupIndex % GROUP_STYLES.length];
                      const count = imagesForGroup(item.images, group).length;
                      const active = activeId === group.id;
                      return (
                        <div key={group.id} className="flex items-center gap-1">
                          <button type="button" aria-pressed={active} className={`inline-flex h-5 items-center rounded-full border px-3 text-sm ${style?.chip ?? ""} ${active ? "ring-2 ring-offset-2 ring-ink" : ""}`} onClick={() => setPicking({ sessionId: item.sessionId, colourId: group.id })}>
                            {labels.colour} {groupIndex + 1} · {count}
                          </button>
                          <button type="button" className="grid h-11 w-11 place-items-center" aria-label={`Remove ${labels.colour} ${groupIndex + 1}`} onClick={() => void removeColour(item, group.id)}><X className="h-4 w-4" /></button>
                        </div>
                      );
                    })}
                    {canAddColour ? (
                      <button type="button" className="inline-flex h-11 items-center rounded-full border border-line px-3 text-sm" onClick={() => void chooseColour(item)}>Choose {labels.colour} {groups.length + 1}</button>
                    ) : null}
                  </div>
                </div>
              ) : null}
              <div className={`flex flex-wrap gap-2 ${mark("photos")}`}>
                <label className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-line px-3 text-sm">
                  <Camera className="h-4 w-4" aria-hidden /> Camera
                  <input className="sr-only" type="file" accept="image/*" capture="environment" disabled={item.images.length >= photoLimits.maxPhotosPerProduct} onChange={(event) => { void upload(item.sessionId, event.target.files, ""); event.target.value = ""; }} />
                </label>
                <label className="inline-flex h-11 min-w-0 flex-1 items-center justify-center gap-2 rounded-full border border-line px-3 text-sm">
                  <ImagePlus className="h-4 w-4" aria-hidden /> Library
                  <input className="sr-only" type="file" accept="image/*" multiple disabled={item.images.length >= photoLimits.maxPhotosPerProduct} onChange={(event) => { void upload(item.sessionId, event.target.files, ""); event.target.value = ""; }} />
                </label>
              </div>
              {issue ? <p className="text-sm text-sale" role="alert">{issue.message}</p> : null}
            </article>
            );
          })}
          {batch.items.length < 20 ? (
            <button type="button" className="inline-flex h-11 w-full items-center justify-center rounded-full border border-line px-4 text-sm" disabled={locks.busy("add-product")} onClick={() => void addProduct()}>Add product</button>
          ) : null}
        </div>
      ) : null}
      {step === "describe" ? (
        <div className="space-y-4">
          {batch.items.map((item, index) => {
            const primary = item.images.find((image) => image.isBaseline) ?? item.images[0];
            const rules = variantRules(industry, effectiveAttributes(item.seller, industry));
            const base = variantRules(industry);
            const merged = rules.colour ? mergeGroupSections(item.colours ?? [], item.seller.variations, [{ size: "", quantity: 1 }]) : item.seller.variations;
            const scoped = rules.colour && rules.size ? merged : scopeVariations(merged, rules);
            const sections = scoped.length > 0 ? scoped : [emptyVariation()];
            const media = sections.map((section) => {
              const group = (item.colours ?? []).find((colour) => colour.id === section.id);
              const photos = group ? imagesForGroup(item.images, group) : [];
              return { thumbUrl: photos[0] ? photoUrl(photos[0].thumbKey) : undefined, count: photos.length, images: photos.map((image) => photoUrl(image.thumbKey)) };
            });
            return (
              <article key={item.sessionId} className="space-y-3 rounded-2xl border border-line p-3">
                <div className="flex gap-3">
                  {primary ? <img alt="" src={photoUrl(primary.thumbKey)} className="h-16 w-16 rounded-lg object-cover" /> : null}
                  <div>
                    <p className="text-sm font-medium">Product {index + 1}</p>
                    {primary?.isBaseline ? <p className="text-xs text-muted">Primary photograph</p> : null}
                  </div>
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
                <fieldset className="space-y-1 text-sm">
                  <label className="flex min-h-11 items-center gap-2">
                    <input type="checkbox" checked={rules.variants.length > 0} onChange={(event) => updateAttributes(item.sessionId, event.target.checked ? base.suggested : { colour: false, size: false })} />
                    This product has options
                  </label>
                  {rules.variants.length > 0 ? (
                    <div className="flex flex-wrap gap-x-4 pl-6">
                      {(["colour", "size"] as const).map((axis) => (
                        <label key={axis} className="flex min-h-11 items-center gap-2">
                          <input type="checkbox" checked={rules[axis]} onChange={(event) => updateAttributes(item.sessionId, { colour: rules.colour, size: rules.size, [axis]: event.target.checked })} />
                          {rules.labels[axis]}
                        </label>
                      ))}
                      <p className="basis-full text-xs text-muted">{rules.hint}</p>
                    </div>
                  ) : null}
                </fieldset>
                <VariationEditor sections={sections} colourLabel={rules.labels.colour} sizeLabel={rules.labels.size} showColour={rules.colour} showSize={rules.size} media={rules.colour ? media : undefined} maxSections={photoLimits.maxColours} onPreview={(sectionIndex) => { const entry = media[sectionIndex]; if (rules.colour && entry && entry.images.length > 0) setGallery({ title: `${rules.labels.colour} ${sectionIndex + 1}`, images: entry.images }); }} onChange={(variations) => updateVariations(item.sessionId, item.seller, variations)} />
                {industry === "electronics-gadgets" ? (
                  <label className="flex min-h-11 items-center gap-2 rounded-lg border border-line/80 px-3 py-2 text-sm">
                    <input
                      type="checkbox"
                      checked={Boolean(item.seller.photoIdentifiesProduct)}
                      onChange={(event) => {
                        const next = { ...item.seller, photoIdentifiesProduct: event.target.checked };
                        updateSeller(item.sessionId, { photoIdentifiesProduct: event.target.checked });
                        setSellerErrors((current) => {
                          if (!current[item.sessionId]) return current;
                          const copy = { ...current };
                          delete copy[item.sessionId];
                          return copy;
                        });
                        void saveNotes(item, next).catch(() => undefined);
                      }}
                    />
                    <span>My photo clearly identifies the brand and model</span>
                  </label>
                ) : null}
                <ProductDetailsFields
                  compact
                  industry={industry}
                  values={item.seller.details ?? {}}
                  errors={sellerErrors[item.sessionId]}
                  productContext={{
                    industry,
                    notes: item.seller.notes,
                    details: item.seller.details,
                    hasIdentifyingPhoto: Boolean(item.seller.photoIdentifiesProduct && item.images.length > 0),
                  }}
                  onChange={(key, value) => {
                    updateDetail(item, key, value);
                    if (sellerErrors[item.sessionId]?.[key]) {
                      setSellerErrors((current) => {
                        const itemErrs = { ...(current[item.sessionId] ?? {}) };
                        delete itemErrs[key];
                        return { ...current, [item.sessionId]: itemErrs };
                      });
                    }
                  }}
                  onBlur={(key, value) => { persistDetails(item, updateDetail(item, key, value)); }}
                  onCommit={(key, value) => { persistDetails(item, { ...item.seller, details: { ...(detailsRef.current[item.sessionId] ?? item.seller.details ?? {}), [key]: value } }); }}
                />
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
                  <label className="flex shrink-0 items-start pt-1">
                    <input type="checkbox" aria-label={`Select ${draft?.name || "product"}`} checked={selectedIds.has(item.sessionId)} onChange={(event) => {
                      const checked = event.target.checked;
                      setSelectedIds((current) => {
                        const next = new Set(current);
                        if (checked) next.add(item.sessionId);
                        else next.delete(item.sessionId);
                        return next;
                      });
                    }} />
                  </label>
                  <div className="flex shrink-0 gap-1">
                    {(item.images.find((image) => image.isBaseline) ? [item.images.find((image) => image.isBaseline)!] : item.images.slice(0, 1)).map((image) => (
                      <img key={image.id} alt="" src={photoUrl(image.thumbKey)} className="h-14 w-14 rounded-lg object-cover outline outline-2 outline-offset-2 outline-emerald-500" />
                    ))}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate text-sm font-medium">{draft?.name || "Needs another try"}</p>
                    <p className="truncate text-xs text-muted">{draft?.subtitle || item.error}</p>
                    {draft?.priceKes ? <p className="text-sm">{formatMoney(Math.round(draft.priceKes * 100), currency === "GBP" ? "GBP" : "KES")}</p> : null}
                    {item.status === "failed" && item.error && draft?.subtitle ? <p className="text-xs text-sale">{item.error}</p> : null}
                    {actionStatusText(itemActionState[item.sessionId])}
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
                      onChange={async (next) => { await edit(item, next); }}
                      onApprove={() => void act(item, { action: "approve", jobId: item.jobId, key: "priceKes" }, `approve:${item.sessionId}:price`)}
                      onUpload={(colour, files) => upload(item.sessionId, files, colour)}
                      onRemovePhoto={(imageId) => removePhoto(item.sessionId, imageId)}
                      onBindFlush={(flush) => { flushReview.current = flush; }}
                      onSaveStateChange={(state) => {
                        reviewSaveStateRef.current = { ...reviewSaveStateRef.current, [item.sessionId]: state };
                        setReviewSaveState((current) => ({ ...current, [item.sessionId]: state }));
                      }}
                      memberPrices={memberPrices}
                      currency={currency}
                      industry={industry}
                      validationRequested={publishValidationIds.has(item.sessionId)}
                      slug={slug}
                      connectedChannels={channels}
                    />
                    {reviewSaveState[item.sessionId]?.saving ? <p className="text-xs text-muted">Saving changes…</p> : null}
                    {reviewSaveState[item.sessionId]?.dirty && !reviewSaveState[item.sessionId]?.saving ? <p className="text-xs text-muted">Unsaved changes will be saved automatically.</p> : null}
                    {reviewSaveState[item.sessionId]?.error ? <p className="text-xs text-sale">{reviewSaveState[item.sessionId]?.error}</p> : null}
                    {cardNote[item.sessionId] ? <Toast kind={cardNote[item.sessionId].kind} message={cardNote[item.sessionId].message} /> : null}
                  </div>
                ) : null}
                <div className="mt-3 flex flex-wrap items-center justify-end gap-2">
  {draft ? (
    <button
      type="button"
      className="h-11 rounded-full border border-line px-3 text-sm"
      onClick={() => void openReview(expanded ? "" : item.sessionId)}
    >
      {expanded ? "Hide" : "Review"}
    </button>
  ) : null}
  <button
    type="button"
    disabled={locks.busy(`save:${item.sessionId}`) || locks.busy(`keep:${item.sessionId}`)}
    className="h-11 rounded-full border border-line px-4 text-sm"
    onClick={() =>
      void (draft && item.jobId
        ? act(item, { action: "save", jobId: item.jobId, channel: "draft", publish: false }, `save:${item.sessionId}`)
        : keepItem(item))
    }
  >
    {locks.busy(`save:${item.sessionId}`) || locks.busy(`keep:${item.sessionId}`) ? "Saving…" : "Save draft"}
  </button>
  {draft ? (
    <button
      type="button"
      className="h-11 rounded-full border border-line px-3 text-sm"
      onClick={() => {
        const primary = item.images.find((image) => image.isBaseline) ?? item.images[0];
        setPreview({ draft, image: primary ? photoUrl(primary.thumbKey) : null });
      }}
    >
      Preview
    </button>
  ) : null}
  {draft ? (
    <details className="relative">
      <summary className="grid h-11 cursor-pointer list-none place-items-center rounded-full border border-line px-3 text-sm">
        <RefreshCw className={`h-4 w-4 ${locks.pending?.startsWith(`regen:${item.sessionId}`) ? "animate-spin" : ""}`} />
        <span className="sr-only">Regenerate</span>
      </summary>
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
            <button
              key={String(scope)}
              type="button"
              disabled={locks.busy(lockName)}
              className="block w-full rounded px-2 py-2 text-left disabled:opacity-50"
              onClick={() => {
                if (scope === "all" && socialCaptionsHaveEdited(draft.socialCaptions, connectedPlatforms)) {
                  setConfirmRegenCaptions({ item, lockName });
                  return;
                }
                void act(item, { action: "regenerate", sessionId: item.sessionId, scope, keys, overwriteCaptions: false }, lockName);
              }}
            >
              {locks.busy(lockName) ? "Working…" : label}
            </button>
          );
        })}
      </div>
    </details>
  ) : (
    <button
      type="button"
      className="grid h-11 w-11 place-items-center rounded-full border border-line"
      aria-label="Regenerate"
      disabled={locks.busy(`retry:${item.sessionId}`)}
      onClick={() => void act(item, { action: "retry", sessionId: item.sessionId }, `retry:${item.sessionId}`)}
    >
      <RefreshCw className={`h-4 w-4 ${locks.busy(`retry:${item.sessionId}`) ? "animate-spin" : ""}`} />
    </button>
  )}
  <button
    type="button"
    className="grid h-11 w-11 place-items-center rounded-full border border-line text-sale"
    aria-label="Delete product"
    onClick={() => setConfirmDelete(item)}
  >
    <Trash2 className="h-4 w-4" />
  </button>
  {draft ? (
    <details className="relative">
      <summary className="grid h-11 cursor-pointer list-none place-items-center rounded-full bg-ink px-4 text-sm text-canvas">
        Publish
      </summary>
      <div className="absolute right-0 z-30 mt-1 w-56 rounded-lg border border-line bg-canvas p-1 text-sm shadow">
        <button
          type="button"
          className="block w-full rounded px-2 py-2 text-left"
          onClick={() =>
            void act(item, { action: "save", jobId: item.jobId, channel: "website", publish: true }, `publish:${item.sessionId}`)
          }
        >
          Shop
        </button>
        <button
          type="button"
          disabled
          title={!channelConnected("instagram") ? "Connect Instagram in Settings" : "Publish to the shop first"}
          className="block w-full rounded px-2 py-2 text-left disabled:opacity-50"
        >
          <span className="block">Instagram</span>
          <span className="block text-[11px] text-muted">
            {!channelConnected("instagram") ? "Connect Instagram in Settings" : "Publish to the shop first"}
          </span>
        </button>
        <button
          type="button"
          disabled
          title={!channelConnected("facebook") ? "Connect Facebook in Settings" : "Publish to the shop first"}
          className="block w-full rounded px-2 py-2 text-left disabled:opacity-50"
        >
          <span className="block">Facebook</span>
          <span className="block text-[11px] text-muted">
            {!channelConnected("facebook") ? "Connect Facebook in Settings" : "Publish to the shop first"}
          </span>
        </button>
        <button
          type="button"
          className="block w-full rounded px-2 py-2 text-left"
          onClick={() =>
            void act(item, { action: "save", jobId: item.jobId, channel: "all", publish: true }, `publish:${item.sessionId}`)
          }
        >
          <span className="block">All</span>
          <span className="block text-[11px] text-muted">Publishes to the shop first, then connected channels</span>
        </button>
      </div>
    </details>
  ) : null}
</div>
                {confirmRegenCaptions?.item.sessionId === item.sessionId ? (
                  <div className="mt-3 space-y-2 rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-xs">
                    <p className="font-medium text-ink">
                      Regenerating all details can also refresh your edited social captions. Keep your edits or overwrite them?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        className="rounded-full border border-line bg-white px-3 py-1.5 text-xs"
                        onClick={() => setConfirmRegenCaptions(null)}
                      >
                        Cancel
                      </button>
                      <button
                        type="button"
                        className="rounded-full border border-ink bg-white px-3 py-1.5 text-xs"
                        onClick={() => {
                          const target = confirmRegenCaptions;
                          setConfirmRegenCaptions(null);
                          void act(
                            target.item,
                            { action: "regenerate", sessionId: target.item.sessionId, scope: "all", keys: [], overwriteCaptions: false },
                            target.lockName,
                          );
                        }}
                      >
                        Keep edited captions
                      </button>
                      <button
                        type="button"
                        className="rounded-full bg-ink px-3 py-1.5 text-xs text-canvas"
                        onClick={() => {
                          const target = confirmRegenCaptions;
                          setConfirmRegenCaptions(null);
                          void act(
                            target.item,
                            { action: "regenerate", sessionId: target.item.sessionId, scope: "all", keys: [], overwriteCaptions: true },
                            target.lockName,
                          );
                        }}
                      >
                        Overwrite edited captions
                      </button>
                    </div>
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
            <button
            type="button"
            className="h-12 w-full rounded-full bg-ink text-[var(--studio-active-text)] text-sm font-medium transition-opacity"
            onClick={() => continuePhotos()}
          >
            Continue
          </button>
          ) : (
            <button type="button" disabled={locks.busy("generate")} className="h-12 w-full rounded-full bg-ink text-sm text-canvas disabled:opacity-40" onClick={() => void generate()}>{locks.busy("generate") ? "Starting…" : "Generate"}</button>
          )}
        </div>
      ) : null}
      {gallery ? (
        <div className="fixed inset-0 z-40 grid place-items-end bg-black/50 sm:place-items-center" onClick={() => setGallery(null)}>
          <div className="max-h-[80dvh] w-full max-w-md overflow-auto rounded-t-2xl bg-canvas p-4 sm:rounded-2xl" onClick={(event) => event.stopPropagation()}>
            <div className="mb-3 flex items-center justify-between gap-3">
              <h2 className="text-base font-semibold">{gallery.title}</h2>
              <button type="button" className="grid h-11 w-11 place-items-center" onClick={() => setGallery(null)} aria-label="Close"><X className="h-4 w-4" /></button>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {gallery.images.map((src) => <img key={src} alt="" src={src} className="aspect-[4/5] w-full rounded-xl object-cover" />)}
            </div>
          </div>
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
      {discardPrompt ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-canvas p-4">
            <h2 className="text-base font-semibold">Discard {discardPrompt.count} {discardPrompt.noun}{discardPrompt.count === 1 ? "" : "s"}?</h2>
            <p className="mt-2 text-sm">This removes the generated result from this batch. A linked catalogue product is deleted only when that product was saved from this batch.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => { discardPrompt.resolve(false); setDiscardPrompt(null); }}>Cancel</button>
              <button type="button" className="h-11 rounded-full bg-sale px-4 text-sm text-white" onClick={() => { discardPrompt.resolve(true); setDiscardPrompt(null); }}>Discard</button>
            </div>
          </div>
        </div>
      ) : null}
      {leaveHref ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-canvas p-4">
            <h2 className="text-base font-semibold">Leave Product Studio?</h2>
            <p className="mt-2 text-sm">{leaveReady ? "Drafts are saved. Leave Product Studio?" : "You have unsaved generated products. Leaving Product Studio may cause you to lose these products. Are you sure you want to leave?"}</p>
            <div className="mt-4 flex flex-wrap justify-end gap-2">
              <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => { setLeaveHref(null); setLeaveReady(false); }}>Stay in Product Studio</button>
              {leaveReady ? (
                <button type="button" className="h-11 rounded-full bg-ink px-4 text-sm text-[#07111f]" onClick={() => { window.location.href = leaveHref; }}>Leave</button>
              ) : (
                <button type="button" disabled={bulkAction !== null} className="h-11 rounded-full border border-line px-4 text-sm disabled:opacity-50" onClick={() => void saveAllDrafts()}>{bulkAction === "save-all" ? "Saving…" : "Save all as drafts"}</button>
              )}
              {leaveReady ? null : <a className="inline-flex h-11 items-center rounded-full bg-ink px-4 text-sm text-canvas" href={leaveHref}>Leave without saving</a>}
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
