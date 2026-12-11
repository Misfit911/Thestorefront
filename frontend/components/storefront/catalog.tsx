"use client";

import { useEffect, useLayoutEffect, useRef, useState, type SyntheticEvent } from "react";
import { applyFilters, categoriesForDepartment, filterOptions, filtersActive, shopDepartments } from "@/lib/catalog";
import { departmentHeading, departmentLabel, type Product } from "@/lib/types";
import { MediaImage } from "@/components/media-image";
import { IconChevron, IconSliders } from "@/components/storefront/icons";
import { useStore } from "@/components/storefront/context";
import { ProductPrice } from "@/components/storefront/price";

function cardImage(product: Product, colorId: string | null) {
  return product.images.find((image) => image.colorId === colorId) ?? product.images[0];
}

function ProductCard({ product }: { product: Product }) {
  const { push, member } = useStore();
  const [colorId, setColorId] = useState<string | null>(product.colors[0]?.id ?? null);
  const image = cardImage(product, colorId);
  const open = () => push({ type: "product", productId: product.id });
  return (
    <article>
      <button type="button" onClick={open} className="block w-full text-left">
        <div className="aspect-square overflow-hidden bg-canvas">
          {image ? (
            <MediaImage src={image.image} alt={image.alt || product.name} className="h-full w-full object-cover" />
          ) : null}
        </div>
      </button>
      <div className="px-2 md:px-0">
        {product.colors.length > 0 ? (
          <div className="mt-3 flex flex-wrap gap-2">
            {product.colors.map((entry) => (
              <button
                key={entry.id}
                type="button"
                aria-label={entry.name}
                aria-pressed={colorId === entry.id}
                onClick={() => setColorId(entry.id)}
                className={`h-6 w-6 rounded-full border ${colorId === entry.id ? "border-ink" : "border-line"}`}
                style={{ background: entry.hex }}
              />
            ))}
          </div>
        ) : null}
        <button type="button" onClick={open} className="block w-full text-left">
          {product.badge ? <p className={`text-sm font-semibold text-sale ${product.colors.length > 0 ? "mt-2" : "mt-3"}`}>{product.badge}</p> : <div className="mt-3 h-5" />}
          <h3 className="text-[15px] font-medium leading-snug">{product.name}</h3>
          <p className="text-sm text-muted">{product.subtitle}</p>
          <ProductPrice product={product} member={Boolean(member)} tone="card" />
        </button>
      </div>
    </article>
  );
}

