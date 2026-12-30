"use client";

import { Camera } from "lucide-react";
import { useEffect, useId, useRef, useState } from "react";
import { stockIsSellable, stockMatrix, effectiveAttributes, type CommerceDraft, type FieldSource } from "@/lib/commerce/draft";
import { variantLabels, variantRules } from "@/lib/industries";
import { MAX_PRODUCT_IMAGES } from "@/lib/stores";
import { ProductDetailsFields } from "@/components/commerce/product-details-fields";
import { SocialCaptionsSection, type SocialChannelState } from "@/components/commerce/social-captions-section";
import type { SocialListingKind } from "@/lib/social-captions";

const COLOUR_NAMES = ["Black", "White", "Navy", "Blue", "Grey", "Beige", "Brown", "Red", "Green", "Pink", "Yellow", "Orange", "Purple", "Cream", "Olive", "Khaki", "Burgundy"];
const MAX_ASSIGNMENTS = 10;

export type ReviewCatalogue = { slug: string; name: string; categories: string[] };
export type ReviewImage = { id: string; thumbKey: string; colourName: string; isBaseline: boolean; colourId?: string };

function photosForColour(images: ReviewImage[], colour: { id?: string; name: string }) {
  if (colour.id) {
    const matched = images.filter((image) => image.colourId === colour.id);
    if (matched.length > 0) return matched;
  }
  const name = colour.name.trim().toLowerCase();
  if (!name) return [];
  return images.filter((image) => image.colourName.toLowerCase() === name);
}

function studioPhotoUrl(key: string) {
  return `/api/admin/ai-studio/uploads/file?key=${encodeURIComponent(key)}`;
}

function catalogueDepartment(catalogue: ReviewCatalogue[], value: string) {
  const key = value.trim().toLowerCase();
  return catalogue.find((item) => item.slug.toLowerCase() === key || item.name.toLowerCase() === key);
}

const OPTIONAL_MARKS = new Set(["compareAtKes", "tags", "badge", "membersOnly", "barcode", "weight", "sku", "seoTitle", "seoDescription", "marketing", "socialCaptions", "gender", "kids"]);
const REQUIRED_MARKS = new Set(["name", "subtitle", "description", "priceKes", "sizes", "stock", "colours", "departments"]);

export type PublishValidationField = "name" | "subtitle" | "description" | "priceKes" | "departments" | "colours" | "sizes" | "stock";

export function publishValidationFields(draft: CommerceDraft, industry: string) {
  const invalid = new Set<PublishValidationField>();
  const rules = variantRules(industry, effectiveAttributes(draft, industry));
  if (!draft.name.trim() || draft.fields.name === "verify") invalid.add("name");
  if (!draft.subtitle.trim() || draft.fields.subtitle === "verify") invalid.add("subtitle");
  if (!draft.description.trim() || draft.fields.description === "verify") invalid.add("description");
  if (draft.priceKes == null || !Number.isFinite(draft.priceKes) || draft.priceKes <= 0 || draft.fields.priceKes === "verify") invalid.add("priceKes");
  if (!draft.departments.some((entry) => entry.department.trim() && entry.category.trim()) || draft.fields.departments === "verify") invalid.add("departments");
  const namedColours = draft.colours.filter((colour) => colour.name.trim());
  if (rules.colour && (namedColours.length === 0 || draft.fields.colours === "verify")) invalid.add("colours");
  const checkedColours = rules.colour && namedColours.length > 0 ? namedColours : [{ name: "" }];
  const missingSize = rules.size && checkedColours.some((colour) => {
    const labels = [...new Set(draft.stock.filter((row) => row.colorName.trim().toLowerCase() === colour.name.trim().toLowerCase()).map((row) => row.sizeLabel.trim()))];
    return !labels.some(Boolean);
  });
  if (missingSize || (rules.size && draft.fields.sizes === "verify")) invalid.add("sizes");
  if (!stockIsSellable(draft, rules) || draft.fields.stock === "verify") invalid.add("stock");
  return invalid;
}

export function publishValidationMessage(invalid: Set<PublishValidationField>, industry = "apparel") {
  const variant = variantLabels(industry);
  const labels: Record<PublishValidationField, string> = {
    name: "name",
    subtitle: "subtitle",
    description: "description",
    priceKes: "price",
    departments: "department and category",
    colours: variant.colour.toLowerCase(),
    sizes: variant.size.toLowerCase(),
    stock: "stock quantity above 0",
  };
  const fields = [...invalid].map((field) => labels[field]);
  return fields.length === 1 ? `Fix ${fields[0]} before publishing.` : `Fix these fields before publishing: ${fields.join(", ")}.`;
}

