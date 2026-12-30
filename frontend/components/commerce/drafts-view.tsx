"use client";

import imageCompression from "browser-image-compression";
import { Trash2 } from "lucide-react";
import { useCallback, useEffect, useRef, useState } from "react";
import { publishValidationFields, publishValidationMessage, ReviewFields, type ReviewCatalogue, type ReviewImage } from "@/components/commerce/review-fields";
import { Toast } from "@/components/commerce/toast";
import { approveField, stockIsSellable, effectiveAttributes, stockMatrix, type CommerceDraft, type FieldSource } from "@/lib/commerce/draft";
import { variantRules } from "@/lib/industries";
import { useActionLocks } from "@/lib/commerce/lock";
import type { StudioProductRow } from "@/lib/commerce/product-list";
import { DEMO_DELIVERY_RETURNS } from "@/lib/policy";
import { MAX_PRODUCT_IMAGES } from "@/lib/stores";
import {
  normalizeSocialCaptions,
  SOCIAL_PLATFORM_IDS,
  SOCIAL_PLATFORMS,
  validateSocialCaption,
} from "@/lib/social-captions";

function media(image: string) {
  const trimmed = image.trim();
  if (!trimmed) return "";
  if (trimmed.startsWith("http://") || trimmed.startsWith("https://") || trimmed.startsWith("/")) return trimmed;
  return `/api/media/${trimmed.split("/").map(encodeURIComponent).join("/")}?w=400`;
}

type Detail = {
  product: {
    id: string;
    name: string;
    subtitle: string;
    description: string;
    deliveryReturns: string;
    priceCents: number;
    compareAtPriceCents: number | null;
    membersOnly: boolean;
    badge: string | null;
    gender: string;
    kids: boolean;
    tags: string[];
    sku: string;
    barcode: string;
    weight: string;
    seoTitle: string;
    seoDescription: string;
    marketing: string;
    details?: Record<string, unknown> | null;
    socialCaptions?: unknown;
  };
  colors: { id: string; name: string; hex: string }[];
  sizes: { label: string }[];
  stock: { colorName: string; sizeLabel: string; quantity: number; hidden: boolean }[];
  images: { id: string; image: string; alt: string; colorId: string | null }[];
  departments: { department: string; category: string }[];
};

type Kept = {
  deliveryReturns: string;
  sku: string;
  barcode: string;
  weight: string;
  seoTitle: string;
  seoDescription: string;
  marketing: string;
  hidden: Record<string, boolean>;
};

function detailRecord(value: unknown) {
  if (!value || typeof value !== "object") return {};
  const details: Record<string, string> = {};
  for (const [key, item] of Object.entries(value as Record<string, unknown>)) {
    if (typeof item === "string") details[key] = item;
  }
  return details;
}

function mark(empty: boolean): FieldSource {
  return empty ? "missing" : "edited";
}

function genderOf(value: string): CommerceDraft["gender"] {
  return value === "men" || value === "women" ? value : "unisex";
}

function variantKey(colorName: string, sizeLabel: string) {
  return `${colorName.trim().toLowerCase()}|${sizeLabel.trim().toLowerCase()}`;
}

