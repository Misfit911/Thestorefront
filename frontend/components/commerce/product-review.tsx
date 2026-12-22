"use client";

import { useEffect, useState } from "react";
import { populatedDetailGroups } from "@/lib/industries";
import { normalizeSocialCaptions, SOCIAL_PLATFORM_IDS, SOCIAL_PLATFORMS } from "@/lib/social-captions";

type Detail = {
  product: {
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
    details?: Record<string, string>;
    socialCaptions?: unknown;
  };
  colors: { id: string; name: string; hex: string }[];
  sizes: { label: string }[];
  stock: { colorName: string; sizeLabel: string; quantity: number; hidden: boolean }[];
  images: { image: string; alt: string; colorId: string | null }[];
  departments: { department: string; category: string }[];
  industry?: string;
};

function media(image: string) {
  return image ? `/api/media/${image.split("/").map(encodeURIComponent).join("/")}?w=400` : "";
}

function money(cents: number | null, currency: string) {
  if (cents == null) return "";
  const major = cents / 100;
  return currency === "GBP" ? `£${major.toLocaleString("en-GB")}` : `KES ${major.toLocaleString("en-KE")}`;
}

function Row({ label, value, multiline = false }: { label: string; value: string; multiline?: boolean }) {
  return (
    <label className="block text-sm">
      {label}
      {multiline ? (
        <textarea readOnly className="mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2" rows={4} value={value} />
      ) : (
        <input readOnly className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" value={value} />
      )}
    </label>
  );
}

export function ProductReview({ slug, id, currency = "KES" }: { slug: string; id: string; currency?: string }) {
  const [detail, setDetail] = useState<Detail | null>(null);
  const [error, setError] = useState<string | null>(null);
  useEffect(() => {
    let cancel = false;
    setDetail(null);
    setError(null);
    void fetch(`/api/studio/${slug}/products?id=${encodeURIComponent(id)}`)
      .then(async (response) => {
        if (!response.ok) throw new Error("Could not load this product");
        return (await response.json()) as Detail;
      })
      .then((json) => {
        if (!cancel) setDetail(json);
      })
      .catch((reason: unknown) => {
        if (!cancel) setError(reason instanceof Error ? reason.message : "Could not load this product");
      });
    return () => {
      cancel = true;
    };
  }, [slug, id]);
  if (error) return <p className="mt-3 text-sm text-sale">{error}</p>;
  if (!detail) return <p className="mt-3 text-sm text-muted">Loading product details…</p>;
  const product = detail.product;
  const colourName = new Map(detail.colors.map((color) => [color.id, color.name]));
  const stock = detail.stock.filter((row) => !row.hidden);
  return (
    <div className="mt-3 space-y-3 border-t border-line pt-3">
      <Row label="Name" value={product.name} />
      <Row label="Subtitle" value={product.subtitle} />
      <Row label={currency === "GBP" ? "Price in pounds" : "Price in KES"} value={money(product.priceCents, currency)} />
      <Row label={currency === "GBP" ? "Compare-at price in pounds" : "Compare-at price in KES"} value={money(product.compareAtPriceCents, currency)} />
      <Row label="Members only" value={product.membersOnly ? "Yes" : "No"} />
      <p className="text-sm text-muted">Members pay the set price. Everyone else pays the compare-at price.</p>
      <Row label="Badge" value={product.badge ?? ""} />
      {detail.industry === "apparel" || !detail.industry ? (
        <>
          <Row label="Gender" value={product.gender} />
          <Row label="Kids product" value={product.kids ? "Yes" : "No"} />
        </>
      ) : null}
      <Row label="Description" value={product.description} />
      {populatedDetailGroups(product.details, detail.industry || "apparel").map(({ group, items }) => (
        <div key={group} className="space-y-2">
          <p className="text-xs font-medium tracking-wide text-muted uppercase">{group}</p>
          {items.map((item) => (
            <Row key={item.key} label={item.label} value={item.value} />
          ))}
        </div>
      ))}
      <Row label="Tags" value={product.tags.join(", ")} />
      <div>
        <p className="text-sm font-medium">Departments and categories</p>
        {detail.departments.length === 0 ? <p className="mt-1 text-sm">—</p> : null}
        {detail.departments.map((entry) => (
          <p key={`${entry.department}-${entry.category}`} className="mt-1 text-sm">{entry.department} · {entry.category}</p>
        ))}
      </div>
      <div>
        <p className="text-sm font-medium">Colours</p>
        {detail.colors.length === 0 ? <p className="mt-1 text-sm">—</p> : null}
        {detail.colors.map((color) => (
          <p key={color.id} className="mt-1 flex items-center gap-2 text-sm">
            <span className="inline-block h-4 w-4 rounded-full border border-line" style={{ background: color.hex }} />
            {color.name} · {color.hex}
          </p>
        ))}
      </div>
      <div>
        <p className="text-sm font-medium">Sizes</p>
        <p className="mt-1 text-sm">{detail.sizes.map((size) => size.label).filter(Boolean).join(", ") || "—"}</p>
      </div>
      <div>
        <p className="text-sm font-medium">Stock by colour and size</p>
        <p className="mt-1 text-xs text-muted">Available to sell for that colour and size.</p>
        {stock.length === 0 ? <p className="mt-1 text-sm">—</p> : null}
        {stock.map((row) => (
          <p key={`${row.colorName}|${row.sizeLabel}`} className="mt-1 text-sm">{[row.colorName, row.sizeLabel].filter(Boolean).join(" / ") || "One option"} · {row.quantity}</p>
        ))}
      </div>
      <div className="space-y-2">
        <p className="text-sm font-medium">Images</p>
        {detail.images.length === 0 ? <p className="text-sm">—</p> : null}
        <div className="flex gap-2 overflow-x-auto">
          {detail.images.map((image) => (
            <figure key={image.image} className="w-16 shrink-0">
              <img alt={image.alt} src={media(image.image)} className="h-16 w-16 rounded-lg object-cover" />
              <figcaption className="mt-1 truncate text-[10px] text-muted">{image.colorId ? colourName.get(image.colorId) ?? "" : ""}</figcaption>
            </figure>
          ))}
        </div>
      </div>
      <Row label="Delivery and returns" value={product.deliveryReturns} />
      <Row label="SKU" value={product.sku} />
      <Row label="Barcode" value={product.barcode} />
      <Row label="Weight" value={product.weight} />
      <Row label="SEO title" value={product.seoTitle} />
      <Row label="SEO description" value={product.seoDescription} />
      <Row label="Marketing" value={product.marketing} />
      {(() => {
        const captions = normalizeSocialCaptions(product.socialCaptions);
        const entries = SOCIAL_PLATFORM_IDS.map((platform) => ({
          platform,
          label: SOCIAL_PLATFORMS[platform].label,
          text: captions[platform]?.text ?? "",
        })).filter((entry) => entry.text.trim());
        if (entries.length === 0) return null;
        return (
          <div className="space-y-2 border-t border-line pt-3">
            <p className="text-sm font-medium">Social captions</p>
            {entries.map((entry) => (
              <Row key={entry.platform} label={entry.label} value={entry.text} multiline />
            ))}
          </div>
        );
      })()}
    </div>
  );
}