function fieldPill(field: string, source: FieldSource | undefined, empty: boolean, rules: { colour: boolean; size: boolean } = { colour: true, size: true }) {
  const optional = new Set(OPTIONAL_MARKS);
  const required = new Set(REQUIRED_MARKS);
  if (!rules.colour) {
    optional.add("colours");
    required.delete("colours");
  }
  if (!rules.size) {
    optional.add("sizes");
    required.delete("sizes");
  }
  if (field === "badge" && empty) return { text: "Missing", className: "bg-orange-500/15 text-orange-700" };
  if (optional.has(field) && empty) return { text: "Optional", className: "bg-canvas text-muted" };
  if (required.has(field) && (empty || source === "missing")) return { text: "Missing", className: "bg-sale/15 text-sale" };
  if (source === "generated" && !empty) return { text: "Generated", className: "bg-canvas text-muted" };
  if (source === "defaulted" && !empty) return { text: "Defaulted", className: "bg-canvas text-muted" };
  if (source === "provided") return { text: "Provided", className: "bg-canvas text-muted" };
  if (source === "edited") return { text: "Edited", className: "bg-canvas text-muted" };
  if (source === "verify") return { text: "Verify", className: "bg-canvas text-muted" };
  return null;
}

export function ReviewFields({
  draft,
  catalogue,
  images,
  busy,
  onChange,
  onApprove,
  onUpload,
  onRemovePhoto,
  onBindFlush,
  onSaveStateChange,
  imageSrc = studioPhotoUrl,
  memberPrices = true,
  currency = "KES",
  industry = "apparel",
  validationRequested = false,
  slug,
  connectedChannels = [],
  shopUrlPreview,
  listingKind = "product",
}: {
  draft: CommerceDraft;
  catalogue: ReviewCatalogue[];
  images: ReviewImage[];
  busy: boolean;
  onChange: (draft: CommerceDraft) => Promise<void> | void;
  onApprove: () => void;
  onUpload: (colour: string, files: FileList | null) => Promise<void>;
  onRemovePhoto: (imageId: string) => Promise<void>;
  onBindFlush: (flush: (() => Promise<CommerceDraft>) | null) => void;
  onSaveStateChange?: (state: { dirty: boolean; saving: boolean; error: string | null }) => void;
  imageSrc?: (key: string) => string;
  memberPrices?: boolean;
  currency?: string;
  industry?: string;
  validationRequested?: boolean;
  slug?: string;
  connectedChannels?: SocialChannelState[];
  shopUrlPreview?: string;
  listingKind?: SocialListingKind;
}) {
  const [local, setLocal] = useState(draft);
  const localRef = useRef(draft);
  const committed = useRef(JSON.stringify(draft));
  const revisionRef = useRef(0);
  const persistedRevisionRef = useRef(0);
  const savePromiseRef = useRef<Promise<void> | null>(null);
  const saveTimerRef = useRef<number | null>(null);
  const saveErrorRef = useRef<string | null>(null);
  const onChangeRef = useRef(onChange);
  const onSaveStateChangeRef = useRef(onSaveStateChange);
  const onBindFlushRef = useRef(onBindFlush);
  const flushRef = useRef<() => Promise<CommerceDraft>>(async () => localRef.current);
  onChangeRef.current = onChange;
  onSaveStateChangeRef.current = onSaveStateChange;
  onBindFlushRef.current = onBindFlush;
  if (revisionRef.current === persistedRevisionRef.current) localRef.current = local;

  function reportSaveState() {
    onSaveStateChangeRef.current?.({
      dirty: revisionRef.current !== persistedRevisionRef.current,
      saving: savePromiseRef.current !== null,
      error: saveErrorRef.current,
    });
  }

  function clearScheduledSave() {
    if (saveTimerRef.current !== null) {
      window.clearTimeout(saveTimerRef.current);
      saveTimerRef.current = null;
    }
  }

  function latestIsPersisted() {
    return revisionRef.current === persistedRevisionRef.current && JSON.stringify(localRef.current) === committed.current;
  }

  async function drainSaves(): Promise<void> {
    for (;;) {
      const revision = revisionRef.current;
      const snapshot = localRef.current;
      const snapshotJson = JSON.stringify(snapshot);
      if (snapshotJson !== committed.current) {
        try {
          await onChangeRef.current(snapshot);
        } catch (error) {
          const message = error instanceof Error ? error.message : "The changes could not be saved";
          saveErrorRef.current = message;
          reportSaveState();
          throw error instanceof Error ? error : new Error(message);
        }
        if (revisionRef.current === revision) {
          committed.current = snapshotJson;
          persistedRevisionRef.current = revision;
          saveErrorRef.current = null;
        } else {
          committed.current = snapshotJson;
        }
        reportSaveState();
      } else if (revisionRef.current === revision) {
        persistedRevisionRef.current = revision;
        saveErrorRef.current = null;
        reportSaveState();
      }
      await Promise.resolve();
      if (latestIsPersisted()) return;
    }
  }

  function persistLatest(): Promise<void> {
    if (savePromiseRef.current) return savePromiseRef.current;
    let resolveRun!: () => void;
    let rejectRun!: (error: unknown) => void;
    const tracked = new Promise<void>((resolve, reject) => {
      resolveRun = resolve;
      rejectRun = reject;
    }).finally(() => {
      if (savePromiseRef.current === tracked) savePromiseRef.current = null;
      reportSaveState();
    });
    savePromiseRef.current = tracked;
    reportSaveState();
    void drainSaves().then(resolveRun, rejectRun);
    return tracked;
  }

  async function flushDraft(): Promise<CommerceDraft> {
    clearScheduledSave();
    await persistLatest();
    if (!latestIsPersisted()) await persistLatest();
    if (!latestIsPersisted()) throw new Error(saveErrorRef.current || "The changes could not be saved");
    return localRef.current;
  }
  flushRef.current = flushDraft;

  function scheduleSave() {
    clearScheduledSave();
    saveTimerRef.current = window.setTimeout(() => {
      saveTimerRef.current = null;
      void persistLatest().catch(() => undefined);
    }, 800);
  }

  useEffect(() => {
    const incoming = JSON.stringify(draft);
    if (incoming === JSON.stringify(localRef.current)) return;
    if (revisionRef.current !== persistedRevisionRef.current || savePromiseRef.current) return;
    committed.current = incoming;
    localRef.current = draft;
    setLocal(draft);
    saveErrorRef.current = null;
    reportSaveState();
  }, [draft]);

  useEffect(() => {
    onBindFlushRef.current(() => flushRef.current());
    return () => {
      clearScheduledSave();
      onBindFlushRef.current(null);
    };
  }, []);

  useEffect(() => {
    if (localRef.current.attributes) return;
    const rules = variantRules(industry, effectiveAttributes(localRef.current, industry));
    void commit({ attributes: { colour: rules.colour, size: rules.size } }, "attributes");
    // Keep the review option state explicit so later size/colour edits cannot uncheck them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [industry]);

  async function flushThenUpload(colourName: string, files: FileList | null) {
    if (!files?.length) return;
    try {
      await flushDraft();
    } catch {
      return;
    }
    await onUpload(colourName, files);
  }

  function remember(next: CommerceDraft) {
    localRef.current = next;
    setLocal(next);
    return next;
  }
  function stage(patch: Partial<CommerceDraft>, key: string, options?: { autosave?: boolean }) {
    const fields = { ...localRef.current.fields, ...(patch.fields ?? {}), [key]: patch.fields?.[key] ?? "edited" as const };
    const next = { ...localRef.current, ...patch, imageLinks: patch.imageLinks ?? localRef.current.imageLinks ?? [], fields };
    localRef.current = next;
    setLocal(next);
    revisionRef.current += 1;
    saveErrorRef.current = null;
    reportSaveState();
    if (options?.autosave !== false) scheduleSave();
    return next;
  }
  async function commit(patch?: Partial<CommerceDraft>, key?: string) {
    const next = patch && key ? stage(patch, key) : localRef.current;
    if (!patch || !key) {
      if (JSON.stringify(next) !== committed.current) {
        revisionRef.current += 1;
        reportSaveState();
      }
    }
    clearScheduledSave();
    remember(next);
    try {
      await persistLatest();
    } catch {
      // saveErrorRef/reportSaveState already set by persistLatest().
    }
  }
  const colours = local.colours.length > 0 ? local.colours : [{ name: "", hex: "#111111" }];
  const departments = local.departments.length > 0 ? local.departments : [{ department: "", category: "" }];
  const fallbackSizes = local.sizes.map((size) => size.trim()).filter(Boolean);
  function sizesFor(name: string) {
    const key = name.trim().toLowerCase();
    const rows = local.stock.filter((row) => row.colorName.trim().toLowerCase() === key);
    if (rows.length > 0) {
      const labels = [...new Set(rows.map((row) => row.sizeLabel))];
      return labels.length > 0 ? labels : [""];
    }
    return fallbackSizes.length > 0 ? [...fallbackSizes] : [""];
  }
  function syncSizes(stockRows: CommerceDraft["stock"]) {
    const names = [...new Set(stockRows.map((row) => row.colorName.trim()).filter(Boolean))];
    const primary = names[0]?.toLowerCase() ?? "";
    const primaryRows = stockRows.filter((row) => row.colorName.trim().toLowerCase() === primary);
    const primarySizes = [...new Set(primaryRows.map((row) => row.sizeLabel.trim()).filter(Boolean))];
    return primarySizes.length > 0 ? primarySizes : [...new Set(stockRows.map((row) => row.sizeLabel.trim()).filter(Boolean))];
  }
  const rules = variantRules(industry, effectiveAttributes(local, industry));
  const labels = rules.labels;
  const stock = stockMatrix(colours, fallbackSizes, local.stock);
  const departmentEmpty = !local.departments.some((entry) => entry.department.trim() && entry.category.trim());
  const colourEmpty = rules.colour && !local.colours.some((colour) => colour.name.trim());
  const sizeEmpty = rules.size && !stock.some((row) => row.sizeLabel.trim());
  const stockEmpty = local.stock.length === 0;
  const listId = useId();
  
  const stockAxisLabel = [rules.colour ? labels.colour.toLowerCase() : "", rules.size ? labels.size.toLowerCase() : ""].filter(Boolean).join(" and ") || "variant";
  const apparel = !industry || industry === "apparel";
  const publishInvalid = validationRequested ? publishValidationFields(local, industry) : new Set<PublishValidationField>();
  const imageEmpty = !images.some((image) => image.thumbKey.trim()) && !(local.imageLinks ?? []).some((group) => group.links.some((link) => link.trim()));
  return (
    <>
      <Field field="name" label="Name" value={local.name} source={local.fields.name} invalid={publishInvalid.has("name")} onChange={(name) => stage({ name }, "name")} onBlur={() => commit()} />
      <Field field="subtitle" label="Subtitle" value={local.subtitle} source={local.fields.subtitle} invalid={publishInvalid.has("subtitle")} onChange={(subtitle) => stage({ subtitle }, "subtitle")} onBlur={() => commit()} />
      <Field field="priceKes" label={currency === "GBP" ? "Price in pounds" : "Price in KES"} value={local.priceKes ? String(local.priceKes) : ""} source={local.fields.priceKes} invalid={publishInvalid.has("priceKes")} onChange={(value) => stage({ priceKes: Number(value) || null }, "priceKes")} onBlur={() => commit()} onApprove={onApprove} />
      <Field field="compareAtKes"  label={currency === "GBP" ? "Compare-at price in pounds" : "Compare-at price in KES"} value={local.compareAtKes ? String(local.compareAtKes) : ""} source={local.fields.compareAtKes} onChange={(value) => stage({ compareAtKes: Number(value) || null }, "compareAtKes")} onBlur={() => commit()} />
      {memberPrices ? (
        <>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={Boolean(local.membersOnly)} onChange={(event) => commit({ membersOnly: event.target.checked }, "membersOnly")} />
            Members only
          </label>
          <p className="text-sm text-muted">Members pay the set price. Everyone else pays the compare-at price.</p>
        </>
      ) : null}
      <Field field="badge" label="Badge" value={local.badge} source={local.fields.badge} onChange={(badgeText) => stage({ badge: badgeText }, "badge")} onBlur={() => commit()} />
      {apparel ? (
        <>
          <label className="block text-sm">
            Gender
            <select className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" value={local.gender} onChange={(event) => commit({ gender: event.target.value as CommerceDraft["gender"] }, "gender")}>
              <option value="men">Men</option>
              <option value="women">Women</option>
              <option value="unisex">Unisex</option>
            </select>
          </label>
          <label className="flex items-center gap-2 text-sm">
            <input type="checkbox" checked={local.kids} onChange={(event) => commit({ kids: event.target.checked }, "kids")} />
            Kids product
          </label>
        </>
      ) : null}
      <ProductDetailsFields
        industry={industry}
        values={local.details ?? {}}
        renderBadge={(field, value) => (
          <Mark
            field={field.key}
            source={local.detailSources?.[field.key] ?? local.fields.details}
            empty={!value.trim()}
          />
        )}
        onChange={(key, value) => {
          const nextDetails = { ...(localRef.current.details ?? {}), [key]: value };
          const nextSources = { ...(localRef.current.detailSources ?? {}), [key]: "edited" as FieldSource };
          stage({ details: nextDetails, detailSources: nextSources }, "details");
        }}
        onBlur={() => commit()}
        onCommit={(key, value) => {
          const nextDetails = { ...(localRef.current.details ?? {}), [key]: value };
          const nextSources = { ...(localRef.current.detailSources ?? {}), [key]: "edited" as FieldSource };
          commit({ details: nextDetails, detailSources: nextSources }, "details");
        }}
      />
      <Field field="description" label="Description" value={local.description} source={local.fields.description} invalid={publishInvalid.has("description")} multiline onChange={(description) => stage({ description }, "description")} onBlur={() => commit()} />
      <Field field="tags" label="Tags" value={(local.tags ?? []).join(", ")} source={local.fields.tags} onChange={(value) => stage({ tags: value.split(",").map((tag) => tag.trim()).filter(Boolean) }, "tags")} onBlur={() => commit()} />
      <div aria-invalid={publishInvalid.has("departments")}>
        <p className="text-sm font-medium">Departments and categories <Mark field="departments" source={local.fields.departments} empty={departmentEmpty} /></p>
        {departments.map((entry, index) => {
          const match = catalogueDepartment(catalogue, entry.department);
          const choices = match?.categories ?? [];
          const departmentText = match?.name ?? entry.department;
          return (
            <div key={`department-${index}`} className="mt-2 grid grid-cols-1 gap-2 sm:grid-cols-[minmax(0,1fr)_minmax(0,1fr)_auto]">
              <input aria-invalid={publishInvalid.has("departments") && (!entry.department.trim() || !entry.category.trim())} className="h-11 rounded-lg border border-line bg-transparent px-2 text-sm" list={`${listId}-department-${index}`} placeholder="Department" value={departmentText} onChange={(event) => {
                const current = localRef.current.departments.length > 0 ? localRef.current.departments : [{ department: "", category: "" }];
                const next = current.map((item, itemIndex) => itemIndex === index ? { ...item, department: event.target.value } : item);
                stage({ departments: next }, "departments");
              }} onBlur={(event) => {
                const known = catalogueDepartment(catalogue, event.target.value);
                const current = localRef.current.departments.length > 0 ? localRef.current.departments : [{ department: "", category: "" }];
                const next = current.map((item, itemIndex) => itemIndex === index ? { ...item, department: known?.slug ?? event.target.value.trim() } : item);
                commit({ departments: next }, "departments");
              }} />
              <datalist id={`${listId}-department-${index}`}>
                {catalogue.map((department) => <option key={department.slug} value={department.name} />)}
              </datalist>
              <input aria-invalid={publishInvalid.has("departments") && (!entry.department.trim() || !entry.category.trim())} className="h-11 rounded-lg border border-line bg-transparent px-2 text-sm" list={`${listId}-category-${index}`} placeholder="Category" value={entry.category} onChange={(event) => {
                const current = localRef.current.departments.length > 0 ? localRef.current.departments : [{ department: "", category: "" }];
                const next = current.map((item, itemIndex) => itemIndex === index ? { ...item, category: event.target.value } : item);
                stage({ departments: next }, "departments");
              }} onBlur={() => commit()} />
              <datalist id={`${listId}-category-${index}`}>
                {choices.map((category) => <option key={category} value={category} />)}
              </datalist>
              <button type="button" className="text-sm underline" onClick={() => commit({ departments: departments.filter((_, item) => item !== index) }, "departments")}>Remove</button>
            </div>
          );
        })}
        {departments.length < MAX_ASSIGNMENTS ? (
          <button type="button" className="mt-2 text-sm underline" onClick={() => commit({ departments: [...departments, { department: "", category: "" }] }, "departments")}>Add department</button>
        ) : null}
      </div>
      {rules.colour ? (
      <div aria-invalid={publishInvalid.has("colours")}>
        <p className="text-sm font-medium">{labels.colour === "Colour" ? "Colours" : labels.colour} <Mark field="colours" source={local.fields.colours} empty={colourEmpty} rules={rules} /></p>
        {colours.map((colour, index) => (
          <div key={`colour-${index}`} className="mt-2 grid grid-cols-[minmax(0,1fr)_auto_auto] items-center gap-2">
            <input aria-invalid={publishInvalid.has("colours") && !colour.name.trim()} className="h-11 rounded-lg border border-line bg-transparent px-2 text-sm" list={`${listId}-colour-${index}`} placeholder="Colour name" value={colour.name} onChange={(event) => {
              const name = event.target.value;
              const current = localRef.current;
              const list = current.colours.length > 0 ? current.colours : [{ name: "", hex: "#111111" }];
              const previous = list[index]?.name ?? "";
              const next = list.map((item, itemIndex) => itemIndex === index ? { ...item, name } : item);
              const imageLinks = (current.imageLinks ?? []).map((group) => group.colorName.toLowerCase() === previous.trim().toLowerCase() ? { ...group, colorName: name } : group);
              const renamed = current.stock.map((row) => row.colorName.toLowerCase() === previous.trim().toLowerCase() ? { ...row, colorName: name } : row);
              stage({ colours: next, imageLinks, stock: renamed }, "colours");
            }} onBlur={() => commit()} />
            <datalist id={`${listId}-colour-${index}`}>
              {COLOUR_NAMES.map((name) => <option key={name} value={name} />)}
            </datalist>
            <input type="color" aria-label="Colour" className="h-10 w-14 cursor-pointer rounded-lg border border-line bg-transparent p-1" value={/^#[0-9a-fA-F]{6}$/.test(colour.hex) ? colour.hex : "#111111"} onChange={(event) => commit({ colours: colours.map((item, itemIndex) => itemIndex === index ? { ...item, hex: event.target.value } : item) }, "colours")} />
            <button type="button" className="text-sm underline" onClick={() => {
              const removed = colours[index]?.name ?? "";
              const next = colours.filter((_, item) => item !== index);
              const nextStock = local.stock.filter((row) => row.colorName.trim().toLowerCase() !== removed.trim().toLowerCase());
              commit({ colours: next, stock: nextStock, sizes: syncSizes(nextStock) }, "colours");
            }}>Remove</button>
          </div>
        ))}
        <button type="button" className="mt-2 text-sm underline" onClick={() => {
          const nextColours = [...colours, { name: "", hex: "#111111" }];
          const template = syncSizes(local.stock);
          const additions = (template.length > 0 ? template : [""]).map((sizeLabel) => ({ colorName: "", sizeLabel, quantity: 1 }));
          commit({ colours: nextColours, stock: [...local.stock, ...additions], sizes: syncSizes([...local.stock, ...additions]) }, "colours");
        }}>Add colour</button>
      </div>
      ) : null}
      {rules.size ? (
      <div aria-invalid={publishInvalid.has("sizes")}>
        <p className="text-sm font-medium">{labels.size === "Size" ? "Sizes" : labels.size} <Mark field="sizes" source={local.fields.sizes} empty={sizeEmpty} rules={rules} /></p>
        <p className="mt-1 text-sm text-muted">Sizes are set per colour.</p>
        {colours.map((colour, colourIndex) => {
          const name = colour.name.trim();
          const colourSizes = sizesFor(colour.name);
          return (
            <div key={`sizes-${colourIndex}`} className="mt-3 rounded-xl border border-line p-3">
              <p className="text-sm font-medium">{name || `Colour ${colourIndex + 1}`}</p>
              {colourSizes.map((size, index) => (
                <div key={`size-${colourIndex}-${index}`} className="mt-2 flex flex-wrap items-center gap-2">
                  <input aria-invalid={publishInvalid.has("sizes") && !size.trim()} className="h-11 min-w-0 flex-1 rounded-lg border border-line bg-transparent px-2 text-sm" placeholder={rules.size ? "Required" : ""} value={size} onChange={(event) => {
                    const current = localRef.current;
                    const key = (colour.name || name).trim().toLowerCase();
                    const list = sizesFor(colour.name);
                    const previous = list[index] ?? "";
                    const rows = current.stock.filter((row) => row.colorName.trim().toLowerCase() === key);
                    const others = current.stock.filter((row) => row.colorName.trim().toLowerCase() !== key);
                    const updatedRows = (rows.length > 0 ? rows : list.map((sizeLabel) => ({ colorName: colour.name, sizeLabel, quantity: 1 }))).map((row, rowIndex) =>
                      rowIndex === index || row.sizeLabel.toLowerCase() === previous.trim().toLowerCase() ? { ...row, sizeLabel: event.target.value } : row,
                    );
                    const nextStock = [...others, ...updatedRows];
                    stage({ stock: nextStock, sizes: syncSizes(nextStock) }, "sizes");
                  }} onBlur={() => commit()} />
                  <button type="button" className="text-sm underline" onClick={() => {
                    const current = localRef.current;
                    const key = colour.name.trim().toLowerCase();
                    const list = sizesFor(colour.name);
                    const removed = list[index] ?? "";
                    const rows = current.stock.filter((row) => row.colorName.trim().toLowerCase() === key);
                    const others = current.stock.filter((row) => row.colorName.trim().toLowerCase() !== key);
                    const updatedRows = (rows.length > 0 ? rows : list.map((sizeLabel) => ({ colorName: colour.name, sizeLabel, quantity: 1 }))).filter((row, rowIndex) =>
                      rowIndex !== index && row.sizeLabel.toLowerCase() !== removed.trim().toLowerCase(),
                    );
                    const nextStock = [...others, ...(updatedRows.length > 0 ? updatedRows : [{ colorName: colour.name, sizeLabel: "", quantity: 0 }])];
                    commit({ stock: nextStock, sizes: syncSizes(nextStock) }, "sizes");
                  }}>Remove</button>
                </div>
              ))}
              <button type="button" className="mt-2 text-sm underline" onClick={() => {
                const current = localRef.current;
                const key = colour.name.trim().toLowerCase();
                const nextStock = [...current.stock, { colorName: colour.name, sizeLabel: "", quantity: 1 }];
                commit({ stock: nextStock, sizes: syncSizes(nextStock) }, "sizes");
              }}>Add size</button>
            </div>
          );
        })}
      </div>
      ) : null}
      <div aria-invalid={publishInvalid.has("stock")}>
        <p className="text-sm font-medium">Stock by {stockAxisLabel} <Mark field="stock" source={local.fields.stock} empty={stockEmpty} /></p>
        <p className="mt-1 text-sm text-muted">Available to sell for that {stockAxisLabel}.</p>
        {stock.map((row) => (
          <div key={`${row.colorName}|${row.sizeLabel}`} className="mt-2 grid grid-cols-1 items-center gap-2 text-sm sm:grid-cols-[minmax(0,1fr)_6rem]">
            <span>{[row.colorName, row.sizeLabel].filter(Boolean).join(" / ") || "One product"}</span>
            <input type="number" min={0} aria-invalid={publishInvalid.has("stock") && row.quantity <= 0} className="h-11 rounded-lg border border-line bg-transparent px-2" value={row.quantity} onChange={(event) => {
              const quantity = Math.max(0, Math.floor(Number(event.target.value) || 0));
              const nextStock = stock.map((entry) => entry.colorName === row.colorName && entry.sizeLabel === row.sizeLabel ? { ...entry, quantity } : entry);
              stage({ stock: nextStock, sizes: syncSizes(nextStock) }, "stock");
            }} onBlur={() => commit()} />
          </div>
        ))}
      </div>
      <div className="space-y-3" aria-invalid={validationRequested && imageEmpty}>
        <p className="text-sm font-medium">Images</p>
        <p className="text-xs text-muted">Each colour can have up to {MAX_PRODUCT_IMAGES} photos.</p>
        {colours.map((colour, index) => {
          const name = colour.name.trim();
          const photos = photosForColour(images, colour);
          const storedName = photos[0]?.colourName || name;
          const links = name ? ((local.imageLinks ?? []).find((group) => group.colorName.toLowerCase() === name.toLowerCase())?.links ?? [""]) : [""];
          const used = photos.length + links.filter((link) => link.trim()).length;
          const full = !name || used >= MAX_PRODUCT_IMAGES;
          return (
            <div key={`images-${index}`} className="space-y-2 rounded-xl border border-line p-3">
              <p className="text-sm">{name || "Name the colour before adding photos"}</p>
              {photos.length > 0 ? (
                <div className="flex gap-2 overflow-x-auto">
                  {photos.map((image) => (
                    <div key={image.id} className="relative">
                      <img alt="" src={imageSrc(image.thumbKey)} className={`h-16 w-16 rounded-lg object-cover ${image.isBaseline ? "outline outline-2 outline-offset-2 outline-emerald-500" : ""}`} />
                      <button type="button" className="mt-1 text-xs underline" onClick={() => void onRemovePhoto(image.id)}>Remove</button>
                    </div>
                  ))}
                </div>
              ) : null}
              {links.map((link, linkIndex) => (
                <div key={`link-${index}-${linkIndex}`}>
                  <input className="h-11 w-full rounded-lg border border-line bg-transparent px-2 text-sm" placeholder="Image link" value={link} onChange={(event) => {
                    const next = links.map((item, itemIndex) => itemIndex === linkIndex ? event.target.value : item);
                    const imageLinks = [...(local.imageLinks ?? []).filter((group) => group.colorName.toLowerCase() !== name.toLowerCase()), { colorName: name, links: next }];
                    stage({ imageLinks }, "colours");
                  }} onBlur={() => commit()} />
                  {links.length > 1 ? <button type="button" className="mt-1 text-sm underline" onClick={() => {
                    const next = links.filter((_, itemIndex) => itemIndex !== linkIndex);
                    const imageLinks = [...(local.imageLinks ?? []).filter((group) => group.colorName.toLowerCase() !== name.toLowerCase()), { colorName: name, links: next.length > 0 ? next : [""] }];
                    commit({ imageLinks }, "colours");
                  }}>Remove link</button> : null}
                </div>
              ))}
              <div className="flex flex-wrap gap-3">
                <label className={`inline-flex h-11 items-center rounded-lg border border-line px-3 text-sm ${full || busy ? "pointer-events-none opacity-40" : ""}`}>
                  Choose file
                  <input className="sr-only" type="file" accept="image/*,.heic,.heif" multiple disabled={full || busy} onChange={(event) => {
                    const files = event.target.files;
                    event.target.value = "";
                    void flushThenUpload(storedName, files);
                  }} />
                </label>
                <label className={`inline-flex h-11 items-center gap-2 rounded-lg border border-line px-3 text-sm ${full || busy ? "pointer-events-none opacity-40" : ""}`}>
                  <Camera className="h-4 w-4" aria-hidden /> Take a photo
                  <input className="sr-only" type="file" accept="image/*" capture="environment" disabled={full || busy} onChange={(event) => {
                    const files = event.target.files;
                    event.target.value = "";
                    void flushThenUpload(storedName, files);
                  }} />
                </label>
                <button type="button" className="text-sm underline disabled:opacity-40" disabled={full} onClick={() => {
                  const imageLinks = [...(local.imageLinks ?? []).filter((group) => group.colorName.toLowerCase() !== name.toLowerCase()), { colorName: name, links: [...links, ""] }];
                  commit({ imageLinks }, "colours");
                }}>Add image link</button>
                <button type="button" className="text-sm underline" onClick={() => {
                  const imageLinks = (local.imageLinks ?? []).filter((group) => group.colorName.toLowerCase() !== name.toLowerCase());
                  commit({ imageLinks }, "colours");
                  for (const image of photos) void onRemovePhoto(image.id);
                }}>Remove images</button>
              </div>
            </div>
          );
        })}
      </div>
      {slug ? (
        <SocialCaptionsSection
          slug={slug}
          listingKind={listingKind}
          value={local.socialCaptions ?? {}}
          onChange={(socialCaptions) => stage({ socialCaptions }, "socialCaptions")}
          onBlur={() => commit()}
          onCommit={(socialCaptions) => void commit({ socialCaptions }, "socialCaptions")}
          connectedChannels={connectedChannels}
          shopUrlPreview={shopUrlPreview}
          disabled={busy}
          context={{
            name: local.name,
            subtitle: local.subtitle,
            description: local.description,
            details: local.details ?? {},
            priceMajor: local.priceKes && local.priceKes > 0 ? local.priceKes : null,
            currency,
            imageKey: images.find((image) => image.isBaseline)?.thumbKey ?? images[0]?.thumbKey ?? null,
          }}
        />
      ) : null}
      {["priceKes", "sizes", "colours", "stock"].some((key) => local.fields[key] === "verify") ? (
        <button type="button" className="h-11 rounded-full border border-line px-4 text-sm" onClick={() => {
          const fields = { ...local.fields };
          for (const key of ["priceKes", "sizes", "colours", "stock"]) if (fields[key] === "verify") fields[key] = "approved";
          commit({ fields } as Partial<CommerceDraft>, "priceKes");
        }}>Approve suggested price, colour, size, and stock</button>
      ) : null}
    </>
  );
}

function Mark({ field, source, empty, rules }: { field: string; source?: FieldSource; empty: boolean; rules?: { colour: boolean; size: boolean } }) {
  const pill = fieldPill(field, source, empty, rules);
  if (!pill) return null;
  return <span className={`rounded-full px-2 py-0.5 text-[11px] ${pill.className}`}>{pill.text}</span>;
}

function Field({ field, label, value, source, invalid = false, onChange, onBlur, onApprove, multiline }: { field: string; label: string; value: string; source?: FieldSource; invalid?: boolean; onChange: (value: string) => void; onBlur: () => void; onApprove?: () => void; multiline?: boolean }) {
  const pill = fieldPill(field, source, !value.trim());
  return (
    <label className="block text-sm">
      <span className="flex items-center justify-between gap-2">
        {label}
        {pill ? <span className={`rounded-full px-2 py-0.5 text-[11px] ${pill.className}`}>{pill.text}</span> : null}
      </span>
      {multiline ? <textarea aria-invalid={invalid} className="mt-1 w-full rounded-lg border border-line bg-transparent px-3 py-2" rows={4} value={value} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} /> : <input aria-invalid={invalid} className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-3" value={value} onChange={(event) => onChange(event.target.value)} onBlur={onBlur} />}
      {source === "verify" && onApprove ? <button type="button" className="mt-2 h-11 rounded-full border border-line px-4 text-sm" onClick={onApprove}>Approve</button> : null}
    </label>
  );
}