function fromDetail(detail: Detail): { draft: CommerceDraft; images: ReviewImage[]; kept: Kept } {
  const colourName = new Map(detail.colors.map((color) => [color.id, color.name]));
  const colours = detail.colors.map((color) => ({ name: color.name, hex: color.hex || "#111111" }));
  const sizes = detail.sizes.map((size) => size.label);
  const stock = detail.stock.map((row) => ({ colorName: row.colorName, sizeLabel: row.sizeLabel, quantity: row.quantity }));
  const departments = detail.departments.map((entry) => ({ department: entry.department, category: entry.category }));
  const tags = detail.product.tags ?? [];
  const priceKes = detail.product.priceCents > 0 ? detail.product.priceCents / 100 : null;
  const compareAtKes = detail.product.compareAtPriceCents == null ? null : detail.product.compareAtPriceCents / 100;
  const badge = detail.product.badge ?? "";
  const hidden: Record<string, boolean> = {};
  for (const row of detail.stock) hidden[variantKey(row.colorName, row.sizeLabel)] = row.hidden;
  const draft: CommerceDraft = {
    name: detail.product.name,
    subtitle: detail.product.subtitle,
    description: detail.product.description,
    deliveryReturns: detail.product.deliveryReturns,
    priceKes,
    compareAtKes,
    membersOnly: detail.product.membersOnly,
    badge,
    gender: genderOf(detail.product.gender),
    kids: detail.product.kids,
    tags,
    departments,
    colours,
    sizes,
    stock,
    sku: detail.product.sku,
    barcode: detail.product.barcode,
    weight: detail.product.weight,
    seoTitle: detail.product.seoTitle,
    seoDescription: detail.product.seoDescription,
    marketing: detail.product.marketing,
    details: detailRecord(detail.product.details),
    socialCaptions: normalizeSocialCaptions(detail.product.socialCaptions),
    imageLinks: [],
    fields: {
      name: mark(!detail.product.name.trim()),
      subtitle: mark(!detail.product.subtitle.trim()),
      description: mark(!detail.product.description.trim()),
      priceKes: mark(priceKes == null),
      compareAtKes: mark(compareAtKes == null),
      membersOnly: "edited",
      badge: mark(!badge.trim()),
      gender: "edited",
      kids: "edited",
      tags: mark(tags.length === 0),
      departments: mark(departments.length === 0),
      colours: mark(colours.length === 0),
      sizes: mark(sizes.length === 0),
      stock: mark(stock.length === 0),
      details: mark(Object.values(detailRecord(detail.product.details)).every((value) => !value.trim())),
      socialCaptions: mark(Object.keys(normalizeSocialCaptions(detail.product.socialCaptions)).length === 0),
    },
  };
  const images = detail.images.map((image, index) => ({
    id: image.id,
    thumbKey: image.image,
    colourName: (image.colorId ? colourName.get(image.colorId) : "") || colours[0]?.name || "",
    isBaseline: index === 0,
  }));
  return {
    draft,
    images,
    kept: {
      deliveryReturns: detail.product.deliveryReturns,
      sku: detail.product.sku,
      barcode: detail.product.barcode,
      weight: detail.product.weight,
      seoTitle: detail.product.seoTitle,
      seoDescription: detail.product.seoDescription,
      marketing: detail.product.marketing,
      hidden,
    },
  };
}

function departmentSlug(catalogue: ReviewCatalogue[], value: string) {
  const key = value.trim().toLowerCase();
  const match = catalogue.find((item) => item.slug.toLowerCase() === key || item.name.toLowerCase() === key);
  return match?.slug ?? value.trim();
}

function hexOf(value: string) {
  return /^#[0-9a-fA-F]{6}$/.test(value) ? value : "#111111";
}

function renameImages(images: ReviewImage[], previous: { name: string }[], next: { name: string }[]) {
  if (previous.length === next.length) {
    const map = new Map<string, string>();
    for (let index = 0; index < previous.length; index += 1) {
      const before = previous[index]?.name ?? "";
      const after = next[index]?.name ?? "";
      if (before.trim().toLowerCase() !== after.trim().toLowerCase()) map.set(before.trim().toLowerCase(), after);
    }
    if (map.size === 0) return images;
    return images.map((image) => {
      const after = map.get(image.colourName.trim().toLowerCase());
      return after === undefined ? image : { ...image, colourName: after };
    });
  }
  const names = new Set(next.map((colour) => colour.name.trim().toLowerCase()).filter(Boolean));
  const fallback = next.find((colour) => colour.name.trim())?.name ?? "";
  return images.map((image) => {
    const key = image.colourName.trim().toLowerCase();
    if (key && names.has(key)) return image;
    return { ...image, colourName: fallback };
  });
}

