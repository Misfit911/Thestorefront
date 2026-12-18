"use client";

import { useState } from "react";
import { ArrowDown, ArrowUp, Check, ChevronDown, GripVertical, Pencil, Plus, Search, Trash2 } from "lucide-react";
import {
  addCategoryAction,
  addDepartmentAction,
  chooseCatalogueAction,
  deleteCategoryAction,
  deleteDepartmentAction,
  moveCategoryAction,
  moveDepartmentAction,
  renameDepartmentAction,
} from "@/app/admin/actions";
import { departmentCatalogue, departmentLimit, type CatalogueDepartment } from "@/lib/industries";
import { CUSTOMS_SLUG } from "@/lib/stores";
import type { StorefrontPayload } from "@/lib/types";

type Choice = { departmentId: string; categoryId?: string; selected: boolean };

const LIMIT_ERROR = "upgrade your plan to add more departments";
const focusRing = "focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-emerald-500";
const iconButton = `grid h-11 w-11 shrink-0 place-items-center rounded-lg text-muted hover:bg-current/5 disabled:opacity-25 ${focusRing}`;

function sameName(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function kindFor(department: CatalogueDepartment, category: boolean) {
  if (department.listing === "service") return category ? "service-category" : "service";
  return category ? "category" : "department";
}

type Props = { data: StorefrontPayload; presets: string[]; onDone: (message: string) => void };

const field = `min-h-11 min-w-0 rounded-lg border border-line bg-transparent px-3 text-base ${focusRing}`;

export function DepartmentCatalogue({ data, presets, onDone }: Props) {
  const catalogue = departmentCatalogue(data.settings.industry);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [pending, setPending] = useState<Record<string, boolean>>({});
  const [rowNote, setRowNote] = useState<Record<string, string>>({});
  const [query, setQuery] = useState("");
  const [tab, setTab] = useState<"product" | "service">("product");
  const [order, setOrder] = useState<string[]>([]);
  const [savingOrder, setSavingOrder] = useState(false);
  const [dragId, setDragId] = useState<string | null>(null);
  const [seen, setSeen] = useState(data.departments);
  const [seenCategories, setSeenCategories] = useState(data.categories);
  const [departments, setDepartments] = useState(data.departments);
  const [categories, setCategories] = useState(data.categories);
  const [editId, setEditId] = useState<string | null>(null);
  const [editName, setEditName] = useState("");
  const [confirmId, setConfirmId] = useState<string | null>(null);
  const [mainName, setMainName] = useState("");
  const [listing, setListing] = useState<"product" | "service">("product");
  const [subName, setSubName] = useState("");
  const [parent, setParent] = useState("");
  const [busy, setBusy] = useState(false);

  // Fresh server data replaces optimistic ticks, except for saves still in flight.
  if (seen !== data.departments) {
    setSeen(data.departments);
    setDepartments(data.departments);
    setTicks((current) => Object.fromEntries(Object.entries(current).filter(([key]) => pending[key])));
  }

  if (seenCategories !== data.categories) {
    setSeenCategories(data.categories);
    setCategories(data.categories);
  }

  const own = departments.filter((entry) => !entry.shared);
  type Entry = (typeof own)[number];
  const customs = data.settings.slug === CUSTOMS_SLUG;
  const limit = departmentLimit(data.settings.plan);
  const hasServices = catalogue.some((department) => department.listing === "service");

  function isEntryFor(entry: Entry, kind: string, id: string, name: string) {
    if (entry.sourceKind === kind && entry.sourceId === id) return true;
    return (!entry.sourceKind || entry.sourceId === "") && sameName(entry.name, name);
  }

  function matches(kind: string, id: string, name: string) {
    if (id in ticks) return ticks[id];
    return own.some((entry) => isEntryFor(entry, kind, id, name));
  }

  /** Finds the catalogue item behind a shop entry, so it can be removed from the list. */
  function sourceOf(entry: Entry) {
    for (const department of catalogue) {
      if (isEntryFor(entry, kindFor(department, false), department.id, department.name)) {
        return { key: department.id, departmentId: department.id, categoryId: undefined, parent: "Whole department" };
      }
      const category = department.categories.find((item) => isEntryFor(entry, kindFor(department, true), item.id, item.name));
      if (category) return { key: category.id, departmentId: department.id, categoryId: category.id, parent: department.name };
    }
    return null;
  }

  const rank = (id: string) => (order.includes(id) ? order.indexOf(id) : order.length);
  const saved = [...own]
    .sort((x, y) => rank(x.id) - rank(y.id))
    .filter((entry) => {
      const source = sourceOf(entry);
      return !source || ticks[source.key] !== false;
    })
    .map((entry) => ({ id: entry.id, name: entry.name, source: sourceOf(entry), saving: false }));

  // Items just added, shown before the server data catches up.
  const added = catalogue.flatMap((department) =>
    [
      { key: department.id, name: department.name, categoryId: undefined as string | undefined, parent: "Whole department", kind: kindFor(department, false) },
      ...department.categories.map((category) => ({ key: category.id, name: category.name, categoryId: category.id as string | undefined, parent: department.name, kind: kindFor(department, true) })),
    ]
      .filter((item) => ticks[item.key] && !own.some((entry) => isEntryFor(entry, item.kind, item.key, item.name)))
      .map((item) => ({ id: `new:${item.key}`, name: item.name, source: { key: item.key, departmentId: department.id, categoryId: item.categoryId, parent: item.parent }, saving: true })),
  );
  const shop = [...saved, ...added];
  const used = shop.length;
  const atCap = !customs && used >= limit;
  const parentSlug = own.some((entry) => entry.slug === parent) ? parent : (own[0]?.slug ?? "");
  const subsOf = (slug: string) => categories.filter((category) => category.department === slug).sort((x, y) => x.sort - y.sort);
  // New items have no saved id yet, so ordering waits for them.
  const locked = savingOrder || added.length > 0;

  async function choose(key: string, rowId: string, input: Choice) {
    if (pending[key]) return;
    setPending((current) => ({ ...current, [key]: true }));
    setTicks((current) => ({ ...current, [key]: input.selected }));
    setRowNote((current) => ({ ...current, [key]: "", [rowId]: "" }));
    const revert = () =>
      setTicks((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
    try {
      const result = await chooseCatalogueAction(data.storeId, input);
      if ("error" in result && result.error) {
        revert();
        const message = result.error === LIMIT_ERROR ? "Upgrade your plan to add more departments." : result.error;
        // Shown under the item itself and under its department in the catalogue.
        setRowNote((current) => ({ ...current, [key]: message, [rowId]: message }));
        return;
      }
      onDone("Saved");
    } catch {
      revert();
      onDone("Couldn't save. Check your connection and try again.");
    } finally {
      setPending((current) => ({ ...current, [key]: false }));
    }
  }

  async function move(id: string, to: number) {
    const ids = shop.map((entry) => entry.id);
    const from = ids.indexOf(id);
    if (locked || from < 0 || to < 0 || to >= ids.length || from === to) return;
    ids.splice(to, 0, ...ids.splice(from, 1));
    const previous = order;
    setOrder(ids);
    setSavingOrder(true);
    try {
      const result = await moveDepartmentAction(data.storeId, ids);
      if ("error" in result && result.error) {
        setOrder(previous);
        onDone(result.error);
      } else onDone("Order saved");
    } catch {
      setOrder(previous);
      onDone("Couldn't save the new order. Try again.");
    } finally {
      setSavingOrder(false);
    }
  }

  const note = (key: string, message: string) => setRowNote((current) => ({ ...current, [key]: message }));

  /** Runs one edit at a time, shows any error beside the control, and reports success. */
  async function run<T extends object>(key: string, action: () => Promise<T>, apply: (result: T) => void) {
    if (busy) return;
    setBusy(true);
    note(key, "");
    try {
      const result = await action();
      if ("error" in result && result.error) note(key, String(result.error));
      else {
        apply(result);
        onDone("Saved");
      }
    } catch {
      note(key, "Couldn't save. Try again.");
    } finally {
      setBusy(false);
    }
  }

  const rename = (id: string) =>
    run(id, () => renameDepartmentAction(data.storeId, id, editName), () => {
      setDepartments((current) => current.map((row) => (row.id === id ? { ...row, name: editName.trim() } : row)));
      setEditId(null);
    });

  const removeDepartment = (id: string, sourceKey?: string) => {
    setConfirmId(null);
    const slug = own.find((entry) => entry.id === id)?.slug;
    return run(id, () => deleteDepartmentAction(data.storeId, id), () => {
      setDepartments((current) => current.filter((row) => row.id !== id));
      setCategories((current) => current.filter((row) => row.department !== slug));
      if (sourceKey) setTicks((current) => ({ ...current, [sourceKey]: false }));
    });
  };

  const removeCategory = (id: string) => {
    setConfirmId(null);
    return run(id, () => deleteCategoryAction(data.storeId, id), () => setCategories((current) => current.filter((row) => row.id !== id)));
  };

  const moveCategory = (slug: string, from: number, to: number) => {
    const ids = subsOf(slug).map((category) => category.id);
    ids.splice(to, 0, ...ids.splice(from, 1));
    return run(ids[to], () => moveCategoryAction(data.storeId, ids), () =>
      setCategories((current) => current.map((row) => (ids.includes(row.id) ? { ...row, sort: ids.indexOf(row.id) } : row))),
    );
  };

  const addMain = (name: string, kind: "product" | "service") =>
    run("add-main", () => addDepartmentAction({ storeId: data.storeId, name, listing: kind }), (result) => {
      if ("department" in result && result.department) setDepartments((current) => [...current, result.department]);
      setMainName("");
    });

  const addSub = () =>
    run("add-sub", () => addCategoryAction({ storeId: data.storeId, name: subName, department: parentSlug }), (result) => {
      if ("category" in result && result.category) setCategories((current) => [...current, result.category]);
      setSubName("");
      setOpen((current) => ({ ...current, [`shop:${parentSlug}`]: true }));
    });

  const alertFor = (key: string) => (rowNote[key] ? <p role="alert" className="w-full py-1 text-sm text-sale">{rowNote[key]}</p> : null);

  const confirmDelete = (name: string, onYes: () => void) => (
    <div className="flex w-full flex-wrap items-center gap-2 py-1 text-sm">
      <span className="min-w-0 flex-1">Delete {name}?</span>
      <button type="button" className={`min-h-11 rounded-full border border-line px-4 ${focusRing}`} onClick={() => setConfirmId(null)}>Keep</button>
      <button type="button" disabled={busy} className={`min-h-11 rounded-full border border-current px-4 font-medium text-sale ${focusRing}`} onClick={onYes}>Delete</button>
    </div>
  );

  const term = query.trim().toLowerCase();
  const visible = catalogue.filter((department) => {
    if (term) {
      // Search covers products and services together.
      return department.name.toLowerCase().includes(term) || department.categories.some((category) => category.name.toLowerCase().includes(term));
    }
    return !hasServices || (department.listing === "service") === (tab === "service");
  });

  return (
    <div className="mx-auto mt-6 max-w-2xl space-y-12">
      <section aria-labelledby="shop-heading" className="space-y-4">
        <div>
          <div className="flex items-baseline justify-between gap-4">
            <h2 id="shop-heading" className="text-lg font-semibold">Your shop</h2>
            <p className="text-sm tabular-nums text-muted">{customs ? `${used} selected` : `${used} of ${limit} used`}</p>
          </div>
          {!customs && limit > 0 ? (
            <div className="mt-2 h-1.5 overflow-hidden rounded-full border border-line">
              <div className="h-full bg-emerald-600 transition-[width] motion-reduce:transition-none" style={{ width: `${Math.min(100, (used / limit) * 100)}%` }} />
            </div>
          ) : null}
          <p className="mt-3 text-sm text-muted">
            {customs ? "The desktop header and phone catalogue row show the first departments. The rest stay in the menu." : "Drag or use the arrows to set the order on your shop."} The shop only shows a category that has products.
          </p>
        </div>

        {shop.length === 0 ? (
          <p className="rounded-xl border border-dashed border-line px-4 py-8 text-center text-sm text-muted">Your shop is empty. Add a main category below{catalogue.length > 0 ? " or pick from the catalogue" : ""}.</p>
        ) : (
          <ol className="space-y-3">
            {shop.map((entry, index) => {
              const source = entry.source;
              const slug = own.find((row) => row.id === entry.id)?.slug;
              const subs = slug ? subsOf(slug) : [];
              const expanded = slug ? (open[`shop:${slug}`] ?? false) : false;
              const editing = editId === entry.id;
              return (
                <li
                  key={entry.id}
                  onDragOver={(event) => { if (dragId) event.preventDefault(); }}
                  onDrop={(event) => {
                    event.preventDefault();
                    if (dragId) void move(dragId, index);
                    setDragId(null);
                  }}
                  className={`rounded-xl border border-line px-2 py-2 ${dragId === entry.id ? "opacity-40" : ""}`}
                >
                  <div className="flex flex-wrap items-center gap-1">
                    <span
                      aria-hidden
                      draggable={!locked && !entry.saving}
                      onDragStart={(event) => { event.dataTransfer.setData("text/plain", entry.id); setDragId(entry.id); }}
                      onDragEnd={() => setDragId(null)}
                      className="hidden cursor-grab px-1 text-muted sm:block"
                    >
                      <GripVertical className="h-4 w-4" />
                    </span>
                    {editing ? (
                      <>
                        <input
                          autoFocus
                          aria-label={`New name for ${entry.name}`}
                          className={`${field} flex-1`}
                          value={editName}
                          onChange={(event) => setEditName(event.target.value)}
                          onKeyDown={(event) => {
                            if (event.key === "Enter") void rename(entry.id);
                            if (event.key === "Escape") setEditId(null);
                          }}
                        />
                        <button type="button" disabled={busy} className={`min-h-11 rounded-full bg-emerald-600 px-4 text-sm text-white ${focusRing}`} onClick={() => void rename(entry.id)}>Save</button>
                        <button type="button" className={`min-h-11 px-2 text-sm text-muted ${focusRing}`} onClick={() => setEditId(null)}>Cancel</button>
                      </>
                    ) : (
                      <>
                        <button type="button" disabled={!slug} aria-expanded={expanded} onClick={() => setOpen((current) => ({ ...current, [`shop:${slug}`]: !expanded }))} className={`flex min-h-11 min-w-32 flex-1 items-center gap-2 rounded-lg px-1 text-left ${focusRing}`}>
                          <ChevronDown aria-hidden className={`h-4 w-4 shrink-0 text-muted ${expanded ? "rotate-180" : ""}`} />
                          <span className="min-w-0">
                            <span className="block truncate font-medium">{entry.name}</span>
                            <span className="block text-xs text-muted">{entry.saving ? "Saving…" : `${subs.length} ${subs.length === 1 ? "subcategory" : "subcategories"}`}</span>
                          </span>
                        </button>
                        {entry.saving ? null : (
                          <div className="ml-auto flex">
                            <button type="button" className={iconButton} aria-label={`Move ${entry.name} up`} disabled={index === 0 || locked} onClick={() => void move(entry.id, index - 1)}><ArrowUp className="h-4 w-4" /></button>
                            <button type="button" className={iconButton} aria-label={`Move ${entry.name} down`} disabled={index === shop.length - 1 || locked} onClick={() => void move(entry.id, index + 1)}><ArrowDown className="h-4 w-4" /></button>
                            <button type="button" className={iconButton} aria-label={`Rename ${entry.name}`} onClick={() => { setEditId(entry.id); setEditName(entry.name); }}><Pencil className="h-4 w-4" /></button>
                            <button type="button" className={`${iconButton} text-sale`} aria-label={`Delete ${entry.name}`} onClick={() => setConfirmId(entry.id)}><Trash2 className="h-4 w-4" /></button>
                          </div>
                        )}
                      </>
                    )}
                    {confirmId === entry.id ? confirmDelete(entry.name, () => void removeDepartment(entry.id, source?.key)) : null}
                    {alertFor(entry.id)}
                    {source ? alertFor(source.key) : null}
                  </div>
                  {expanded && slug ? (
                    <ul className="ml-4 mt-2 border-l border-line pl-3 text-sm">
                      {subs.length === 0 ? <li className="py-2 text-muted">No subcategories yet.</li> : null}
                      {subs.map((category, subIndex) => (
                        <li key={category.id} className="flex flex-wrap items-center gap-1">
                          <span className="min-w-0 flex-1 truncate">{category.name}</span>
                          <button type="button" className={iconButton} aria-label={`Move ${category.name} up`} disabled={subIndex === 0 || busy} onClick={() => void moveCategory(slug, subIndex, subIndex - 1)}><ArrowUp className="h-4 w-4" /></button>
                          <button type="button" className={iconButton} aria-label={`Move ${category.name} down`} disabled={subIndex === subs.length - 1 || busy} onClick={() => void moveCategory(slug, subIndex, subIndex + 1)}><ArrowDown className="h-4 w-4" /></button>
                          <button type="button" className={`${iconButton} text-sale`} aria-label={`Delete ${category.name}`} onClick={() => setConfirmId(category.id)}><Trash2 className="h-4 w-4" /></button>
                          {confirmId === category.id ? confirmDelete(category.name, () => void removeCategory(category.id)) : null}
                          {alertFor(category.id)}
                        </li>
                      ))}
                    </ul>
                  ) : null}
                </li>
              );
            })}
          </ol>
        )}

        <div className="space-y-6 pt-4">
          <form onSubmit={(event) => { event.preventDefault(); void addMain(mainName, data.settings.industry === "electronics-gadgets" ? listing : "product"); }} className="space-y-2">
            <h3 className="font-medium">Add a main category</h3>
            {presets.length > 0 ? (
              <div className="flex flex-wrap gap-2">
                {presets.map((preset) => (
                  <button key={preset} type="button" disabled={atCap || busy} className={`min-h-11 rounded-full border border-line px-4 text-sm disabled:opacity-40 ${focusRing}`} onClick={() => void addMain(preset, "product")}>{preset}</button>
                ))}
              </div>
            ) : null}
            <div className="flex flex-wrap gap-2">
              {data.settings.industry === "electronics-gadgets" ? (
                <select aria-label="Type" className={field} value={listing} onChange={(event) => setListing(event.target.value === "service" ? "service" : "product")}>
                  <option value="product">Product</option>
                  <option value="service">Service</option>
                </select>
              ) : null}
              <input aria-label="Main category name" className={`${field} flex-1`} value={mainName} onChange={(event) => setMainName(event.target.value)} placeholder="Main category name" disabled={atCap} />
              <button type="submit" disabled={atCap || busy || !mainName.trim()} className={`min-h-11 rounded-full bg-emerald-600 px-5 text-sm font-medium text-white disabled:opacity-40 ${focusRing}`}>Add</button>
            </div>
            {atCap ? <p className="text-sm text-muted">You&apos;ve used all {limit}. Upgrade your plan to add more.</p> : null}
            {alertFor("add-main")}
          </form>
          {own.length > 0 ? (
            <form onSubmit={(event) => { event.preventDefault(); void addSub(); }} className="space-y-2">
              <h3 className="font-medium">Add a subcategory</h3>
              <div className="flex flex-wrap gap-2">
                <select aria-label="Main category" className={field} value={parentSlug} onChange={(event) => setParent(event.target.value)}>
                  {own.map((entry) => <option key={entry.id} value={entry.slug}>{entry.name}</option>)}
                </select>
                <input aria-label="Subcategory name" className={`${field} flex-1`} value={subName} onChange={(event) => setSubName(event.target.value)} placeholder="Subcategory name" />
                <button type="submit" disabled={busy || !subName.trim()} className={`min-h-11 rounded-full bg-emerald-600 px-5 text-sm font-medium text-white disabled:opacity-40 ${focusRing}`}>Add</button>
              </div>
              {alertFor("add-sub")}
            </form>
          ) : null}
        </div>
      </section>

      {catalogue.length > 0 ? (
      <section aria-labelledby="add-heading" className="space-y-5 border-t border-line pt-10">
        <div>
          <h2 id="add-heading" className="text-lg font-semibold">Pick from the catalogue</h2>
          <p className="mt-1 text-sm text-muted">A whole department or a single category each counts as one.</p>
        </div>

        <label className="flex min-h-12 items-center gap-3 rounded-xl border border-line px-4 focus-within:border-emerald-500">
          <Search aria-hidden className="h-4 w-4 text-muted" />
          <span className="sr-only">Search departments and categories</span>
          <input type="search" value={query} onChange={(event) => setQuery(event.target.value)} placeholder="Search departments and categories" className="w-full bg-transparent text-base outline-none" />
        </label>

        {hasServices && !term ? (
          <div>
            <div className="grid grid-cols-2 gap-1 rounded-xl border border-line p-1">
              {(["product", "service"] as const).map((value) => (
                <button key={value} type="button" aria-pressed={tab === value} onClick={() => setTab(value)} className={`min-h-10 rounded-lg text-sm font-medium ${focusRing} ${tab === value ? "bg-emerald-600 text-white" : "text-muted"}`}>
                  {value === "product" ? "Products" : "Services"}
                </button>
              ))}
            </div>
            <p className="mt-2 text-sm text-muted">{tab === "product" ? "Customers buy these through the bag and checkout." : "Customers enquire about these. No bag or checkout."}</p>
          </div>
        ) : null}

        {visible.length === 0 ? <p className="py-6 text-center text-sm text-muted">{term ? `Nothing matches “${query.trim()}”.` : "Nothing to add here yet."}</p> : null}

        <div className="space-y-3">
          {visible.map((department) => {
            const selected = matches(kindFor(department, false), department.id, department.name);
            const chosen = department.categories.filter((category) => matches(kindFor(department, true), category.id, category.name));
            const nameHit = department.name.toLowerCase().includes(term);
            const categories = term && !nameHit ? department.categories.filter((category) => category.name.toLowerCase().includes(term)) : department.categories;
            const expanded = term ? true : open[department.id] ?? false;
            const summary = selected ? "Whole department added" : chosen.length > 0 ? `${chosen.length} of ${department.categories.length} categories added` : `${department.categories.length} categories`;
            return (
              <div key={department.id} className={`rounded-xl border ${selected || chosen.length > 0 ? "border-emerald-600" : "border-line"}`}>
                <div className="flex items-center gap-3 p-3">
                  <button type="button" aria-expanded={expanded} onClick={() => setOpen((current) => ({ ...current, [department.id]: !expanded }))} className={`flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg text-left ${focusRing}`}>
                    <ChevronDown aria-hidden className={`h-4 w-4 shrink-0 text-muted transition-transform motion-reduce:transition-none ${expanded ? "rotate-180" : ""}`} />
                    <span className="min-w-0">
                      <span className="block font-medium">{department.name}</span>
                      <span className="block text-xs text-muted">{summary}</span>
                    </span>
                  </button>
                  <button
                    type="button"
                    aria-pressed={selected}
                    aria-label={selected ? `Remove all of ${department.name}` : `Add all of ${department.name}`}
                    disabled={pending[department.id]}
                    onClick={() => void choose(department.id, department.id, { departmentId: department.id, selected: !selected })}
                    className={`flex min-h-11 shrink-0 items-center gap-1.5 rounded-full border px-4 text-sm font-medium disabled:opacity-50 ${focusRing} ${selected ? "border-emerald-600 bg-emerald-600 text-white" : "border-line"}`}
                  >
                    {selected ? <Check className="h-4 w-4" /> : <Plus className="h-4 w-4" />}
                    {selected ? "Added" : "Add all"}
                  </button>
                </div>
                {rowNote[department.id] ? <p role="alert" className="px-4 pb-3 text-sm text-sale">{rowNote[department.id]}</p> : null}
                {expanded ? (
                  <ul className="flex flex-wrap gap-2 border-t border-line p-4">
                    {categories.map((category) => {
                      const on = chosen.some((item) => item.id === category.id);
                      return (
                        <li key={category.id}>
                          <button
                            type="button"
                            aria-pressed={on}
                            disabled={pending[category.id]}
                            onClick={() => void choose(category.id, department.id, { departmentId: department.id, categoryId: category.id, selected: !on })}
                            className={`flex min-h-11 items-center gap-2 rounded-full border px-4 text-sm disabled:opacity-50 ${focusRing} ${on ? "border-emerald-600 bg-emerald-600 text-white" : "border-line"}`}
                          >
                            {on ? <Check aria-hidden className="h-4 w-4" /> : <Plus aria-hidden className="h-4 w-4 text-muted" />}
                            {category.name}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
      </section>
      ) : null}
    </div>
  );
}