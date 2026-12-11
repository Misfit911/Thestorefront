"use client";

import { createContext, useContext, useEffect, useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { selectionQuantity, variantQuantity } from "@/lib/stock";
import { shopDepartments } from "@/lib/catalog";
import { emptyFilters, type BagLine, type Department, type FilterChip, type FilterState, type Gender, type KidsChoice, type KnownOrder, type OrderReceipt, type PriceBand, type StorefrontPayload } from "@/lib/types";

export type OverlayInput =
  | { type: "menu" }
  | { type: "product"; productId: string }
  | { type: "enquire"; productId: string }
  | { type: "legal"; title: string; body: string }
  | { type: "added"; productId: string; size: string | null; color: string | null }
  | { type: "bag"; review?: boolean }
  | { type: "checkout" }
  | { type: "success"; receipt: OrderReceipt }
  | { type: "orders" }
  | { type: "help" }
  | { type: "favourites" }
  | { type: "filters" }
  | { type: "filter"; chip: FilterChip };

export type Overlay = OverlayInput & { id: string };

type StoreValue = {
  data: StorefrontPayload;
  department: Department;
  chooseDepartment: (department: Department) => void;
  chooseCategory: (department: Department, category: string) => void;
  searchOpen: boolean;
  searchQuery: string;
  toggleSearch: () => void;
  closeSearch: () => void;
  setSearchQuery: (value: string) => void;
  filters: FilterState;
  setCategory: (category: string | null) => void;
  toggleGender: (gender: Gender) => void;
  toggleKids: (choice: KidsChoice) => void;
  togglePrice: (band: PriceBand) => void;
  toggleSale: () => void;
  toggleSize: (size: string) => void;
  toggleColor: (color: string) => void;
  toggleTag: (tag: string) => void;
  clearFilters: () => void;
  member: { fullName: string; email: string } | null;
  setMember: (member: { fullName: string; email: string } | null) => void;
  accountOpen: boolean;
  toggleAccount: () => void;
  closeAccount: () => void;
  bag: BagLine[];
  bagCount: number;
  addToBag: (input: { productId: string; size: string | null; color: string | null }) => void;
  setQty: (key: string, quantity: number) => void;
  removeLine: (key: string) => void;
  clearBag: () => void;
  favourites: string[];
  toggleFavourite: (productId: string) => void;
  knownOrders: KnownOrder[];
  rememberOrder: (order: KnownOrder) => void;
  overlays: Overlay[];
  push: (overlay: OverlayInput) => void;
  back: () => void;
  toggleBag: () => void;
  showSuccess: (receipt: OrderReceipt) => void;
  goHome: () => void;
  scrollToCatalog: () => void;
  openCategory: (categoryName: string) => void;
  navDepartments: Department[];
  setNavDepartments: (departments: Department[]) => void;
};

const StoreContext = createContext<StoreValue | null>(null);

function withId(overlay: OverlayInput): Overlay {
  return { ...overlay, id: crypto.randomUUID() };
}

function toggleItem<T>(list: T[], value: T) {
  return list.includes(value) ? list.filter((item) => item !== value) : [...list, value];
}

export function StoreProvider({
  data,
  initialProductId,
  children,
}: {
  data: StorefrontPayload;
  initialProductId?: string;
  children: React.ReactNode;
}) {
  const router = useRouter();
  const [department, setDepartment] = useState<Department>(() => {
    return shopDepartments(data)[0]?.slug ?? data.departments[0]?.slug ?? "";
  });
  const [searchOpen, setSearchOpen] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [filters, setFilters] = useState<FilterState>(emptyFilters);
  const [member, setMember] = useState<{ fullName: string; email: string } | null>(null);
  const [accountOpen, setAccountOpen] = useState(false);
  const [bag, setBag] = useState<BagLine[]>([]);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [knownOrders, setKnownOrders] = useState<KnownOrder[]>([]);
  const [overlays, setOverlays] = useState<Overlay[]>(() => {
    if (!initialProductId || !data.products.some((product) => product.id === initialProductId)) return [];
    return [{ type: "product", productId: initialProductId, id: "initial-product" }];
  });
  const [navDepartments, setNavDepartments] = useState<Department[]>([]);
  const [ready, setReady] = useState(false);
  const pushedRef = useRef(0);
  const suppressPopRef = useRef(0);

  useEffect(() => {
    const onPop = () => {
      if (suppressPopRef.current > 0) {
        suppressPopRef.current -= 1;
        return;
      }
      pushedRef.current = Math.max(0, pushedRef.current - 1);
      setOverlays((current) => (current.at(-1)?.type === "success" ? [] : current.slice(0, -1)));
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, []);

  useEffect(() => {
    try {
      setBag(JSON.parse(localStorage.getItem(`nn-bag:${data.settings.slug}`) || "[]"));
      setFavourites(JSON.parse(localStorage.getItem(`nn-favourites:${data.settings.slug}`) || "[]"));
      setKnownOrders(JSON.parse(localStorage.getItem(`nn-orders:${data.settings.slug}`) || "[]"));
    } catch {
      setBag([]);
    } finally {
      setReady(true);
    }
  }, []);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(`nn-bag:${data.settings.slug}`, JSON.stringify(bag));
  }, [bag, ready]);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(`nn-favourites:${data.settings.slug}`, JSON.stringify(favourites));
  }, [favourites, ready]);

  useEffect(() => {
    if (!ready) return;
    localStorage.setItem(`nn-orders:${data.settings.slug}`, JSON.stringify(knownOrders));
  }, [knownOrders, ready]);

  useEffect(() => {
    let cancelled = false;
    void (async () => {
      try {
        const response = await fetch(`/api/members/me?store=${encodeURIComponent(data.settings.slug)}`);
        if (!response.ok) return;
        const json = (await response.json()) as { member: { fullName: string; email: string } | null };
        if (!cancelled) setMember(json.member);
      } catch {
        // The shop stays usable when the member check cannot be reached.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  useEffect(() => {
    if (overlays.length === 0 && !accountOpen) return;
    const html = document.documentElement;
    const previousHtml = html.style.overflow;
    const previousBody = document.body.style.overflow;
    html.style.overflow = "hidden";
    document.body.style.overflow = "hidden";
    return () => {
      html.style.overflow = previousHtml;
      document.body.style.overflow = previousBody;
    };
  }, [accountOpen, overlays.length]);

  const value = useMemo<StoreValue>(() => {
    const scrollToCatalog = () => {
      window.setTimeout(() => {
        document.getElementById("catalog")?.scrollIntoView({ behavior: "smooth", block: "start" });
      }, 40);
    };
    const pushHistory = (url?: string) => {
      window.history.pushState({ nn: true }, "", url);
      pushedRef.current += 1;
    };
    const backHistory = () => {
      const top = overlays.at(-1);
      if (top?.type === "product" && pushedRef.current === 0 && window.location.pathname.includes("/p/")) {
        setOverlays((current) => current.slice(0, -1));
        router.replace(`/${data.settings.slug}`);
        return;
      }
      if (top?.type === "success") {
        const steps = pushedRef.current;
        if (steps > 0) {
          suppressPopRef.current += steps;
          pushedRef.current = 0;
          window.history.go(-steps);
        }
        setOverlays([]);
        return;
      }
      if (pushedRef.current > 0) {
        window.history.back();
        return;
      }
      setOverlays((current) => current.slice(0, -1));
    };
    const openOverlay = (overlay: OverlayInput) => {
      setOverlays((current) => [...current, withId(overlay)]);
      if (overlay.type === "product") {
        const path = `/${data.settings.slug}/p/${overlay.productId}`;
        if (window.location.pathname !== path) pushHistory(path);
        else pushHistory();
        return;
      }
      pushHistory();
    };
    const dismissOverlays = () => {
      const steps = pushedRef.current;
      if (steps > 0) {
        suppressPopRef.current = steps;
        pushedRef.current = 0;
        window.history.go(-steps);
        window.setTimeout(() => {
          suppressPopRef.current = 0;
        }, 0);
      }
      setOverlays([]);
    };
    return {
      data,
      department,
      chooseDepartment: (next) => {
        setDepartment(next);
        setFilters(emptyFilters);
        dismissOverlays();
        scrollToCatalog();
      },
      chooseCategory: (next, category) => {
        setDepartment(next);
        setFilters({ ...emptyFilters, category });
        dismissOverlays();
        scrollToCatalog();
      },
      searchOpen,
      searchQuery,
      toggleSearch: () => {
        dismissOverlays();
        if (searchOpen) setSearchQuery("");
        else scrollToCatalog();
        setSearchOpen((open) => !open);
      },
      closeSearch: () => {
        setSearchOpen(false);
        setSearchQuery("");
      },
      setSearchQuery,
      filters,
      setCategory: (category) => setFilters((current) => ({ ...current, category: current.category === category ? null : category })),
      toggleGender: (gender) => setFilters((current) => ({ ...current, genders: toggleItem(current.genders, gender) })),
      toggleKids: (choice) => setFilters((current) => ({ ...current, kids: toggleItem(current.kids, choice) })),
      togglePrice: (band) => setFilters((current) => ({ ...current, prices: toggleItem(current.prices, band) })),
      toggleSale: () => setFilters((current) => ({ ...current, sale: !current.sale })),
      toggleSize: (size) => setFilters((current) => ({ ...current, sizes: toggleItem(current.sizes, size) })),
      toggleColor: (color) => setFilters((current) => ({ ...current, colors: toggleItem(current.colors, color) })),
      toggleTag: (tag) => setFilters((current) => ({ ...current, tags: toggleItem(current.tags, tag) })),
      clearFilters: () => setFilters(emptyFilters),
      member,
      setMember,
      accountOpen,
      toggleAccount: () => setAccountOpen((open) => !open),
      closeAccount: () => setAccountOpen(false),
      bag,
      bagCount: bag.reduce((sum, line) => sum + line.quantity, 0),
      addToBag: ({ productId, size, color }) => {
        const product = data.products.find((item) => item.id === productId);
        const available = product ? selectionQuantity(product, color, size) : 0;
        if (available == null || available < 1) return;
        const key = `${productId}|${size ?? ""}|${color ?? ""}`;
        const existing = bag.find((line) => line.key === key);
        const nextQuantity = Math.min(10, available, (existing?.quantity ?? 0) + 1);
        if (existing && nextQuantity <= existing.quantity) return;
        setBag((current) => {
          const line = current.find((item) => item.key === key);
          if (!line) return [...current, { key, productId, size, color, quantity: 1 }];
          return current.map((item) => (item.key === key ? { ...item, quantity: Math.min(nextQuantity, item.quantity + 1) } : item));
        });
        openOverlay({ type: "added", productId, size, color });
      },
      setQty: (key, quantity) => {
        setBag((current) => {
          const line = current.find((item) => item.key === key);
          if (!line) return current;
          if (quantity <= 0) return current.filter((item) => item.key !== key);
          const product = data.products.find((item) => item.id === line.productId);
          const available = product ? variantQuantity(product.stock, line.color, line.size) : quantity;
          const next = Math.min(quantity, 10, Math.max(available, 0));
          if (next <= 0) return current.filter((item) => item.key !== key);
          return current.map((item) => (item.key === key ? { ...item, quantity: next } : item));
        });
      },
      removeLine: (key) => setBag((current) => current.filter((line) => line.key !== key)),
      clearBag: () => setBag([]),
      favourites,
      toggleFavourite: (productId) =>
        setFavourites((current) => (current.includes(productId) ? current.filter((id) => id !== productId) : [...current, productId])),
      knownOrders,
      rememberOrder: (order) =>
        setKnownOrders((current) => [order, ...current.filter((item) => item.orderId !== order.orderId)].slice(0, 20)),
      overlays,
      push: openOverlay,
      back: backHistory,
      toggleBag: () => {
        if (overlays.at(-1)?.type === "bag") {
          backHistory();
          return;
        }
        if (overlays.some((item) => item.type === "bag")) return;
        openOverlay({ type: "bag" });
      },
      showSuccess: (receipt) => {
        const steps = pushedRef.current;
        const drop = Math.max(0, steps - 1);
        if (drop > 0) {
          suppressPopRef.current += drop;
          window.history.go(-drop);
        } else if (steps === 0) {
          window.history.pushState({ nn: "success" }, "");
        } else {
          window.history.replaceState({ nn: "success" }, "");
        }
        pushedRef.current = 1;
        setOverlays([withId({ type: "success", receipt })]);
      },
      goHome: () => {
        dismissOverlays();
        setSearchOpen(false);
        setSearchQuery("");
        window.setTimeout(() => window.scrollTo({ top: 0, behavior: "smooth" }), 0);
      },
      scrollToCatalog,
      openCategory: (categoryName) => {
        const category = data.categories.find((item) => item.name === categoryName);
        dismissOverlays();
        setSearchOpen(false);
        setSearchQuery("");
        if (category) {
          setDepartment(category.department);
          setFilters((current) => ({ ...current, category: categoryName }));
        }
        scrollToCatalog();
      },
      navDepartments,
      setNavDepartments,
    };
  }, [accountOpen, bag, data, department, favourites, filters, knownOrders, member, navDepartments, overlays, searchOpen, searchQuery]);

  return <StoreContext.Provider value={value}>{children}</StoreContext.Provider>;
}

export function useStore() {
  const value = useContext(StoreContext);
  if (!value) throw new Error("Store is unavailable");
  return value;
}
