"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { ArrowDown, ArrowUp, Plus, Trash2 } from "lucide-react";
import { addCategoryAction, addDepartmentAction, chooseCatalogueAction, saveProductAction } from "@/app/admin/actions";
import { uploadImageFile } from "@/components/image-field";
import { MediaImage } from "@/components/media-image";
import {
  defaultServiceAttributes,
  defaultServiceIntakeFields,
  mergeServiceAiWithoutOverwrite,
  SERVICE_FIELD_TYPES,
  serviceDepartmentPresets,
  slugifyKey,
  type ServiceAttributeDef,
  type ServiceFieldType,
  type ServiceIntakeFieldDef,
  type ServiceMeta,
} from "@/lib/services";
import { departmentLabel, type MainCategory, type Product, type StorefrontPayload } from "@/lib/types";

const SERVICE_NOTICE = "Customers request a booking for this service. It is not checked out from the bag.";

const FIELD_TYPE_LABELS: Record<ServiceFieldType, string> = {
  text: "Text",
  multiline: "Multiline",
  number: "Number",
  boolean: "Yes / No",
  select: "Select",
  "multi-select": "Multi-select",
};

const CORE_ATTR_KEYS = new Set(["duration", "techniques", "preparation", "aftercare", "inclusions"]);

export function ServiceForm({ data, initial, onDone }: { data: StorefrontPayload; initial?: Product; onDone: (product?: Product) => void }) {
  const router = useRouter();
  const industry = data.settings.industry || "general-merchandise";
  const presets = serviceDepartmentPresets(industry);
  const currencyCode = data.settings.currency === "GBP" ? "GBP" : "KES";

  const [storeDepartments, setStoreDepartments] = useState<MainCategory[]>(data.departments);
  const [storeCategories, setStoreCategories] = useState(data.categories);

  const serviceDepartments = storeDepartments.filter(
    (entry) => !entry.shared && (entry.sourceKind === "service" || entry.sourceKind === "service-category"),
  );
  const assigned = initial?.departments[0];
  const departmentOptions: MainCategory[] =
    assigned && !serviceDepartments.some((entry) => entry.slug === assigned.department)
      ? [{ id: assigned.department, slug: assigned.department, name: departmentLabel(assigned.department, storeDepartments), sort: 0 }, ...serviceDepartments]
      : serviceDepartments;

  const initialDept = assigned?.department ?? departmentOptions[0]?.slug ?? "";
  const initialCat =
    assigned?.category ?? storeCategories.find((entry) => entry.department === initialDept)?.name ?? "";

  const [department, setDepartment] = useState(initialDept);
  const [category, setCategory] = useState(initialCat);
  const [showAddDept, setShowAddDept] = useState(departmentOptions.length === 0);
  const [newDeptName, setNewDeptName] = useState("");
  const [addingDept, setAddingDept] = useState(false);
  const [showAddCat, setShowAddCat] = useState(false);
  const [newCatName, setNewCatName] = useState("");
  const [addingCat, setAddingCat] = useState(false);

  // Step 2: Optional estimate & single image
  const [price, setPrice] = useState(initial && initial.priceCents > 0 ? String(initial.priceCents / 100) : "");
  const initialImageKey = initial?.images[0]?.image ?? "";
  const [imageKey, setImageKey] = useState(initialImageKey);
  const [uploadingImage, setUploadingImage] = useState(false);
  const [imageError, setImageError] = useState<string | null>(null);
  const unsavedUploadedKeysRef = useRef<Set<string>>(new Set());
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  // Step 3: Notes for this service
  const initialMeta = initial?.serviceMeta ?? {};
  const [notes, setNotes] = useState(initialMeta.notes ?? "");

  // Step 4: AI generation
  const [generating, setGenerating] = useState(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const [aiSuccess, setAiSuccess] = useState<string | null>(null);

  // Step 5: Editable generated fields
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [duration, setDuration] = useState(initialMeta.duration ?? "");
  const [techniques, setTechniques] = useState(initialMeta.techniques ?? "");
  const [preparation, setPreparation] = useState(initialMeta.preparation ?? "");
  const [aftercare, setAftercare] = useState(initialMeta.aftercare ?? "");
  const [inclusions, setInclusions] = useState(initialMeta.inclusions ?? "");
  const [seoTitle, setSeoTitle] = useState(initial?.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(initial?.seoDescription ?? "");
  const [tagsText, setTagsText] = useState((initial?.tags ?? []).join(", "));

  // Merchant-only fields (never AI-populated)
  const [availability, setAvailability] = useState(initialMeta.availability ?? "");
  const [warranty, setWarranty] = useState(initialMeta.warranty ?? "");
  const [sizesMeasurements, setSizesMeasurements] = useState(initialMeta.sizesMeasurements ?? "");
  const [includedMaterials, setIncludedMaterials] = useState(initialMeta.includedMaterials ?? "");
  const [exclusions, setExclusions] = useState(initialMeta.exclusions ?? "");
  const [policies, setPolicies] = useState(initialMeta.policies ?? "");

  // Attributes (industry defaults + merchant custom ones)
  const [attributes, setAttributes] = useState<ServiceAttributeDef[]>(
    initialMeta.attributes && initialMeta.attributes.length > 0
      ? [...initialMeta.attributes].sort((a, b) => a.order - b.order)
      : defaultServiceAttributes(industry),
  );
  const [attributeValues, setAttributeValues] = useState<Record<string, string | number | boolean | string[]>>(
    initialMeta.attributeValues ?? {},
  );
  const [newAttrLabel, setNewAttrLabel] = useState("");
  const [newAttrType, setNewAttrType] = useState<ServiceFieldType>("text");
  const [newAttrOptions, setNewAttrOptions] = useState("");
  const [newAttrRequired, setNewAttrRequired] = useState(false);

  // Storefront Step 1 Intake fields
  const [intakeFields, setIntakeFields] = useState<ServiceIntakeFieldDef[]>(
    initialMeta.intakeFields && initialMeta.intakeFields.length > 0
      ? [...initialMeta.intakeFields].sort((a, b) => a.order - b.order)
      : defaultServiceIntakeFields(industry),
  );
  const [newIntakeLabel, setNewIntakeLabel] = useState("");
  const [newIntakeType, setNewIntakeType] = useState<ServiceFieldType>("text");
  const [newIntakeOptions, setNewIntakeOptions] = useState("");
  const [newIntakeRequired, setNewIntakeRequired] = useState(false);
  const [newIntakePlaceholder, setNewIntakePlaceholder] = useState("");

  const [message, setMessage] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const categories = storeCategories.filter((entry) => entry.department === department);
  const selectedDeptObj = departmentOptions.find((entry) => entry.slug === department);
  const selectedDeptName = selectedDeptObj?.name ?? "";

  async function cleanupUnsavedKey(key: string) {
    if (!key || !unsavedUploadedKeysRef.current.has(key)) return;
    unsavedUploadedKeysRef.current.delete(key);
    await fetch(`/api/studio/${encodeURIComponent(data.settings.slug)}/services/image`, {
      method: "DELETE",
      headers: { "content-type": "application/json" },
      body: JSON.stringify({ key }),
    }).catch(() => undefined);
  }

  async function handleImagePick(file: File) {
    setUploadingImage(true);
    setImageError(null);
    const previousKey = imageKey;
    try {
      const nextKey = await uploadImageFile(file);
      unsavedUploadedKeysRef.current.add(nextKey);
      setImageKey(nextKey);
      if (previousKey && previousKey !== nextKey && unsavedUploadedKeysRef.current.has(previousKey)) {
        await cleanupUnsavedKey(previousKey);
      }
    } catch (error) {
      setImageError(error instanceof Error ? error.message : "Image upload failed");
    } finally {
      setUploadingImage(false);
    }
  }

  async function handleRemoveImage() {
    if (!imageKey) return;
    setImageError(null);
    const oldKey = imageKey;
    setImageKey("");
    if (unsavedUploadedKeysRef.current.has(oldKey)) {
      await cleanupUnsavedKey(oldKey);
    }
  }

  async function handleAddCustomDepartment() {
    const trimmed = newDeptName.trim();
    if (!trimmed) return;
    setAddingDept(true);
    setMessage(null);
    const result = await addDepartmentAction({ storeId: data.storeId, name: trimmed, listing: "service" });
    setAddingDept(false);
    if ("error" in result && result.error) {
      setMessage(result.error);
      return;
    }
    if ("department" in result && result.department) {
      const created: MainCategory = {
        id: result.department.id,
        slug: result.department.slug,
        name: result.department.name,
        sort: result.department.sort,
        sourceKind: "service",
      };
      setStoreDepartments((current) => [...current, created]);
      setDepartment(created.slug);
      setCategory("");
      setNewDeptName("");
      setShowAddDept(false);
      router.refresh();
    }
  }

  async function handleEnablePresetDepartment(presetId: string) {
    setAddingDept(true);
    setMessage(null);
    const result = await chooseCatalogueAction(data.storeId, { departmentId: presetId, selected: true });
    setAddingDept(false);
    if ("error" in result && result.error) {
      setMessage(result.error);
      return;
    }
    router.refresh();
    setShowAddDept(false);
    setMessage("Department added. Refreshing list…");
    window.location.reload();
  }

  async function handleAddCustomCategory() {
    const trimmed = newCatName.trim();
    if (!trimmed || !department) return;
    setAddingCat(true);
    setMessage(null);
    const result = await addCategoryAction({ storeId: data.storeId, department, name: trimmed });
    setAddingCat(false);
    if ("error" in result && result.error) {
      setMessage(result.error);
      return;
    }
    if ("category" in result && result.category) {
      setStoreCategories((current) => [...current, result.category]);
      setCategory(result.category.name);
      setNewCatName("");
      setShowAddCat(false);
      router.refresh();
    }
  }

  async function handleGenerateDetails() {
    if (!department || !category) {
      setAiError("Choose a department and category first.");
      return;
    }
    setGenerating(true);
    setAiError(null);
    setAiSuccess(null);
    const currentTags = tagsText
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean);
    try {
      const response = await fetch(`/api/studio/${encodeURIComponent(data.settings.slug)}/services/generate`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          department: selectedDeptName || department,
          category,
          notes,
          imageKey: imageKey || null,
          existing: {
            name,
            description,
            techniques,
            preparation,
            aftercare,
            seoTitle,
            seoDescription,
            tags: currentTags,
            duration,
            inclusions,
          },
        }),
      });
      const json = (await response.json().catch(() => null)) as {
        generated?: Parameters<typeof mergeServiceAiWithoutOverwrite>[1];
        error?: string;
        provider?: string;
      } | null;
      if (!response.ok || !json?.generated) {
        setAiError(json?.error || `Failed to generate service details (HTTP ${response.status}).`);
        return;
      }
      const merged = mergeServiceAiWithoutOverwrite(
        {
          name,
          description,
          techniques,
          preparation,
          aftercare,
          seoTitle,
          seoDescription,
          tags: currentTags,
          duration,
          inclusions,
        },
        json.generated,
      );
      setName(merged.name);
      setDescription(merged.description);
      setTechniques(merged.techniques);
      setPreparation(merged.preparation);
      setAftercare(merged.aftercare);
      setSeoTitle(merged.seoTitle);
      setSeoDescription(merged.seoDescription);
      setTagsText(merged.tags.join(", "));
      setDuration(merged.duration);
      setInclusions(merged.inclusions);
      setAiSuccess(
       `Draft details added using AI Assistant. Existing fields were kept unchanged.`
      );
    } catch (error) {
      setAiError(error instanceof Error ? error.message : "Could not reach the AI generation service.");
    } finally {
      setGenerating(false);
    }
  }

  function addCustomAttribute() {
    const label = newAttrLabel.trim();
    if (!label) return;
    const keyBase = slugifyKey(label);
    const existingKeys = new Set(attributes.map((attr) => attr.key));
    let key = keyBase;
    let count = 2;
    while (existingKeys.has(key)) {
      key = `${keyBase}_${count++}`;
    }
    const options =
      newAttrType === "select" || newAttrType === "multi-select"
        ? newAttrOptions.split(",").map((item) => item.trim()).filter(Boolean)
        : undefined;
    const nextAttr: ServiceAttributeDef = {
      id: `attr-${crypto.randomUUID().slice(0, 8)}`,
      key,
      label,
      type: newAttrType,
      required: newAttrRequired,
      visible: true,
      order: attributes.length,
      ...(options && options.length > 0 ? { options } : {}),
      merchantOnly: true,
    };
    setAttributes((current) => [...current, nextAttr]);
    setNewAttrLabel("");
    setNewAttrOptions("");
    setNewAttrRequired(false);
  }

  function moveAttribute(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= attributes.length) return;
    const next = [...attributes];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setAttributes(next.map((item, idx) => ({ ...item, order: idx })));
  }

  function addIntakeField() {
    const label = newIntakeLabel.trim();
    if (!label) return;
    const keyBase = slugifyKey(label);
    const existingKeys = new Set(intakeFields.map((field) => field.key));
    let key = keyBase;
    let count = 2;
    while (existingKeys.has(key)) {
      key = `${keyBase}_${count++}`;
    }
    const options =
      newIntakeType === "select" || newIntakeType === "multi-select"
        ? newIntakeOptions.split(",").map((item) => item.trim()).filter(Boolean)
        : undefined;
    const nextField: ServiceIntakeFieldDef = {
      id: `intake-${crypto.randomUUID().slice(0, 8)}`,
      key,
      label,
      type: newIntakeType,
      required: newIntakeRequired,
      order: intakeFields.length,
      ...(options && options.length > 0 ? { options } : {}),
      ...(newIntakePlaceholder.trim() ? { placeholder: newIntakePlaceholder.trim() } : {}),
    };
    setIntakeFields((current) => [...current, nextField]);
    setNewIntakeLabel("");
    setNewIntakeOptions("");
    setNewIntakePlaceholder("");
    setNewIntakeRequired(false);
  }

  function moveIntakeField(index: number, delta: number) {
    const target = index + delta;
    if (target < 0 || target >= intakeFields.length) return;
    const next = [...intakeFields];
    const [moved] = next.splice(index, 1);
    next.splice(target, 0, moved);
    setIntakeFields(next.map((item, idx) => ({ ...item, order: idx })));
  }

  async function handleCancel() {
    const unsaved = [...unsavedUploadedKeysRef.current];
    await Promise.all(unsaved.map((key) => cleanupUnsavedKey(key)));
    onDone();
  }

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault();
    if (!department || !category) {
      setMessage("Department and category are both required.");
      return;
    }
    const estimate = price.trim() ? Number(price) : 0;
    if (price.trim() && (!Number.isFinite(estimate) || estimate < 0)) {
      setMessage("Estimate: enter a valid non-negative number.");
      return;
    }
    if (!name.trim()) {
      setMessage("Name is required.");
      return;
    }
    if (!description.trim()) {
      setMessage("Description is required.");
      return;
    }
    const tags = tagsText
      .split(",")
      .map((tag) => tag.trim())
      .filter(Boolean)
      .slice(0, 12);

    const normalizedAttributes = attributes.map((attr, idx) => ({ ...attr, order: idx }));
    const normalizedIntake = intakeFields.map((field, idx) => ({ ...field, order: idx }));
    const mergedAttributeValues: Record<string, string | number | boolean | string[]> = {
      ...attributeValues,
      duration: duration.trim(),
      techniques: techniques.trim(),
      preparation: preparation.trim(),
      aftercare: aftercare.trim(),
      inclusions: inclusions.trim(),
    };
    const serviceMeta: ServiceMeta = {
      notes: notes.trim(),
      duration: duration.trim(),
      techniques: techniques.trim(),
      preparation: preparation.trim(),
      aftercare: aftercare.trim(),
      inclusions: inclusions.trim(),
      availability: availability.trim(),
      warranty: warranty.trim(),
      sizesMeasurements: sizesMeasurements.trim(),
      includedMaterials: includedMaterials.trim(),
      exclusions: exclusions.trim(),
      policies: policies.trim(),
      attributes: normalizedAttributes,
      attributeValues: mergedAttributeValues,
      intakeFields: normalizedIntake,
    };

    const images = imageKey.trim()
      ? [{ image: imageKey.trim(), alt: name.trim(), colorName: "" }]
      : [];

    setSaving(true);
    setMessage(null);
    const result = await saveProductAction(data.storeId, {
      id: initial?.id,
      name: name.trim(),
      subtitle: "Service",
      description: description.trim(),
      deliveryReturns: initial?.deliveryReturns ?? SERVICE_NOTICE,
      priceKes: Number.isFinite(estimate) ? estimate : 0,
      compareAtKes: null,
      membersOnly: false,
      badge: "",
      gender: "unisex",
      kids: false,
      active: initial?.active ?? true,
      tags,
      seoTitle: seoTitle.trim(),
      seoDescription: seoDescription.trim(),
      listingKind: "service",
      departments: [{ department, category }],
      colors: [],
      sizes: [],
      stock: [],
      images,
      details: initial?.details ?? {},
      serviceMeta,
    });
    setSaving(false);
    if ("error" in result) {
      setMessage(result.error ?? "The service could not be saved");
      return;
    }

    // Mark the saved key as committed; clean up any other unsaved keys uploaded during this session
    if (imageKey) unsavedUploadedKeysRef.current.delete(imageKey);
    await Promise.all([...unsavedUploadedKeysRef.current].map((key) => cleanupUnsavedKey(key)));

    const savedId = "id" in result && typeof result.id === "string" ? result.id : (initial?.id ?? crypto.randomUUID());
    router.refresh();
    const base: Product = initial ?? {
      id: savedId,
      name: name.trim(),
      subtitle: "Service",
      description: description.trim(),
      deliveryReturns: SERVICE_NOTICE,
      priceCents: Math.round((Number.isFinite(estimate) ? estimate : 0) * 100),
      compareAtPriceCents: null,
      badge: null,
      gender: "unisex",
      kids: false,
      active: true,
      membersOnly: false,
      departments: [{ department, category }],
      colors: [],
      sizes: [],
      stock: [],
      images: images.map((img, idx) => ({ id: `${savedId}-img-${idx}`, image: img.image, alt: img.alt, colorId: null, sort: idx })),
      tags,
      seoTitle: seoTitle.trim() || undefined,
      seoDescription: seoDescription.trim() || undefined,
      sourceShop: {
        id: data.storeId,
        slug: data.settings.slug,
        name: data.settings.companyName,
        location: data.settings.location,
        locationUrl: data.settings.locationUrl,
        pickupAddress: data.settings.pickupAddress,
      },
      details: {},
      listingKind: "service",
      serviceMeta,
    };
    onDone({
      ...base,
      id: savedId,
      name: name.trim(),
      subtitle: "Service",
      description: description.trim(),
      priceCents: Math.round((Number.isFinite(estimate) ? estimate : 0) * 100),
      departments: [{ department, category }],
      images: images.map((img, idx) => ({ id: `${savedId}-img-${idx}`, image: img.image, alt: img.alt, colorId: null, sort: idx })),
      tags,
      seoTitle: seoTitle.trim() || undefined,
      seoDescription: seoDescription.trim() || undefined,
      listingKind: "service",
      serviceMeta,
    });
  }

  return (
    <form className="space-y-5 rounded-2xl bg-white p-4 sm:p-6" onSubmit={handleSubmit}>
      <div>
        <h2 className="text-lg font-medium">{initial ? "Edit service" : "Add a service"}</h2>
        <p className="mt-1 text-sm text-muted">
          Customers submit a booking request into Orders. Services never touch stock or checkout.
        </p>
      </div>

      {/* 1. Department and category (required) */}
      <section className="space-y-3 border-t border-line pt-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium" htmlFor="service-dept">
                Department *
              </label>
              <button
                type="button"
                className="text-xs underline underline-offset-2"
                onClick={() => setShowAddDept((open) => !open)}
              >
                {showAddDept ? "Close" : "+ Custom / preset"}
              </button>
            </div>
            <select
              id="service-dept"
              className="w-full rounded-lg border border-line px-3 py-2 text-sm"
              value={department}
              required
              onChange={(event) => {
                const nextDept = event.target.value;
                setDepartment(nextDept);
                const nextCat = storeCategories.find((row) => row.department === nextDept);
                setCategory(nextCat?.name ?? "");
              }}
            >
              {departmentOptions.length === 0 ? <option value="">Add a service department</option> : null}
              {departmentOptions.map((entry) => (
                <option key={entry.id} value={entry.slug}>
                  {entry.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1">
            <div className="flex items-center justify-between">
              <label className="text-sm font-medium" htmlFor="service-category">
                Category *
              </label>
              {department ? (
                <button
                  type="button"
                  className="text-xs underline underline-offset-2"
                  onClick={() => setShowAddCat((open) => !open)}
                >
                  {showAddCat ? "Close" : "+ Custom category"}
                </button>
              ) : null}
            </div>
            <select
              id="service-category"
              className="w-full rounded-lg border border-line px-3 py-2 text-sm"
              value={category}
              required
              disabled={!department}
              onChange={(event) => setCategory(event.target.value)}
            >
              {categories.length === 0 && !category ? <option value="">Add a category</option> : null}
              {categories.map((entry) => (
                <option key={entry.id} value={entry.name}>
                  {entry.name}
                </option>
              ))}
              {category && !categories.some((entry) => entry.name === category) ? (
                <option value={category}>{category}</option>
              ) : null}
            </select>
          </div>
        </div>

        {showAddDept ? (
          <div className="space-y-2 rounded-xl border border-line bg-canvas p-3 text-sm">
            <p className="font-medium">Add a store-only service department</p>
            <div className="flex flex-wrap gap-2">
              <input
                className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2"
                placeholder="e.g. Bespoke Fitting"
                value={newDeptName}
                onChange={(event) => setNewDeptName(event.target.value)}
              />
              <button
                type="button"
                disabled={addingDept || !newDeptName.trim()}
                className="rounded-full bg-ink px-4 py-2 text-xs text-canvas disabled:opacity-50"
                onClick={() => void handleAddCustomDepartment()}
              >
                Add department
              </button>
            </div>
            {presets.length > 0 ? (
              <div className="pt-1">
                <p className="text-xs text-muted">Or enable a built-in department for this industry:</p>
                <div className="mt-1.5 flex flex-wrap gap-1.5">
                  {presets.map((preset) => (
                    <button
                      key={preset.id}
                      type="button"
                      disabled={addingDept}
                      className="rounded-full border border-line bg-white px-3 py-1 text-xs hover:border-ink disabled:opacity-50"
                      onClick={() => void handleEnablePresetDepartment(preset.id)}
                    >
                      + {preset.name}
                    </button>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : null}

        {showAddCat && department ? (
          <div className="flex flex-wrap gap-2 rounded-xl border border-line bg-canvas p-3 text-sm">
            <input
              className="min-w-0 flex-1 rounded-lg border border-line bg-white px-3 py-2"
              placeholder="Custom category name"
              value={newCatName}
              onChange={(event) => setNewCatName(event.target.value)}
            />
            <button
              type="button"
              disabled={addingCat || !newCatName.trim()}
              className="rounded-full bg-ink px-4 py-2 text-xs text-canvas disabled:opacity-50"
              onClick={() => void handleAddCustomCategory()}
            >
              Add category
            </button>
          </div>
        ) : null}
      </section>

      {/* 2. Estimate (GBP, optional) and one image (optional) */}
      <section className="grid gap-4 border-t border-line pt-4 sm:grid-cols-2">
        <label className="block text-sm font-medium">
          Estimate ({currencyCode}, optional)
          <input
            type="number"
            step="0.01"
            min="0"
            className="mt-1 w-full rounded-lg border border-line px-3 py-2 font-normal"
            value={price}
            onChange={(event) => setPrice(event.target.value)}
            placeholder="Leave blank or 0 to hide price"
          />
          <span className="mt-1 block text-xs font-normal text-muted">
            Hidden on storefront when blank or 0. Service stays bookable.
          </span>
        </label>

        <div className="space-y-2 text-sm">
          <span className="block font-medium">Image (optional, 1 max)</span>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/*,.heic,.heif"
            className="sr-only"
            onChange={(event) => {
              const file = event.target.files?.[0];
              event.target.value = "";
              if (file) void handleImagePick(file);
            }}
          />
          {imageKey ? (
            <div className="flex items-start gap-3">
              <MediaImage src={imageKey} alt={name || "Service preview"} className="h-24 w-24 rounded-lg border border-line object-cover" />
              <div className="flex flex-col gap-2">
                <button
                  type="button"
                  disabled={uploadingImage}
                  className="rounded-full border border-line px-3 py-1.5 text-xs"
                  onClick={() => fileInputRef.current?.click()}
                >
                  Replace image
                </button>
                <button
                  type="button"
                  disabled={uploadingImage}
                  className="rounded-full border border-line px-3 py-1.5 text-xs text-sale"
                  onClick={() => void handleRemoveImage()}
                >
                  Remove image
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              disabled={uploadingImage}
              className="rounded-full border border-line px-4 py-2 text-xs font-medium"
              onClick={() => fileInputRef.current?.click()}
            >
              {uploadingImage ? "Uploading…" : "Upload image"}
            </button>
          )}
          {imageError ? <p className="text-xs text-sale">{imageError}</p> : null}
        </div>
      </section>

      {/* 3. Notes for this service */}
      <section className="border-t border-line pt-4">
        <label className="block text-sm font-medium">
          Notes for this service (optional)
          <textarea
            className="mt-1 w-full rounded-lg border border-line px-3 py-2 font-normal"
            rows={3}
            value={notes}
            onChange={(event) => setNotes(event.target.value)}
            placeholder="Share key facts, methods, tools, or details you want reflected in this listing"
          />
        </label>
      </section>

      {/* 4. Optional Generate service details button */}
      <section className="flex flex-wrap items-center gap-3 border-t border-line pt-4">
        <button
          type="button"
          disabled={generating || !department || !category}
          className="rounded-full border border-ink px-4 py-2 text-sm font-medium disabled:opacity-50"
          onClick={() => void handleGenerateDetails()}
        >
          {generating ? "Generating…" : "Generate service details"}
        </button>
        <span className="text-xs text-muted">
          Drafts empty copy fields only. Never overwrites your input or sets price, availability, warranty, materials, or policies.
        </span>
        {aiError ? <p className="w-full text-sm text-sale">{aiError}</p> : null}
        {aiSuccess ? <p className="w-full text-sm text-emerald-700">{aiSuccess}</p> : null}
      </section>

      {/* 5. Editable generated fields */}
      <section className="space-y-3 border-t border-line pt-4">
        <h3 className="text-sm font-semibold">Service details</h3>
        <label className="block text-sm">
          Name *
          <input
            className="mt-1 w-full rounded-lg border border-line px-3 py-2"
            value={name}
            onChange={(event) => setName(event.target.value)}
            required
          />
        </label>
        <label className="block text-sm">
          Description *
          <textarea
            className="mt-1 w-full rounded-lg border border-line px-3 py-2"
            rows={4}
            value={description}
            onChange={(event) => setDescription(event.target.value)}
            required
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Duration (suggested)
            <input
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={duration}
              onChange={(event) => setDuration(event.target.value)}
              placeholder="e.g. 60 mins"
            />
          </label>
          <label className="block text-sm">
            Tags (comma-separated)
            <input
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={tagsText}
              onChange={(event) => setTagsText(event.target.value)}
              placeholder="e.g. gel, manicure, nail care"
            />
          </label>
        </div>
        <label className="block text-sm">
          Techniques
          <textarea
            className="mt-1 w-full rounded-lg border border-line px-3 py-2"
            rows={2}
            value={techniques}
            onChange={(event) => setTechniques(event.target.value)}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Preparation
            <textarea
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              rows={2}
              value={preparation}
              onChange={(event) => setPreparation(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            Aftercare
            <textarea
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              rows={2}
              value={aftercare}
              onChange={(event) => setAftercare(event.target.value)}
            />
          </label>
        </div>
        <label className="block text-sm">
          What&apos;s included (suggested)
          <textarea
            className="mt-1 w-full rounded-lg border border-line px-3 py-2"
            rows={2}
            value={inclusions}
            onChange={(event) => setInclusions(event.target.value)}
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            SEO title
            <input
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={seoTitle}
              onChange={(event) => setSeoTitle(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            SEO description
            <input
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={seoDescription}
              onChange={(event) => setSeoDescription(event.target.value)}
            />
          </label>
        </div>
      </section>

      {/* Merchant-only fields (never written by AI) */}
      <section className="space-y-3 border-t border-line pt-4">
        <div>
          <h3 className="text-sm font-semibold">Merchant-only terms</h3>
          <p className="text-xs text-muted">These fields are strictly set by you and are never filled by AI.</p>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Availability
            <input
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={availability}
              onChange={(event) => setAvailability(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            Warranty
            <input
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={warranty}
              onChange={(event) => setWarranty(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            Sizes / measurements
            <input
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={sizesMeasurements}
              onChange={(event) => setSizesMeasurements(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            Included parts / materials
            <input
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={includedMaterials}
              onChange={(event) => setIncludedMaterials(event.target.value)}
            />
          </label>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <label className="block text-sm">
            Exclusions
            <textarea
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              rows={2}
              value={exclusions}
              onChange={(event) => setExclusions(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            Policies
            <textarea
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              rows={2}
              value={policies}
              onChange={(event) => setPolicies(event.target.value)}
            />
          </label>
        </div>
      </section>

      {/* Attributes editor (built-in + custom) */}
      <section className="space-y-3 border-t border-line pt-4">
        <div>
          <h3 className="text-sm font-semibold">Service attributes</h3>
          <p className="text-xs text-muted">Empty or hidden attributes are automatically hidden on the storefront.</p>
        </div>
        <div className="space-y-2">
          {attributes.map((attr, index) => {
            const isCore = CORE_ATTR_KEYS.has(attr.key);
            const value = attributeValues[attr.key];
            return (
              <div key={attr.id} className="rounded-xl border border-line p-3 text-sm">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-medium">{attr.label}</span>
                    <span className="rounded-full bg-canvas px-2 py-0.5 text-xs text-muted">{FIELD_TYPE_LABELS[attr.type]}</span>
                    {attr.required ? <span className="text-xs text-sale">Required</span> : null}
                  </div>
                  <div className="flex items-center gap-2 text-xs">
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={attr.visible}
                        onChange={(event) =>
                          setAttributes((current) =>
                            current.map((item) => (item.id === attr.id ? { ...item, visible: event.target.checked } : item)),
                          )
                        }
                      />
                      Visible
                    </label>
                    <label className="flex items-center gap-1">
                      <input
                        type="checkbox"
                        checked={attr.required}
                        onChange={(event) =>
                          setAttributes((current) =>
                            current.map((item) => (item.id === attr.id ? { ...item, required: event.target.checked } : item)),
                          )
                        }
                      />
                      Req
                    </label>
                    <button type="button" aria-label={`Move ${attr.label} up`} disabled={index === 0} onClick={() => moveAttribute(index, -1)} className="rounded p-1 hover:bg-canvas disabled:opacity-30">
                      <ArrowUp className="h-3.5 w-3.5" />
                    </button>
                    <button type="button" aria-label={`Move ${attr.label} down`} disabled={index === attributes.length - 1} onClick={() => moveAttribute(index, 1)} className="rounded p-1 hover:bg-canvas disabled:opacity-30">
                      <ArrowDown className="h-3.5 w-3.5" />
                    </button>
                    {!attr.builtIn ? (
                      <button
                        type="button"
                        aria-label={`Remove ${attr.label}`}
                        className="rounded p-1 text-sale hover:bg-canvas"
                        onClick={() => setAttributes((current) => current.filter((item) => item.id !== attr.id))}
                      >
                        <Trash2 className="h-3.5 w-3.5" />
                      </button>
                    ) : null}
                  </div>
                </div>
                {isCore ? (
                  <p className="mt-1 text-xs text-muted">Value edited in the Service details section above.</p>
                ) : attr.type === "boolean" ? (
                  <select
                    className="mt-2 w-full rounded-lg border border-line px-3 py-1.5 sm:w-48"
                    value={value === true ? "true" : value === false ? "false" : ""}
                    onChange={(event) => {
                      const next = event.target.value === "true" ? true : event.target.value === "false" ? false : "";
                      setAttributeValues((current) => ({ ...current, [attr.key]: next }));
                    }}
                  >
                    <option value="">Not set</option>
                    <option value="true">Yes</option>
                    <option value="false">No</option>
                  </select>
                ) : attr.type === "select" ? (
                  <select
                    className="mt-2 w-full rounded-lg border border-line px-3 py-1.5 sm:w-64"
                    value={typeof value === "string" ? value : ""}
                    onChange={(event) => setAttributeValues((current) => ({ ...current, [attr.key]: event.target.value }))}
                  >
                    <option value="">Not set</option>
                    {(attr.options ?? []).map((opt) => (
                      <option key={opt} value={opt}>
                        {opt}
                      </option>
                    ))}
                  </select>
                ) : attr.type === "multi-select" ? (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {(attr.options ?? []).map((opt) => {
                      const selected = Array.isArray(value) ? value : [];
                      const checked = selected.includes(opt);
                      return (
                        <label key={opt} className="flex items-center gap-1 rounded-full border border-line px-2.5 py-1 text-xs">
                          <input
                            type="checkbox"
                            checked={checked}
                            onChange={(event) => {
                              const next = event.target.checked
                                ? [...selected, opt]
                                : selected.filter((item) => item !== opt);
                              setAttributeValues((current) => ({ ...current, [attr.key]: next }));
                            }}
                          />
                          {opt}
                        </label>
                      );
                    })}
                  </div>
                ) : attr.type === "multiline" ? (
                  <textarea
                    rows={2}
                    className="mt-2 w-full rounded-lg border border-line px-3 py-1.5"
                    value={typeof value === "string" ? value : ""}
                    onChange={(event) => setAttributeValues((current) => ({ ...current, [attr.key]: event.target.value }))}
                  />
                ) : attr.type === "number" ? (
                  <input
                    type="number"
                    className="mt-2 w-full rounded-lg border border-line px-3 py-1.5 sm:w-48"
                    value={value == null ? "" : String(value)}
                    onChange={(event) => setAttributeValues((current) => ({ ...current, [attr.key]: event.target.value }))}
                  />
                ) : (
                  <input
                    className="mt-2 w-full rounded-lg border border-line px-3 py-1.5"
                    value={typeof value === "string" ? value : ""}
                    onChange={(event) => setAttributeValues((current) => ({ ...current, [attr.key]: event.target.value }))}
                  />
                )}
              </div>
            );
          })}
        </div>

        <div className="space-y-2 rounded-xl border border-dashed border-line p-3 text-sm">
          <p className="font-medium">Add custom attribute</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              placeholder="Attribute label"
              className="rounded-lg border border-line px-3 py-2"
              value={newAttrLabel}
              onChange={(event) => setNewAttrLabel(event.target.value)}
            />
            <select
              className="rounded-lg border border-line px-3 py-2"
              value={newAttrType}
              onChange={(event) => setNewAttrType(event.target.value as ServiceFieldType)}
            >
              {SERVICE_FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {FIELD_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 px-2">
              <input
                type="checkbox"
                checked={newAttrRequired}
                onChange={(event) => setNewAttrRequired(event.target.checked)}
              />
              Required
            </label>
          </div>
          {newAttrType === "select" || newAttrType === "multi-select" ? (
            <input
              placeholder="Options (comma-separated)"
              className="w-full rounded-lg border border-line px-3 py-2"
              value={newAttrOptions}
              onChange={(event) => setNewAttrOptions(event.target.value)}
            />
          ) : null}
          <button
            type="button"
            disabled={!newAttrLabel.trim()}
            onClick={addCustomAttribute}
            className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Add attribute
          </button>
        </div>
      </section>

      {/* Storefront Step 1 Intake Fields */}
      <section className="space-y-3 border-t border-line pt-4">
        <div>
          <h3 className="text-sm font-semibold">Booking intake fields (Step 1)</h3>
          <p className="text-xs text-muted">
            Configure the questions customers answer before choosing date/time (Step 2) and contact details (Step 3).
          </p>
        </div>
        <div className="space-y-2">
          {intakeFields.map((field, index) => (
            <div key={field.id} className="space-y-2 rounded-xl border border-line p-3 text-sm">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <input
                  className="min-w-0 flex-1 rounded-lg border border-line px-2.5 py-1.5 font-medium"
                  value={field.label}
                  onChange={(event) =>
                    setIntakeFields((current) =>
                      current.map((item) => (item.id === field.id ? { ...item, label: event.target.value } : item)),
                    )
                  }
                />
                <select
                  className="rounded-lg border border-line px-2 py-1.5 text-xs"
                  value={field.type}
                  onChange={(event) =>
                    setIntakeFields((current) =>
                      current.map((item) =>
                        item.id === field.id ? { ...item, type: event.target.value as ServiceFieldType } : item,
                      ),
                    )
                  }
                >
                  {SERVICE_FIELD_TYPES.map((type) => (
                    <option key={type} value={type}>
                      {FIELD_TYPE_LABELS[type]}
                    </option>
                  ))}
                </select>
                <label className="flex items-center gap-1 text-xs">
                  <input
                    type="checkbox"
                    checked={field.required}
                    onChange={(event) =>
                      setIntakeFields((current) =>
                        current.map((item) => (item.id === field.id ? { ...item, required: event.target.checked } : item)),
                      )
                    }
                  />
                  Req
                </label>
                <button type="button" aria-label={`Move ${field.label} up`} disabled={index === 0} onClick={() => moveIntakeField(index, -1)} className="rounded p-1 hover:bg-canvas disabled:opacity-30">
                  <ArrowUp className="h-3.5 w-3.5" />
                </button>
                <button type="button" aria-label={`Move ${field.label} down`} disabled={index === intakeFields.length - 1} onClick={() => moveIntakeField(index, 1)} className="rounded p-1 hover:bg-canvas disabled:opacity-30">
                  <ArrowDown className="h-3.5 w-3.5" />
                </button>
                <button
                  type="button"
                  aria-label={`Remove ${field.label}`}
                  className="rounded p-1 text-sale hover:bg-canvas"
                  onClick={() => setIntakeFields((current) => current.filter((item) => item.id !== field.id))}
                >
                  <Trash2 className="h-3.5 w-3.5" />
                </button>
              </div>
              {field.type === "select" || field.type === "multi-select" ? (
                <input
                  placeholder="Options (comma-separated)"
                  className="w-full rounded-lg border border-line px-2.5 py-1.5 text-xs"
                  value={(field.options ?? []).join(", ")}
                  onChange={(event) =>
                    setIntakeFields((current) =>
                      current.map((item) =>
                        item.id === field.id
                          ? { ...item, options: event.target.value.split(",").map((opt) => opt.trim()).filter(Boolean) }
                          : item,
                      ),
                    )
                  }
                />
              ) : null}
            </div>
          ))}
        </div>

        <div className="space-y-2 rounded-xl border border-dashed border-line p-3 text-sm">
          <p className="font-medium">Add intake field</p>
          <div className="grid gap-2 sm:grid-cols-3">
            <input
              placeholder="Question label"
              className="rounded-lg border border-line px-3 py-2"
              value={newIntakeLabel}
              onChange={(event) => setNewIntakeLabel(event.target.value)}
            />
            <select
              className="rounded-lg border border-line px-3 py-2"
              value={newIntakeType}
              onChange={(event) => setNewIntakeType(event.target.value as ServiceFieldType)}
            >
              {SERVICE_FIELD_TYPES.map((type) => (
                <option key={type} value={type}>
                  {FIELD_TYPE_LABELS[type]}
                </option>
              ))}
            </select>
            <label className="flex items-center gap-2 px-2">
              <input
                type="checkbox"
                checked={newIntakeRequired}
                onChange={(event) => setNewIntakeRequired(event.target.checked)}
              />
              Required
            </label>
          </div>
          <input
            placeholder="Placeholder (optional)"
            className="w-full rounded-lg border border-line px-3 py-2"
            value={newIntakePlaceholder}
            onChange={(event) => setNewIntakePlaceholder(event.target.value)}
          />
          {newIntakeType === "select" || newIntakeType === "multi-select" ? (
            <input
              placeholder="Options (comma-separated)"
              className="w-full rounded-lg border border-line px-3 py-2"
              value={newIntakeOptions}
              onChange={(event) => setNewIntakeOptions(event.target.value)}
            />
          ) : null}
          <button
            type="button"
            disabled={!newIntakeLabel.trim()}
            onClick={addIntakeField}
            className="inline-flex items-center gap-1 rounded-full border border-line px-3 py-1.5 text-xs font-medium disabled:opacity-40"
          >
            <Plus className="h-3.5 w-3.5" /> Add intake field
          </button>
        </div>
      </section>

      {message ? <p className="text-sm text-sale">{message}</p> : null}

      <div className="flex gap-2 border-t border-line pt-4">
        <button
          className="rounded-full bg-ink px-5 py-2 text-sm text-canvas disabled:opacity-50"
          type="submit"
          disabled={saving || uploadingImage}
        >
          {saving ? "Saving…" : initial ? "Save" : "Save"}
        </button>
        <button className="rounded-full border border-line px-5 py-2 text-sm" type="button" onClick={() => void handleCancel()}>
          Cancel
        </button>
      </div>
    </form>
  );
}