export function Catalog() {
  const store = useStore();
  const { data, department, filters, searchQuery, setCategory, push, clearFilters, setNavDepartments, navDepartments, chooseDepartment } = store;
  const navRowRef = useRef<HTMLElement>(null);
  const navMeasureRef = useRef<HTMLDivElement>(null);

  useLayoutEffect(() => {
    const row = navRowRef.current;
    const measure = navMeasureRef.current;
    if (!row || !measure) return;
    let shownKey = "";
    const fit = () => {
      const mobile = window.matchMedia("(max-width: 767px)").matches;
      if (!mobile) return;
      const widths = new Map<string, number>();
      for (const node of measure.querySelectorAll<HTMLElement>("[data-department]")) {
        const id = node.dataset.department;
        if (id) widths.set(id, node.offsetWidth);
      }
      const gap = 16;
      let shown = shopDepartments(data).map((item) => item.slug).slice(0, 5);
      while (shown.length > 0) {
        const needed = shown.reduce((total, id) => total + (widths.get(id) ?? 0), 0) + gap * Math.max(0, shown.length - 1);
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
  const categoryHeroes = data.heroes
    .filter((item) => item.department === department)
    .sort((left, right) => left.sort - right.sort);
  const chips = [
    data.settings.industry === "apparel" && options.genders.length > 0 ? { id: "gender" as const, label: "Gender", active: filters.genders.length > 0 } : null,
    data.settings.industry === "apparel" && (options.kids || options.adults) ? { id: "kids" as const, label: "Kids", active: filters.kids.length > 0 } : null,
    options.prices.length > 0 ? { id: "price" as const, label: "Shop By Price", active: filters.prices.length > 0 } : null,
    options.sale ? { id: "sale" as const, label: "Sale & Offers", active: filters.sale } : null,
    options.sizes.length > 0 ? { id: "size" as const, label: "Size", active: filters.sizes.length > 0 } : null,
    options.colors.length > 0 ? { id: "color" as const, label: "Colour", active: filters.colors.length > 0 } : null,
    options.tags.length > 0 ? { id: "tag" as const, label: "Tags", active: filters.tags.length > 0 } : null,
  ].filter((chip) => chip !== null);

  return (
    <section id="catalog" className={`px-4 pb-0 pt-6 md:px-6 ${store.searchOpen ? "scroll-mt-32" : "scroll-mt-16"}`}>
      <h2 className="hidden text-[28px] font-medium leading-tight tracking-tight md:block">
        {searchQuery.trim() ? "Search" : departmentHeading(department, data.departments)} ({products.length})
      </h2>
      <div className="md:hidden">
        <div ref={navMeasureRef} className="pointer-events-none absolute -left-[9999px] flex gap-4" aria-hidden="true">
          {shopDepartments(data).map((item) => (
            <span key={item.slug} data-department={item.slug} className="border-b-2 border-transparent px-1 text-sm">
              {item.name}
            </span>
          ))}
        </div>
        <nav ref={navRowRef} className="flex w-full items-center gap-4 overflow-hidden">
          {navDepartments.map((item) => (
            <button
              key={item}
              type="button"
              aria-current={department === item ? "true" : undefined}
              onClick={() => chooseDepartment(item)}
              className={`shrink-0 border-b-2 px-1 text-sm ${department === item ? "border-ink" : "border-transparent"}`}
            >
              {departmentLabel(item, data.departments)}
            </button>
          ))}
        </nav>
      </div>
      <div className="no-scrollbar -mx-4 mt-5 flex gap-6 overflow-x-auto px-4 text-base">
        {categories.map((category) => {
          const selected = filters.category === category.name;
          return (
            <button
              key={category.id}
              type="button"
              onClick={() => setCategory(category.name)}
              className={`shrink-0 border-b-2 pb-2 ${selected ? "border-ink font-medium" : "border-transparent text-ink"}`}
            >
              {category.name}
            </button>
          );
        })}
      </div>
      <div className="no-scrollbar -mx-4 mt-4 flex items-center gap-2 overflow-x-auto px-4 pb-2">
        <button
          type="button"
          aria-label="All filters"
          onClick={() => push({ type: "filters" })}
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full border border-line"
        >
          <IconSliders />
        </button>
        {searchQuery.trim() ? (
          <button type="button" onClick={() => store.setSearchQuery("")} className="shrink-0 px-2 text-sm underline underline-offset-4">
            Clear search
          </button>
        ) : null}
        {filtersActive(filters) || filters.category ? (
          <button type="button" onClick={clearFilters} className="shrink-0 px-2 text-sm underline underline-offset-4">
            Clear filters
          </button>
        ) : null}
        {chips.map((chip) => (
          <button
            key={chip.id}
            type="button"
            onClick={() => push({ type: "filter", chip: chip.id })}
            className={`flex shrink-0 items-center gap-1 rounded-full border px-3 py-1.5 text-sm ${chip.active ? "border-ink bg-ink text-canvas" : "border-line"}`}
          >
            {chip.label}
            <IconChevron className={chip.active ? "text-canvas" : ""} />
          </button>
        ))}
      </div>
      {data.products.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted">This shop has no products yet.</p>
      ) : products.length === 0 ? (
        <p className="py-16 text-center text-sm text-muted">No products match these filters.</p>
      ) : (
        <>
          <div className="-mx-4 mt-4 grid grid-cols-2 gap-x-1 gap-y-8 md:mx-0 md:grid-cols-3 md:gap-x-3 md:gap-y-10 lg:grid-cols-4">
            {products.slice(0, Math.min(4, products.length)).map((product) => (
              <ProductCard key={product.id} product={product} />
            ))}
          </div>
          {categoryHeroes[0]?.image ? (
            <div className="-mx-4 my-8 md:-mx-6 md:my-10">
              <HeroPanel
                zoom
                image={categoryHeroes[0].image}
                eyebrow={categoryHeroes[0].eyebrow}
                headline={categoryHeroes[0].headline}
                buttonLabel={categoryHeroes[0].buttonLabel}
                onShop={store.scrollToCatalog}
              />
            </div>
          ) : null}
          {products.length > 4 ? (
            <div className="-mx-4 mt-4 grid grid-cols-2 gap-x-1 gap-y-8 md:mx-0 md:grid-cols-3 md:gap-x-3 md:gap-y-10 lg:grid-cols-4">
              {products.slice(4).map((product) => (
                <ProductCard key={product.id} product={product} />
              ))}
            </div>
          ) : null}
        </>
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
    let frame = 0;
    const apply = () => {
      frame = 0;
      const top = section.getBoundingClientRect().top;
      const travel = Math.max(window.innerHeight * 0.85, 1);
      const progress = Math.min(1, Math.max(0, -top / travel));
      const isDesktop = window.matchMedia("(min-width: 768px)").matches;
      const base = isDesktop
        ? Math.min(window.innerHeight - 64, 720)
        : window.innerHeight * 0.6;
      const heightGrowth = isDesktop ? 0.12 : 0.22;
      const baseScale = isDesktop ? 1.02 : 1.06;
      const scaleGrowth = isDesktop ? 0.1 : 0.18;

      section.style.height = `${base + progress * base * heightGrowth}px`;
      photo.style.transform = `scale(${baseScale + progress * scaleGrowth})`;
    };
    const onScroll = () => {
      if (frame) return;
      frame = window.requestAnimationFrame(apply);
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
      className={`relative mx-auto w-full max-w-[1600px] overflow-hidden bg-neutral-950 ${
        zoom
          ? "min-h-[320px]"
          : "h-[60dvh] min-h-[320px] md:h-[min(78dvh,720px)] md:min-h-[420px]"
      }`}
    >
      <div ref={imageRef} className="absolute inset-0 origin-center will-change-transform">
        <MediaImage
          src={image}
          alt=""
          className="h-full w-full object-cover object-center"
        />
      </div>
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-black/55 via-black/10 to-black/15" />
      <div className="absolute inset-x-0 bottom-0 z-10 flex flex-col items-center px-6 pb-8 text-center text-canvas md:pb-14">
        {eyebrow.trim() ? <p className="text-sm md:text-base">{eyebrow}</p> : null}
        {headline.trim() ? (
          <h2 className="mt-2 max-w-md whitespace-pre-line text-3xl font-black uppercase leading-[0.95] tracking-tight sm:text-4xl md:text-6xl">
            {headline}
          </h2>
        ) : null}
        {buttonLabel.trim() ? (
          <button
            type="button"
            onClick={onShop}
            className="pointer-events-auto mt-4 rounded-full bg-white px-6 py-2 text-sm font-medium text-ink md:mt-5 md:px-7"
          >
            {buttonLabel}
          </button>
        ) : null}
      </div>
    </section>
  );
}