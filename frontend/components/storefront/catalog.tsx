"use client";

import { useEffect, useLayoutEffect, useRef, useState } from "react";
import { Plus } from "lucide-react";
import { applyFilters, categoriesForDepartment, filterOptions, filtersActive, shopDepartments } from "@/lib/catalog";
import { departmentHeading, departmentLabel, type Product } from "@/lib/types";
import { MediaImage } from "@/components/media-image";
import { IconChevron, IconSliders } from "@/components/storefront/icons";
import { useStore } from "@/components/storefront/context";
import { ProductPrice } from "@/components/storefront/price";

const tap = "transition-transform active:scale-95 motion-reduce:transform-none";
const pill = `flex min-h-11 shrink-0 items-center gap-1 rounded-full border px-4 text-[15px] ${tap}`;
const pillOn = "border-ink bg-ink font-bold text-canvas";

function ProductCard({ product, index }: { product: Product; index: number }) {
  const { push, member } = useStore();
  const [colorId, setColorId] = useState<string | null>(product.colors[0]?.id ?? null);
  const [photo, setPhoto] = useState(0);
  const matching = product.images.filter((image) => image.colorId === colorId);
  const images = (matching.length > 0 ? matching : product.images).slice(0, 5);
  const open = () => push({ type: "product", productId: product.id });

  return (
    <article className="nn-rise min-w-0" style={{ animationDelay: `${Math.min(index, 7) * 50}ms` }}>
      <div className="relative overflow-hidden rounded-2xl bg-canvas">
        {/* Swipe through photos without leaving the grid. */}
        <div
          key={colorId}
          onScroll={(event) => setPhoto(Math.round(event.currentTarget.scrollLeft / event.currentTarget.clientWidth))}
          className="no-scrollbar flex aspect-square snap-x snap-mandatory overflow-x-auto"
        >
          {images.map((image, position) => (
            <button key={position} type="button" onClick={open} aria-label={`View ${product.name}`} className="h-full w-full shrink-0 snap-center">
              <MediaImage src={image.image} alt={image.alt || product.name} className="h-full w-full object-cover" width={400} loading={index < 4 && position === 0 ? "eager" : "lazy"} />
            </button>
          ))}
        </div>
        {product.badge ? (
          <p className="pointer-events-none absolute left-2 top-2 max-w-[90%] truncate rounded-full bg-white px-3 py-1 text-[13px] font-bold text-sale">{product.badge}</p>
        ) : null}
        {images.length > 1 ? (
          <div aria-hidden="true" className="pointer-events-none absolute bottom-3 left-3 flex gap-1">
            {images.map((_, position) => (
              <span key={position} className={`h-1.5 rounded-full shadow transition-all ${position === photo ? "w-4 bg-white" : "w-1.5 bg-white/60"}`} />
            ))}
          </div>
        ) : null}
        <button type="button" onClick={open} aria-label={`Choose options for ${product.name}`} className={`absolute bottom-2 right-2 grid h-11 w-11 place-items-center rounded-full bg-white text-ink shadow-lg ${tap}`}>
          <Plus className="h-5 w-5" aria-hidden />
        </button>
      </div>
      <div className="px-1">
        {product.colors.length > 0 ? (
          <div className="mt-1 flex flex-wrap">
            {product.colors.map((entry) => (
              <button
                key={entry.id}
                type="button"
                aria-label={entry.name}
                aria-pressed={colorId === entry.id}
                onClick={() => {
                  setColorId(entry.id);
                  setPhoto(0);
                }}
                className={`grid h-9 w-9 place-items-center rounded-full border-2 ${colorId === entry.id ? "border-ink" : "border-transparent"}`}
              >
                <span className="h-6 w-6 rounded-full border border-line" style={{ background: entry.hex }} />
              </button>
            ))}
          </div>
        ) : null}
        <button type="button" onClick={open} className="mt-1 block w-full text-left">
          <h3 className="line-clamp-2 text-base font-bold leading-snug">{product.name}</h3>
          <p className="truncate text-sm text-muted">{product.subtitle}</p>
          <div className="mt-1 text-base font-bold">
            <ProductPrice product={product} member={Boolean(member)} tone="card" />
          </div>
        </button>
      </div>
    </article>
  );
}

function ProductGrid({ products }: { products: Product[] }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-8 md:grid-cols-3 md:gap-y-10 lg:grid-cols-4">
      {products.map((product, index) => (
        <ProductCard key={product.id} product={product} index={index} />
      ))}
    </div>
  );
}