function productPayload(id: string, draft: CommerceDraft, images: ReviewImage[], kept: Kept, catalogue: ReviewCatalogue[], active: boolean, industry = "apparel") {
  const colours = draft.colours.filter((colour) => colour.name.trim()).map((colour) => ({ name: colour.name.trim(), hex: hexOf(colour.hex) }));
  const fallbackSizes = draft.sizes.map((size) => size.trim()).filter(Boolean);
  const sizeLabels = [...new Set((colours.length > 0 ? colours : [{ name: "" }]).flatMap((colour) => {
    const key = colour.name.trim().toLowerCase();
    const rows = draft.stock.filter((row) => row.colorName.trim().toLowerCase() === key);
    const labels = [...new Set(rows.map((row) => row.sizeLabel.trim()).filter(Boolean))];
    return labels.length > 0 ? labels : fallbackSizes;
  }))];
  const departments = draft.departments
    .map((entry) => ({ department: departmentSlug(catalogue, entry.department), category: entry.category.trim() }))
    .filter((entry) => entry.department && entry.category);
  const matrix = stockMatrix(colours, fallbackSizes, draft.stock);
  const photos = images.filter((image) => image.thumbKey.trim()).map((image) => ({
    image: image.thumbKey.trim(),
    alt: draft.name.trim(),
    colorName: image.colourName.trim() || null,
  }));
  const links = (draft.imageLinks ?? []).flatMap((group) =>
    group.links.map((link) => link.trim()).filter(Boolean).map((link) => ({
      image: link,
      alt: draft.name.trim(),
      colorName: group.colorName.trim() || null,
    })),
  );
  return {
    id,
    name: draft.name.trim(),
    subtitle: draft.subtitle.trim(),
    description: draft.description.trim(),
    variantAttributes: effectiveAttributes(draft, industry),
    deliveryReturns: kept.deliveryReturns.trim() || DEMO_DELIVERY_RETURNS,
    priceKes: draft.priceKes ?? 0,
    compareAtKes: draft.compareAtKes,
    membersOnly: draft.membersOnly,
    badge: draft.badge.trim() || null,
    gender: draft.gender,
    kids: draft.kids,
    active,
    tags: draft.tags,
    sku: kept.sku,
    barcode: kept.barcode,
    weight: kept.weight,
    seoTitle: kept.seoTitle,
    seoDescription: kept.seoDescription,
    marketing: kept.marketing,
    details: draft.details ?? {},
    socialCaptions: draft.socialCaptions ?? {},
    departments,
    colors: colours,
    sizes: sizeLabels.map((label) => ({ label })),
    stock: matrix.map((row) => ({
      colorName: row.colorName,
      sizeLabel: row.sizeLabel,
      quantity: row.quantity,
      hidden: kept.hidden[variantKey(row.colorName, row.sizeLabel)] ?? false,
    })),
    images: [...photos, ...links],
  };
}

type PublishChannel = "website" | "instagram" | "facebook" | "x" | "all";
type ChannelRow = { provider: string; connected: boolean };
type Note = { kind: "success" | "error" | "warning"; message: string };

const CHANNEL_LABEL: Record<string, string> = {
  website: "Website",
  instagram: "Instagram",
  facebook: "Facebook",
  x: "X",
  all: "All",
};

