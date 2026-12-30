"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { formatMoney } from "@/lib/money";
import { bagDeliveryDurationNote } from "@/lib/policy";
import { unitPriceCents } from "@/lib/pricing";
import { sortSizes } from "@/lib/sizes";
import { selectionQuantity, variantQuantity } from "@/lib/stock";
import { MediaImage } from "@/components/media-image";
import { DeliveryEstimate } from "@/components/storefront/DeliveryEstimate";
import { useStore } from "@/components/storefront/context";
import { Footer } from "@/components/storefront/footer";
import { IconHeart } from "@/components/storefront/icons";
import { ProductPrice } from "@/components/storefront/price";
import { BackLink } from "@/components/storefront/sheet";
import { LocationAccordion, ProductDescription, ServiceBookingFlow, ShareProduct } from "@/components/storefront/overlays";

const tap = "transition-transform active:scale-95 motion-reduce:transform-none";
const primary = `min-h-14 w-full rounded-full bg-ink px-6 text-base font-bold text-canvas disabled:opacity-50 ${tap}`;

export function ProductSheet({ productId }: { productId: string }) {
  const store = useStore();
  const product = store.data.products.find((item) => item.id === productId);
  const [size, setSize] = useState<string | null>(null);
  const [color, setColor] = useState<string | null>(product?.colors[0]?.name ?? null);
  const [imageIndex, setImageIndex] = useState(0);
  const [sizeError, setSizeError] = useState(false);
  const [stockError, setStockError] = useState<string | null>(null);
  const swipeStart = useRef<number | null>(null);
  const sizeRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    setSize(null);
    setColor(product?.colors[0]?.name ?? null);
    setSizeError(false);
    setStockError(null);
  }, [productId, product?.colors]);

  useEffect(() => {
    setImageIndex(0);
  }, [color, productId]);

  if (!product) {
    return (
      <div className="p-6">
        <BackLink onClick={store.back} />
        <p className="mt-6 text-base">This product is no longer available.</p>
      </div>
    );
  }

  const saved = store.favourites.includes(product.id);
  const selectedColor = product.colors.find((entry) => entry.name === color) ?? product.colors[0];
  const images = product.images.filter((image) => !selectedColor || image.colorId === selectedColor.id || image.colorId == null);
  const gallery = images.length > 0 ? images : product.images;
  const index = Math.min(imageIndex, Math.max(gallery.length - 1, 0));
  const activeImage = gallery[index];
  const currency = store.data.settings.currency === "GBP" ? "GBP" : "KES";
  const price = formatMoney(unitPriceCents(product, Boolean(store.member)), currency);
  const needsSize = product.sizes.length > 0 && !size;
  const soldOut = product.sizes.length === 0 && (selectionQuantity(product, color, null) ?? 0) < 1;

  function swipeTo(event: ReactPointerEvent<HTMLDivElement>) {
    const start = swipeStart.current;
    swipeStart.current = null;
    if (start == null || gallery.length < 2) return;
    const delta = event.clientX - start;
    if (Math.abs(delta) < 40) return;
    setImageIndex(Math.min(gallery.length - 1, Math.max(0, index + (delta < 0 ? 1 : -1))));
  }

  function add() {
    if (!product) return;
    if (needsSize) {
      setSizeError(true);
      sizeRef.current?.scrollIntoView({ behavior: "smooth", block: "center" });
      return;
    }
    const available = selectionQuantity(product, color, size);
    const key = `${product.id}|${size ?? ""}|${color ?? ""}`;
    const inBag = store.bag.find((line) => line.key === key)?.quantity ?? 0;
    if (available == null || available - inBag < 1) {
      setStockError(available && available > 0 ? `Only ${available} available, and they are already in your bag.` : "That option is sold out.");
      return;
    }
    setStockError(null);
    if ("vibrate" in navigator) navigator.vibrate(12);
    store.addToBag({ productId: product.id, size, color });
  }

  const photo = (className: string) => (
    <div className={`relative touch-pan-y bg-canvas ${className}`} onPointerDown={(event) => { swipeStart.current = event.clientX; }} onPointerUp={swipeTo}>
      {activeImage ? <MediaImage src={activeImage.image} alt={activeImage.alt || product.name} className="aspect-square max-h-[72vh] w-full object-contain" /> : null}
      {gallery.length > 1 ? <span className="absolute bottom-3 left-3 rounded-full bg-black/70 px-3 py-1 text-sm text-white">{index + 1} / {gallery.length}</span> : null}
      <ShareProduct slug={store.data.settings.slug} productId={product.id} name={product.name} />
    </div>
  );

  return (
    <div className="flex h-full min-h-0 flex-col md:grid md:grid-cols-2">
      {photo("hidden md:flex md:h-full md:items-center md:p-10")}
      <div className="min-h-0 flex-1 overflow-y-auto md:h-full">
        <div className="px-5 pt-4">
          <BackLink onClick={store.back} />
        </div>
        {photo("mt-3 md:hidden")}
        {gallery.length > 1 ? (
          <div className="no-scrollbar flex gap-2 overflow-x-auto px-5 py-3">
            {gallery.map((image, position) => (
              <button key={image.id} type="button" aria-label={`Show image ${position + 1}`} aria-pressed={position === index} onClick={() => setImageIndex(position)} className={`shrink-0 overflow-hidden rounded-xl border-2 ${position === index ? "border-ink" : "border-transparent"}`}>
                <MediaImage src={image.image} alt="" className="h-16 w-16 object-cover" width={400} loading="lazy" />
              </button>
            ))}
          </div>
        ) : null}

        <div className="flex items-start gap-3 px-5 pt-3">
          <div className="min-w-0 flex-1">
            {product.badge === "Highly Rated" ? <p className="mb-2 inline-flex rounded-full border border-line px-3 py-1 text-sm">Highly Rated</p> : null}
            <h2 className="text-2xl font-extrabold leading-tight">{product.name}</h2>
            <p className="text-base text-muted">{product.subtitle}</p>
            <div className="mt-2 text-xl font-bold">
              <ProductPrice product={product} member={Boolean(store.member)} tone="sheet" />
            </div>
          </div>
          <button type="button" aria-label="Favourite" aria-pressed={saved} onClick={() => store.toggleFavourite(product.id)} className={`grid h-12 w-12 shrink-0 place-items-center rounded-full border border-line ${tap}`}>
            <IconHeart filled={saved} />
          </button>
        </div>

        {product.colors.length > 0 ? (
          <div className="px-5 pt-4">
            <p className="text-base font-bold">Colour: {selectedColor?.name}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              {product.colors.map((entry) => (
                <button
                  key={entry.id}
                  type="button"
                  aria-label={entry.name}
                  aria-pressed={color === entry.name}
                  onClick={() => {
                    setColor(entry.name);
                    setStockError(null);
                    if (size && variantQuantity(product.stock, entry.name, size) < 1) setSize(null);
                  }}
                  className={`grid h-12 w-12 place-items-center rounded-full border-2 ${color === entry.name ? "border-ink" : "border-transparent"} ${tap}`}
                >
                  <span className="h-9 w-9 rounded-full border border-line" style={{ background: entry.hex }} />
                </button>
              ))}
            </div>
          </div>
        ) : null}

        {product.listingKind === "service" ? null : (
          <div ref={sizeRef} className="px-5 pt-5">
            <div className="flex items-center justify-between gap-3">
              {product.sizes.length > 0 ? <p className="text-base font-bold">Select size</p> : <span />}
              <button type="button" className="ml-auto min-h-11 text-base font-bold text-link-600 underline underline-offset-4" onClick={() => store.push({ type: "enquire", productId: product.id })}>
                Ask a question
              </button>
            </div>
            <div className="mt-2 grid grid-cols-3 gap-2">
              {sortSizes(product.sizes).map((entry) => {
                const colourName = (selectedColor?.name ?? color ?? "").trim().toLowerCase();
                const offered = product.stock.find((row) => row.colorName.trim().toLowerCase() === colourName && row.sizeLabel.trim().toLowerCase() === entry.label.trim().toLowerCase());
                if (offered?.hidden) return null;
                const available = variantQuantity(product.stock, selectedColor?.name ?? color, entry.label);
                return (
                  <button
                    key={entry.id}
                    type="button"
                    disabled={available < 1}
                    aria-pressed={size === entry.label}
                    onClick={() => {
                      setSize(entry.label);
                      setSizeError(false);
                      setStockError(null);
                    }}
                    className={`min-h-14 rounded-2xl border px-2 text-base ${tap} ${size === entry.label ? "border-ink bg-ink font-bold text-canvas" : "border-line"} disabled:text-muted disabled:line-through`}
                  >
                    <span className="block">{entry.label}</span>
                    {available >= 1 && available <= 3 ? <span className="block text-xs font-bold text-sale">{available} left</span> : null}
                  </button>
                );
              })}
            </div>
            {sizeError ? <p role="alert" className="mt-2 text-base text-sale">Select a size</p> : null}
          </div>
        )}

        <ProductDescription product={product} />
        <LocationAccordion product={product} />

        {product.listingKind === "service" ? (
          <div className="px-5 pt-4">
            <ServiceBookingFlow product={product} />
          </div>
        ) : (
          <div className="sticky bottom-0 z-20 mt-4 border-t border-line bg-white px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            {stockError ? <p role="alert" className="mb-2 text-sm text-sale">{stockError}</p> : null}
            <button type="button" onClick={add} disabled={soldOut} className={primary}>
              {soldOut ? "Sold out" : needsSize ? "Select a size" : `Add to bag · ${price}`}
            </button>
            <DeliveryEstimate config={product.sourceShop.deliveryEstimateConfig ?? store.data.settings.deliveryEstimateConfig} variant="product" className="mt-2 justify-center" />
          </div>
        )}
        <Footer settings={store.data.settings} items={store.data.footer} />
      </div>
    </div>
  );
}