export function Catalog() {
  const store = useStore();
  const { data, department, filters, searchQuery, setCategory, push, clearFilters, setNavDepartments, chooseDepartment } = store;
  const navRowRef = useRef<HTMLDivElement>(null);
  const navMeasureRef = useRef<HTMLDivElement>(null);
  const departments = shopDepartments(data);

  // Still tells the rest of the shop which departments fit on a phone.
  useLayoutEffect(() => {
    const row = navRowRef.current;
    const measure = navMeasureRef.current;
    if (!row || !measure) return;
    let shownKey = "";
    const fit = () => {
      if (!window.matchMedia("(max-width: 767px)").matches) return;
      const widths = new Map<string, number>();
      for (const node of measure.querySelectorAll<HTMLElement>("[data-department]")) {
        const id = node.dataset.department;
        if (id) widths.set(id, node.offsetWidth);
      }
      let shown = shopDepartments(data).map((item) => item.slug).slice(0, 5);
      while (shown.length > 0) {
        const needed = shown.reduce((total, id) => total + (widths.get(id) ?? 0), 0) + 16 * (shown.length - 1);
        if (needed <= row.clientWidth) break;
        shown = shown.slice(0, -1);
      }
      const next = shown.join();
      if (next === shownKey) return;
      shownKey = next;
      setNavDepartments(shown);
    };
    fit();
    const observer = new ResizeObserver(fit);
    observer.observe(row);
    return () => observer.disconnect();
  }, [data, setNavDepartments]);

  const signedIn = Boolean(store.member);
  const products = applyFilters(data.products, department, filters, searchQuery, signedIn);
  const options = filterOptions(data.products.filter((product) => product.active), department, filters.category, signedIn);
  const categories = categoriesForDepartment(data, department);
  const hero = data.heroes.filter((item) => item.department === department).sort((left, right) => left.sort - right.sort)[0];
  const chips = [
    data.settings.industry === "apparel" && options.genders.length > 0 ? { id: "gender" as const, label: "Gender", active: filters.genders.length > 0 } : null,
    data.settings.industry === "apparel" && (options.kids || options.adults) ? { id: "kids" as const, label: "Kids", active: filters.kids.length > 0 } : null,
    options.prices.length > 0 ? { id: "price" as const, label: "Price", active: filters.prices.length > 0 } : null,
    options.sale ? { id: "sale" as const, label: "Offers", active: filters.sale } : null,
    options.sizes.length > 0 ? { id: "size" as const, label: "Size", active: filters.sizes.length > 0 } : null,
    options.colors.length > 0 ? { id: "color" as const, label: "Colour", active: filters.colors.length > 0 } : null,
    options.tags.length > 0 ? { id: "tag" as const, label: "Tags", active: filters.tags.length > 0 } : null,
  ].filter((chip) => chip !== null);
  const filtered = filtersActive(filters) || Boolean(filters.category);
  const resultsKey = `${department}-${filters.category}`;

  return (
    <section id="catalog" className={`px-4 pb-6 pt-6 md:px-6 ${store.searchOpen ? "scroll-mt-32" : "scroll-mt-16"}`}>
      <h2 className="text-2xl font-extrabold leading-tight tracking-tight md:text-[32px]">
        {searchQuery.trim() ? "Search" : departmentHeading(department, data.departments)}
      </h2>
      <p aria-live="polite" className="text-sm text-muted">
        {products.length} {products.length === 1 ? "item" : "items"}
      </p>

      <div ref={navMeasureRef} className="pointer-events-none absolute -left-[9999px] flex gap-4" aria-hidden="true">
        {departments.map((item) => (
          <span key={item.slug} data-department={item.slug} className="border-b-2 border-transparent px-1 text-sm">
            {item.name}
          </span>
        ))}
      </div>
      <div ref={navRowRef} className="md:hidden">
        {departments.length > 1 ? (
          <nav aria-label="Departments" className="no-scrollbar -mx-4 mt-3 flex gap-6 overflow-x-auto border-b border-line px-4">
            {departments.map((item) => (
              <button
                key={item.slug}
                type="button"
                aria-current={department === item.slug ? "true" : undefined}
                onClick={() => chooseDepartment(item.slug)}
                className={`min-h-11 shrink-0 border-b-4 text-base ${department === item.slug ? "border-ink font-extrabold" : "border-transparent text-muted"}`}
              >
                {departmentLabel(item.slug, data.departments)}
              </button>
            ))}
          </nav>
        ) : null}
      </div>

      {/* Categories and filters stay within reach while scrolling. */}
      <div className={`-mx-4 bg-white px-4 py-2 md:-mx-6 md:px-6 ${store.searchOpen ? "" : "sticky top-[var(--nn-sheet-top,4rem)] z-20"}`}>
        {categories.length > 0 ? (
          <div className="no-scrollbar -mx-4 flex gap-2 overflow-x-auto px-4 py-1">
            {categories.map((category) => (
              <button
                key={category.id}
                type="button"
                aria-pressed={filters.category === category.name}
                onClick={() => setCategory(category.name)}
                className={`${pill} ${filters.category === category.name ? pillOn : "border-transparent bg-canvas"}`}
              >
                {category.name}
              </button>
            ))}
          </div>
        ) : null}
        <div className="no-scrollbar -mx-4 flex items-center gap-2 overflow-x-auto px-4 py-1">
          <button type="button" aria-label="All filters" onClick={() => push({ type: "filters" })} className={`${pill} border-line`}>
            <IconSliders />
          </button>
          {searchQuery.trim() ? (
            <button type="button" onClick={() => store.setSearchQuery("")} className="min-h-11 shrink-0 px-2 text-[15px] underline underline-offset-4">
              Clear search
            </button>
          ) : null}
          {filtered ? (
            <button type="button" onClick={clearFilters} className="min-h-11 shrink-0 px-2 text-[15px] underline underline-offset-4">
              Clear filters
            </button>
          ) : null}
          {chips.map((chip) => (
            <button key={chip.id} type="button" onClick={() => push({ type: "filter", chip: chip.id })} className={`${pill} ${chip.active ? pillOn : "border-line"}`}>
              {chip.label}
              <IconChevron className={chip.active ? "text-canvas" : ""} />
            </button>
          ))}
        </div>
      </div>

      {data.products.length === 0 ? (
        <p className="py-16 text-center text-base text-muted">This shop has no products yet.</p>
      ) : products.length === 0 ? (
        <div className="py-16 text-center">
          <p className="text-lg font-bold">Nothing matches yet</p>
          <button
            type="button"
            onClick={() => {
              clearFilters();
              store.setSearchQuery("");
            }}
            className={`mt-4 min-h-12 rounded-full bg-ink px-6 text-base font-bold text-canvas ${tap}`}
          >
            Show all items
          </button>
        </div>
      ) : (
        <div key={resultsKey}>
          <ProductGrid products={products.slice(0, 4)} />
          {hero?.image ? (
            <div className="-mx-4 my-8 md:-mx-6 md:my-10">
              <HeroPanel zoom image={hero.image} eyebrow={hero.eyebrow} headline={hero.headline} buttonLabel={hero.buttonLabel} onShop={store.scrollToCatalog} />
            </div>
          ) : null}
          {products.length > 4 ? <ProductGrid products={products.slice(4)} /> : null}
        </div>
      )}
    </section>
  );
}