export function DraftsView({ slug, products, catalogue, memberPrices = true, currency = "KES", industry = "apparel" }: { slug: string; products: StudioProductRow[]; catalogue: ReviewCatalogue[]; memberPrices?: boolean; currency?: string; industry?: string }) {
  const [rows, setRows] = useState(products);
  const [open, setOpen] = useState<string | null>(null);
  const [channels, setChannels] = useState<ChannelRow[]>([]);
  const [confirmDelete, setConfirmDelete] = useState<StudioProductRow | null>(null);
  const [notice, setNotice] = useState<Note | null>(null);
  const [deleting, setDeleting] = useState(false);
  useEffect(() => {
    let cancelled = false;
    void fetch(`/api/studio/${encodeURIComponent(slug)}/channels`)
      .then((response) => (response.ok ? response.json().catch(() => null) : null))
      .then((json: { channels?: ChannelRow[] } | null) => {
        if (!cancelled && json && Array.isArray(json.channels)) setChannels(json.channels);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [slug]);
  async function removeDraft(product: StudioProductRow) {
    setDeleting(true);
    setNotice(null);
    try {
      const key = crypto.randomUUID();
      const response = await fetch(`/api/studio/${slug}/products`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify({ action: "delete", id: product.id, idempotencyKey: key }),
      });
      const json = (await response.json()) as { error?: string };
      if (!response.ok) {
        setNotice({ kind: "error", message: json.error || "The draft could not be deleted" });
        return;
      }
      setOpen((current) => (current === product.id ? null : current));
      setRows((current) => current.filter((row) => row.id !== product.id));
      setConfirmDelete(null);
    } catch (reason) {
      setNotice({ kind: "error", message: reason instanceof Error ? reason.message : "The draft could not be deleted" });
    } finally {
      setDeleting(false);
    }
  }
  const channelState = (provider: string) => channels.find((c) => c.provider === provider);
  const destinations: { key: PublishChannel; label: string; disabled: boolean; hint?: string }[] = [
    { key: "website", label: "Shop", disabled: false },
    {
      key: "instagram",
      label: "Instagram",
      disabled: true,
      hint: !channelState("instagram")?.connected ? "Connect Instagram in Settings" : "Publish to the shop first",
    },
    {
      key: "facebook",
      label: "Facebook",
      disabled: true,
      hint: !channelState("facebook")?.connected ? "Connect Facebook in Settings" : "Publish to the shop first",
    },
    { key: "all", label: "All", disabled: false, hint: "Publishes to the shop first, then connected channels" },
  ];
  return (
    <div className="space-y-3">
      <h1 className="text-lg font-semibold">Drafts</h1>
      {notice ? <Toast kind={notice.kind} message={notice.message} onClose={() => setNotice(null)} /> : null}
      {rows.length === 0 ? <p className="text-sm text-muted">No drafts yet.</p> : null}
      {rows.map((product) => {
        const expanded = open === product.id;
        return (
          <article key={product.id} className="rounded-2xl border border-line p-3">
            <div className="flex gap-3">
              {product.image ? <img alt="" src={media(product.image)} className="h-14 w-14 rounded-lg object-cover" /> : <span className="grid h-14 w-14 place-items-center rounded-lg bg-canvas text-xs text-muted">No image</span>}
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">{product.name}</p>
                <p className="truncate text-xs text-muted">{product.subtitle}</p>
                <p className="text-sm">{currency === "GBP" ? "£" : "KES "}{(product.priceCents / 100).toLocaleString(currency === "GBP" ? "en-GB" : "en-KE")}</p>
              </div>
              <button type="button" className="grid h-11 w-11 shrink-0 place-items-center rounded-full border border-line text-sale" aria-label={`Delete ${product.name}`} onClick={() => setConfirmDelete(product)}><Trash2 className="h-4 w-4" /></button>
              <button type="button" className="h-11 shrink-0 rounded-full border border-line px-3 text-sm" onClick={() => setOpen(expanded ? null : product.id)}>{expanded ? "Hide" : "Review"}</button>
            </div>
            {expanded ? (
              <DraftEditor
                slug={slug}
                id={product.id}
                catalogue={catalogue}
                channels={channels}
                destinations={destinations}
                onSaved={(next) => setRows((current) => current.map((row) => row.id === product.id ? { ...row, ...next } : row))}
                memberPrices={memberPrices}
                currency={currency}
                industry={industry}
                onPublished={(note) => {
                  setOpen(null);
                  setRows((current) => current.filter((row) => row.id !== product.id));
                  setNotice(note);
                }}
              />
            ) : null}
          </article>
        );
      })}
      {confirmDelete ? (
        <div className="fixed inset-0 z-40 grid place-items-center bg-black/50 p-4">
          <div className="w-full max-w-sm rounded-2xl bg-canvas p-4">
            <h2 className="text-base font-semibold">Delete draft</h2>
            <p className="mt-2 text-sm">Delete {confirmDelete.name || "this draft"}? It is removed from drafts and is not added to products.</p>
            <div className="mt-4 flex justify-end gap-2">
              <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => setConfirmDelete(null)}>Cancel</button>
              <button type="button" disabled={deleting} className="h-11 rounded-full bg-sale px-4 text-sm text-white disabled:opacity-40" onClick={() => void removeDraft(confirmDelete)}>{deleting ? "Deleting…" : "Delete"}</button>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}

function DraftEditor({
  slug,
  id,
  catalogue,
  channels,
  destinations,
  memberPrices = true,
  currency = "KES",
  industry = "apparel",
  onSaved,
  onPublished,
}: {
  slug: string;
  id: string;
  catalogue: ReviewCatalogue[];
  channels: ChannelRow[];
  destinations: { key: PublishChannel; label: string; disabled: boolean; hint?: string }[];
  memberPrices?: boolean;
  currency?: string;
  industry?: string;
  onSaved: (next: Pick<StudioProductRow, "name" | "subtitle" | "priceCents" | "image">) => void;
  onPublished: (note: Note) => void;
}) {
  const [draft, setDraft] = useState<CommerceDraft | null>(null);
  const [images, setImages] = useState<ReviewImage[]>([]);
  const [kept, setKept] = useState<Kept | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [note, setNote] = useState<Note | null>(null);
  const menu = useRef<HTMLDetailsElement>(null);
  const [busyPhoto, setBusyPhoto] = useState(false);
  const draftRef = useRef<CommerceDraft | null>(null);
  const imagesRef = useRef<ReviewImage[]>([]);
  const keptRef = useRef<Kept | null>(null);
  const flushRef = useRef<(() => Promise<CommerceDraft | void>) | null>(null);
  const [publishValidationRequested, setPublishValidationRequested] = useState(false);
  const locks = useActionLocks();

  useEffect(() => {
    let cancel = false;
    setDraft(null);
    setError(null);
    void fetch(`/api/studio/${slug}/products?id=${encodeURIComponent(id)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load this product");
        return (await response.json()) as Detail;
      })
      .then((json) => {
        if (cancel) return;
        const loaded = fromDetail(json);
        draftRef.current = loaded.draft;
        imagesRef.current = loaded.images;
        keptRef.current = loaded.kept;
        setDraft(loaded.draft);
        setImages(loaded.images);
        setKept(loaded.kept);
      })
      .catch((reason: unknown) => {
        if (!cancel) setError(reason instanceof Error ? reason.message : "Could not load this product");
      });
    return () => {
      cancel = true;
    };
  }, [slug, id]);

  const onChange = useCallback((next: CommerceDraft) => {
    const previous = draftRef.current;
    if (previous) {
      const renamed = renameImages(imagesRef.current, previous.colours, next.colours);
      imagesRef.current = renamed;
      setImages(renamed);
    }
    draftRef.current = next;
    setDraft(next);
  }, []);

  const onApprove = useCallback(() => {
    const current = draftRef.current;
    if (!current) return;
    const next = approveField(current, "priceKes");
    draftRef.current = next;
    setDraft(next);
  }, []);

  function replaceImages(next: ReviewImage[]) {
    imagesRef.current = next;
    setImages(next);
  }

  async function upload(colour: string, files: FileList | null) {
    if (!files?.length || busyPhoto) return;
    const name = colour.trim();
    if (!name) return;
    setBusyPhoto(true);
    setNote(null);
    try {
      const used = imagesRef.current.filter((image) => image.colourName.toLowerCase() === name.toLowerCase()).length;
      const room = Math.max(0, MAX_PRODUCT_IMAGES - used);
      let next = imagesRef.current;
      for (const file of [...files].slice(0, room)) {
        const compressed = await imageCompression(file, { maxSizeMB: 1, maxWidthOrHeight: 1500, useWebWorker: true, fileType: "image/webp" });
        const form = new FormData();
        form.set("file", compressed, "photo.webp");
        const response = await fetch(`/api/studio/${slug}/products`, { method: "POST", body: form });
        const json = (await response.json()) as { key?: string; error?: string };
        if (!response.ok || !json.key) throw new Error(json.error || "The photograph could not be saved");
        next = [...next, { id: crypto.randomUUID(), thumbKey: json.key, colourName: name, isBaseline: next.length === 0 }];
      }
      replaceImages(next);
    } catch (reason) {
      setNote({ kind: "error", message: reason instanceof Error ? reason.message : "Save the photo as a JPEG and try again." });
    } finally {
      setBusyPhoto(false);
    }
  }

  async function persist(channel: "draft" | PublishChannel) {
    const stored = keptRef.current;
    if (!stored) return;
    const publish = channel !== "draft";
    const lockName = publish ? `publish:${id}:${channel}` : `save:${id}`;
    await locks.run(lockName, async () => {
      try {
      const flushed = await flushRef.current?.();
      const current = flushed ?? draftRef.current;
      if (!current || !keptRef.current) return;
      const colours = current.colours.filter((colour) => colour.name.trim());
      const sizes = current.sizes.map((size) => size.trim()).filter(Boolean);
      const departments = current.departments.filter((entry) => entry.department.trim() && entry.category.trim());
      const hasPhoto = imagesRef.current.some((image) => image.thumbKey.trim()) || (current.imageLinks ?? []).some((group) => group.links.some((link) => link.trim()));
      const rules = variantRules(industry, effectiveAttributes(current, industry));
      if (publish) {
        setPublishValidationRequested(true);
        const invalid = publishValidationFields(current, industry);
        if (invalid.size > 0) {
          setNote({ kind: "error", message: publishValidationMessage(invalid) });
          return;
        }
      }
      if (!current.name.trim() || !current.subtitle.trim() || !current.description.trim() || !current.priceKes || departments.length === 0 || (rules.colour && colours.length === 0) || (rules.size && sizes.length === 0)) {
        setNote({ kind: "error", message: "Name, subtitle, description, price, department, and a stock quantity are required." });
        return;
      }
      if (!hasPhoto) {
        setNote({ kind: "error", message: "Add a photograph before saving." });
        return;
      }
      if (publish && !stockIsSellable(current, rules)) {
        setNote({ kind: "error", message: "Enter a stock quantity above 0 before publishing." });
        return;
      }
      const shopUrlPreview = typeof window !== "undefined" ? `${window.location.origin}/${slug}/p/${id}` : undefined;
      const captionPlatforms =
        channel === "instagram" || channel === "facebook"
          ? [channel]
          : SOCIAL_PLATFORM_IDS.filter((platform) => channels.some((row) => row.provider === platform && row.connected));
      for (const platform of captionPlatforms) {
        const text = current.socialCaptions?.[platform]?.text ?? "";
        if (!text.trim()) continue;
        const check = validateSocialCaption(platform, text, { shopUrl: shopUrlPreview, forPublish: publish });
        if (!check.valid) {
          setNote({ kind: "error", message: `${SOCIAL_PLATFORMS[platform].label} caption: ${check.errors[0]}` });
          return;
        }
      }
      setNote(null);
      const listed = channel === "website" || channel === "all";
      const product = productPayload(id, current, imagesRef.current, keptRef.current, catalogue, listed, industry);
      const key = crypto.randomUUID();
      const response = await fetch(`/api/studio/${slug}/products`, {
        method: "POST",
        headers: { "content-type": "application/json", "idempotency-key": key },
        body: JSON.stringify(publish ? { action: "publish", product, channel, idempotencyKey: key } : { action: "update", product, idempotencyKey: key }),
      });
      const json = (await response.json()) as { error?: string; active?: boolean; results?: { ok: boolean; detail: string }[] };
      if (!response.ok) {
        setNote({ kind: "error", message: json.error || "The product could not be saved" });
        return;
      }
      if (publish) {
        const message = json.results?.map((result) => result.detail).filter(Boolean).join(" ") || "Published.";
        const kind = json.results?.some((result) => !result.ok) ? "warning" : "success";
        if (json.active) {
          onPublished({ kind, message });
          return;
        }
        setNote({ kind, message });
        return;
      }
      const image = imagesRef.current[0]?.thumbKey || product.images[0]?.image || "";
      onSaved({
        name: product.name,
        subtitle: product.subtitle,
        priceCents: Math.round(product.priceKes * 100),
        image,
      });
      setNote({ kind: "success", message: "Draft saved." });
      } catch (reason) {
        setNote({ kind: "error", message: reason instanceof Error ? reason.message : "The product could not be saved" });
      }
    });
  }

  if (error) return <p className="mt-3 text-sm text-sale">{error}</p>;
  if (!draft || !kept) return <p className="mt-3 text-sm text-muted">Loading product details…</p>;
  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3">
      <ReviewFields
        draft={draft}
        catalogue={catalogue}
        images={images}
        busy={busyPhoto}
        onChange={onChange}
        onApprove={onApprove}
        onUpload={upload}
        memberPrices={memberPrices}
        currency={currency}
        industry={industry}
        validationRequested={publishValidationRequested}
        slug={slug}
        connectedChannels={channels}
        shopUrlPreview={typeof window !== "undefined" ? `${window.location.origin}/${slug}/p/${id}` : undefined}
        onRemovePhoto={async (imageId) => {
          const next = imagesRef.current.filter((image) => image.id !== imageId);
          if (next[0] && !next.some((image) => image.isBaseline)) next[0] = { ...next[0], isBaseline: true };
          replaceImages(next);
        }}
        onBindFlush={(flush) => {
          flushRef.current = flush;
        }}
        imageSrc={media}
      />
      <div className="flex flex-wrap items-center gap-2">
        <button type="button" disabled={locks.busy(`save:${id}`)} className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => void persist("draft")}>{locks.busy(`save:${id}`) ? "Saving…" : "Save draft"}</button>
        <details ref={menu} className="relative">
          <summary className="grid h-11 cursor-pointer list-none place-items-center rounded-full bg-ink px-4 text-sm text-[#07111f]" onClick={(event) => { if (locks.pending?.startsWith(`publish:${id}`)) event.preventDefault(); }}>{locks.pending?.startsWith(`publish:${id}`) ? "Publishing…" : "Publish"}</summary>
          <div className="absolute right-0 z-30 mt-1 w-56 rounded-lg border border-line bg-canvas p-1 text-sm shadow">
            {destinations.map((channel) => (
              <button key={channel.key} type="button" disabled={channel.disabled || Boolean(locks.pending?.startsWith(`publish:${id}`))} title={channel.hint} className="block w-full rounded px-2 py-2 text-left disabled:opacity-50" onClick={() => { if (channel.disabled) return; menu.current?.removeAttribute("open"); void persist(channel.key); }}>
                <span className="block">{channel.label}</span>
                {channel.hint ? <span className="block text-[11px] text-muted">{channel.hint}</span> : null}
              </button>
            ))}
          </div>
        </details>
      </div>
      {note ? <Toast kind={note.kind} message={note.message} onClose={() => setNote(null)} /> : null}
    </div>
  );
}