export function AddedSheet({ productId, size, color }: { productId: string; size: string | null; color: string | null }) {
  const { data, back, push } = useStore();
  const product = data.products.find((item) => item.id === productId);
  const image = product?.images.find((item) => item.colorId === product.colors.find((entry) => entry.name === color)?.id) ?? product?.images[0];
  return (
    <div className="p-5">
      <h2 className="text-2xl font-extrabold">✓ Added to bag</h2>
      <div className="mt-4 flex items-center gap-4">
        {image ? <MediaImage src={image.image} alt="" className="h-20 w-20 rounded-2xl object-cover" /> : null}
        <div className="min-w-0 text-base">
          <p className="font-bold">{product?.name}</p>
          <p className="text-muted">{[color, size].filter(Boolean).join(" · ")}</p>
        </div>
      </div>
      <button type="button" onClick={() => push({ type: "bag" })} className={`mt-5 ${primary}`}>View bag</button>
      <button type="button" onClick={back} className="mt-2 min-h-12 w-full text-base font-bold underline underline-offset-4">Keep shopping</button>
    </div>
  );
}

export function BagSheet({ review = false }: { review?: boolean }) {
  const store = useStore();
  const signedIn = Boolean(store.member);
  const subtotal = store.bag.reduce((sum, line) => {
    const product = store.data.products.find((item) => item.id === line.productId);
    return sum + (product ? unitPriceCents(product, signedIn) * line.quantity : 0);
  }, 0);
  const currency = store.data.settings.currency === "GBP" ? "GBP" : "KES";
  const total = formatMoney(subtotal, currency);
  const step = `grid h-11 w-11 place-items-center rounded-full text-xl disabled:opacity-30 ${tap}`;

  return (
    <div className="flex min-h-full flex-col">
      <div className="px-5 pt-4">
        <BackLink onClick={store.back} />
        <h2 className="mt-3 text-3xl font-extrabold">Your bag</h2>
        <p className="text-base text-muted">{store.bagCount} {store.bagCount === 1 ? "item" : "items"}</p>
      </div>
      {store.bag.length === 0 ? (
        <div className="px-6 py-16 text-center">
          <p className="text-lg font-bold">Your bag is empty.</p>
          <button type="button" onClick={store.back} className={`mt-5 ${primary}`}>Continue shopping</button>
        </div>
      ) : (
        <>
          <p className="mx-5 mt-4 rounded-2xl bg-canvas p-4 text-sm leading-6">
            {bagDeliveryDurationNote({
              fastestDeliveryDays: store.data.fulfillmentOptions.fastestDeliveryDays ?? null,
              deliveryEnabled: store.data.fulfillmentOptions.delivery,
              country: store.data.settings.country,
              timezone: store.data.settings.timezone,
              deliveryProviders: store.data.fulfillmentOptions.deliveryProviders,
              deliveryEstimateConfig: store.data.settings.deliveryEstimateConfig ?? null,
            })}
          </p>
          <ul className="mt-4 space-y-4 px-5 pb-4">
            {store.bag.map((line) => {
              const product = store.data.products.find((item) => item.id === line.productId);
              const image = product?.images.find((item) => item.colorId === product.colors.find((entry) => entry.name === line.color)?.id) ?? product?.images[0];
              return (
                <li key={line.key} className="flex gap-3 border-t border-line pt-4">
                  <div className="h-28 w-24 shrink-0 overflow-hidden rounded-2xl bg-canvas">
                    {image ? <MediaImage src={image.image} alt="" className="h-full w-full object-cover" /> : null}
                  </div>
                  <div className="min-w-0 flex-1 text-base">
                    <p className="font-bold leading-snug">{product?.name ?? "This item is no longer sold"}</p>
                    <p className="text-sm text-muted">{[line.color, line.size].filter(Boolean).join(" · ")}</p>
                    {product ? <ProductPrice product={product} member={signedIn} /> : null}
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <div className="flex items-center rounded-full border border-line">
                        <button type="button" aria-label="Decrease quantity" className={step} onClick={() => store.setQty(line.key, line.quantity - 1)}>−</button>
                        <span className="min-w-6 text-center font-bold">{line.quantity}</span>
                        <button type="button" aria-label="Increase quantity" className={step} disabled={product ? line.quantity >= Math.min(10, variantQuantity(product.stock, line.color, line.size)) : false} onClick={() => store.setQty(line.key, line.quantity + 1)}>+</button>
                      </div>
                      <button type="button" className="min-h-11 text-sm underline underline-offset-4" onClick={() => store.removeLine(line.key)}>Remove</button>
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
          <div className="sticky bottom-0 mt-auto border-t border-line bg-white px-5 pt-3 pb-[calc(0.75rem+env(safe-area-inset-bottom))]">
            <p className="mb-3 flex justify-between text-lg font-bold">
              <span>Subtotal{store.data.settings.vatInclusiveLabel ? <span className="ml-2 text-sm font-normal text-muted">VAT inclusive</span> : null}</span>
              <span>{total}</span>
            </p>
            {review ? null : <button type="button" onClick={() => store.push({ type: "checkout" })} className={primary}>Go to checkout</button>}
          </div>
        </>
      )}
    </div>
  );
}