export function HeroPanel({
  image,
  eyebrow,
  headline,
  buttonLabel,
  onShop,
  zoom = false,
}: {
  image: string;
  eyebrow: string;
  headline: string;
  buttonLabel: string;
  onShop: () => void;
  zoom?: boolean;
}) {
  const sectionRef = useRef<HTMLElement>(null);
  const imageRef = useRef<HTMLDivElement>(null);
  useEffect(() => {
    if (!zoom) return;
    const section = sectionRef.current;
    const photo = imageRef.current;
    if (!section || !photo) return;
    const still = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    let frame = 0;
    const apply = () => {
      frame = 0;
      const top = section.getBoundingClientRect().top;
      const travel = Math.max(window.innerHeight * 0.85, 1);
      const progress = still ? 0 : Math.min(1, Math.max(0, -top / travel));
      const isDesktop = window.matchMedia("(min-width: 768px)").matches;
      const base = isDesktop ? Math.min(window.innerHeight - 64, 720) : window.innerHeight * 0.6;
      section.style.height = `${base + progress * base * (isDesktop ? 0.12 : 0.22)}px`;
      photo.style.transform = `scale(${(isDesktop ? 1.02 : 1.06) + progress * (isDesktop ? 0.1 : 0.18)})`;
    };
    const onScroll = () => {
      if (!frame) frame = window.requestAnimationFrame(apply);
    };
    apply();
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, [zoom]);
  return (
    <section
      ref={sectionRef}
      className={`relative mx-auto w-full max-w-[1600px] overflow-hidden bg-neutral-950 ${zoom ? "min-h-[320px]" : "h-[60dvh] min-h-[320px] md:h-[min(78dvh,720px)] md:min-h-[420px]"}`}
    >
      <div ref={imageRef} className="absolute inset-0 origin-center will-change-transform">
        <MediaImage src={image} alt="" className="h-full w-full object-cover object-center" />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/65 via-black/10 to-black/15" />
      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center px-6 pb-8 text-center text-canvas md:pb-14">
        {eyebrow.trim() ? <p className="text-base">{eyebrow}</p> : null}
        {headline.trim() ? (
          <h2 className="mt-2 max-w-md whitespace-pre-line text-4xl font-extrabold uppercase leading-[0.95] tracking-tight md:text-6xl">{headline}</h2>
        ) : null}
        {buttonLabel.trim() ? (
          <button type="button" onClick={onShop} className={`pointer-events-auto mt-4 min-h-12 rounded-full bg-white px-8 text-base font-bold text-ink md:mt-5 ${tap}`}>
            {buttonLabel}
          </button>
        ) : null}
      </div>
    </section>
  );
}