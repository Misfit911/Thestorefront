"use client";

import { useEffect, useRef, useState } from "react";
import { runLocalModel } from "@/components/admin/ai-studio-local";

type Colour = { id?: string; name: string; hex: string };
type Size = { label: string };
type Stock = { colourName: string; sizeLabel: string; quantity: number; hidden: boolean };
type StudioImage = {
  id: string;
  colourName: string;
  sort: number;
  thumbKey: string;
  isBaseline: boolean;
};
type UploadSession = {
  id: string;
  storeId: string;
  status: string;
  sellingPriceCents: number;
  additionalPrompt: string;
  colours: Colour[];
  sizes: Size[];
  stock: Stock[];
  images: StudioImage[];
};
type DraftCopy = {
  name: string;
  subtitle: string;
  description: string;
  category: string;
  gender: "men" | "women" | "unisex";
  kids: boolean;
  departments: string[];
  tags: string[];
};

function draftFrom(value: Partial<DraftCopy> | null | undefined): DraftCopy | null {
  if (!value?.name || !value.subtitle || !value.description || !value.gender) return null;
  return {
    name: value.name,
    subtitle: value.subtitle,
    description: value.description,
    category: value.category ?? "",
    gender: value.gender,
    kids: Boolean(value.kids),
    departments: value.departments ?? [],
    tags: value.tags ?? [],
  };
}
type GenerationJob = {
  id: string;
  status: string;
  model: string;
  fallbackUsed: boolean;
  errorCategory: string;
  errorMessage: string;
  localPrompt?: string | null;
  output?: DraftCopy | null;
};

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const json = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(json.error || "Request failed");
  return json;
}

function quantityFor(stock: Stock[], colourName: string, sizeLabel: string) {
  return stock.find((row) => row.colourName.toLowerCase() === colourName.toLowerCase() && row.sizeLabel.toLowerCase() === sizeLabel.toLowerCase())?.quantity ?? 0;
}

type StoreDepartment = { slug: string; name: string; categories: string[] };

export function AiStudioCreate({
  mode,
  storeId,
  stores,
  initialId,
  canSave,
  onError,
}: {
  mode: "platform" | "store";
  storeId: string | null;
  stores: { id: string; name: string }[];
  initialId: string | null;
  canSave: boolean;
  onError: (message: string | null) => void;
}) {
  const [chosenStore, setChosenStore] = useState(storeId ?? stores[0]?.id ?? "");
  const [price, setPrice] = useState("");
  const [prompt, setPrompt] = useState("");
  const [colours, setColours] = useState<Colour[]>([{ name: "", hex: "#111111" }]);
  const [sizes, setSizes] = useState<Size[]>([{ label: "" }]);
  const [stock, setStock] = useState<Stock[]>([]);
  const [session, setSession] = useState<UploadSession | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [job, setJob] = useState<GenerationJob | null>(null);
  const [draft, setDraft] = useState<DraftCopy | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [catalogue, setCatalogue] = useState<StoreDepartment[]>([]);
  const [assignments, setAssignments] = useState<{ department: string; category: string }[]>([]);
  const [savedProductId, setSavedProductId] = useState<string | null>(null);
  const localStarted = useRef<string | null>(null);

  useEffect(() => {
    if (!initialId) return;
    void send<{ session: UploadSession }>(`/api/admin/ai-studio/uploads/${initialId}`)
      .then((result) => {
        setSession(result.session);
        setChosenStore(result.session.storeId);
        setPrice(String(result.session.sellingPriceCents / 100));
        setPrompt(result.session.additionalPrompt);
        setColours(result.session.colours);
        setSizes(result.session.sizes);
        setStock(result.session.stock);
      })
      .catch((reason: unknown) => onError(reason instanceof Error ? reason.message : "Draft could not be opened"));
  }, [initialId, onError]);

  useEffect(() => {
    if (!session) return;
    void send<{ generations: GenerationJob[] }>(`/api/admin/ai-studio/generations?sessionId=${encodeURIComponent(session.id)}`)
      .then(async (result) => {
        const latest = result.generations[0];
        if (!latest) return;
        const detail = await send<{ generation: GenerationJob & { output: DraftCopy | null } }>(`/api/admin/ai-studio/generations/${latest.id}`);
        setJob(detail.generation);
        const copy = draftFrom(detail.generation.output);
        if (copy) setDraft(copy);
      })
      .catch(() => undefined);
  }, [session?.id]);

  useEffect(() => {
    if (!job || (job.status !== "pending" && job.status !== "processing")) return;
    const timer = window.setInterval(() => {
      void send<{ generation: GenerationJob & { output: DraftCopy | null } }>(`/api/admin/ai-studio/generations/${job.id}`)
        .then((result) => {
          setJob(result.generation);
          const copy = draftFrom(result.generation.output);
          if (copy) {
            setDraft(copy);
            setMessage(null);
          }
        })
        .catch((reason: unknown) => onError(reason instanceof Error ? reason.message : "Generation could not be read"));
    }, 2000);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.status, onError]);

  useEffect(() => {
    if (!job?.localPrompt || (job.status !== "pending" && job.status !== "processing")) return;
    if (localStarted.current === job.id) return;
    localStarted.current = job.id;
    const prompt = job.localPrompt;
    void runLocalModel(job.id, prompt, job.model, {
      onProgress: (text) => setMessage(text),
      onDone: (kind) => setMessage(kind === "error" ? "The on-device model could not finish. Trying the backup provider." : "Checking the on-device result."),
    }).catch((reason: unknown) => {
      const text = reason instanceof Error ? reason.message : "The on-device model could not finish";
      setGenerationError(text);
      onError(text);
    });
  }, [job?.id, job?.localPrompt, job?.model, job?.status, onError]);

  useEffect(() => {
    if (!session || job?.status !== "completed") return;
    void send<{ departments: StoreDepartment[] }>(`/api/admin/ai-studio/stores/${session.storeId}/departments`)
      .then((result) => setCatalogue(result.departments))
      .catch((reason: unknown) => onError(reason instanceof Error ? reason.message : "Departments could not be loaded"));
  }, [job?.status, onError, session]);

  useEffect(() => {
    if (assignments.length > 0 || catalogue.length === 0 || !draft) return;
    const match = catalogue.find((department) => draft.departments.some((name) => name.toLowerCase() === department.name.toLowerCase())) ?? catalogue[0];
    const known = match?.categories.find((name) => name.toLowerCase() === draft.category.trim().toLowerCase());
    const category = known ?? (draft.category.trim() || match?.categories[0] || "");
    if (match && category) setAssignments([{ department: match.slug, category }]);
  }, [assignments.length, catalogue, draft]);

  function payload() {
    const namedColours = colours.filter((colour) => colour.name.trim());
    const namedSizes = sizes.filter((size) => size.label.trim());
    const rows = namedColours.flatMap((colour) =>
      namedSizes.map((size) => ({
        colourName: colour.name.trim(),
        sizeLabel: size.label.trim(),
        quantity: quantityFor(stock, colour.name, size.label),
        hidden: false,
      })),
    );
    return {
      storeId: mode === "platform" ? chosenStore : undefined,
      sellingPriceKes: Number(price),
      additionalPrompt: prompt,
      colours: namedColours.map((colour) => ({ id: colour.id, name: colour.name.trim(), hex: colour.hex })),
      sizes: namedSizes.map((size) => ({ label: size.label.trim() })),
      stock: rows,
    };
  }

  async function saveDetails() {
    setPending(true);
    onError(null);
    try {
      const body = JSON.stringify(payload());
      const result = session
        ? await send<{ session: UploadSession }>(`/api/admin/ai-studio/uploads/${session.id}`, {
            method: "PATCH",
            headers: { "content-type": "application/json" },
            body,
          })
        : await send<{ session: UploadSession }>("/api/admin/ai-studio/uploads/initiate", {
            method: "POST",
            headers: { "content-type": "application/json" },
            body,
          });
      setSession(result.session);
      setColours(result.session.colours);
      setSizes(result.session.sizes);
      setStock(result.session.stock);
      setMessage("Details saved. Add photographs, then choose one baseline.");
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Details could not be saved");
    } finally {
      setPending(false);
    }
  }

  async function upload(colourName: string, files: FileList | null) {
    if (!session || !files?.length) return;
    setPending(true);
    onError(null);
    const queue = [...files];
    const workers = Array.from({ length: Math.min(5, queue.length) }, async () => {
      while (queue.length) {
        const file = queue.shift();
        if (!file) return;
        const body = new FormData();
        body.set("file", file);
        body.set("colourName", colourName);
        const result = await send<{ session: UploadSession }>(`/api/admin/ai-studio/uploads/${session.id}/images`, { method: "POST", body });
        setSession(result.session);
      }
    });
    try {
      await Promise.all(workers);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "Photograph could not be uploaded");
      const fresh = await send<{ session: UploadSession }>(`/api/admin/ai-studio/uploads/${session.id}`).catch(() => null);
      if (fresh) setSession(fresh.session);
    } finally {
      setPending(false);
    }
  }

  async function go() {
    if (!session) return;
    setPending(true);
    onError(null);
    setGenerationError(null);
    try {
      const result = await send<{ job: GenerationJob }>("/api/admin/ai-studio/generations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: session.id, idempotencyKey: crypto.randomUUID() }),
      });
      setJob(result.job);
      if (result.job.status === "failed") {
        const message = result.job.errorMessage || "Generation failed.";
        setGenerationError(message);
        onError(message);
      }
    } catch (reason) {
      const message = reason instanceof Error ? reason.message : "Generation could not be started";
      setGenerationError(message);
      onError(message);
    } finally {
      setPending(false);
    }
  }

  async function saveCatalogue() {
    if (!job || !draft) return;
    setPending(true);
    onError(null);
    try {
      const result = await send<{ productId: string; alreadySaved: boolean }>(`/api/admin/ai-studio/generations/${job.id}/save`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          copy: {
            ...draft,
            departments: draft.departments.filter(Boolean),
            tags: draft.tags.filter(Boolean),
          },
          departments: assignments,
        }),
      });
      setSavedProductId(result.productId);
      setMessage(result.alreadySaved ? "This draft is already in the catalogue. It stays inactive until you publish it from Products." : "Added to the catalogue. It stays inactive until you publish it from Products.");
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "The product could not be added to the catalogue");
    } finally {
      setPending(false);
    }
  }

  async function saveCopy() {
    if (!job || !draft) return;
    setPending(true);
    onError(null);
    try {
      const result = await send<{ generation: GenerationJob & { output: DraftCopy | null } }>(`/api/admin/ai-studio/generations/${job.id}`, {
        method: "PATCH",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          ...draft,
          departments: draft.departments.filter(Boolean),
          tags: draft.tags.filter(Boolean),
        }),
      });
      setJob(result.generation);
      const copy = draftFrom(result.generation.output);
      if (copy) setDraft(copy);
      setMessage("Draft copy saved. Adding it to the catalogue is the next step.");
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "The draft copy could not be saved");
    } finally {
      setPending(false);
    }
  }

  async function act(url: string, body: unknown) {
    if (!session) return;
    setPending(true);
    onError(null);
    try {
      const result = await send<{ session: UploadSession }>(url, {
        method: body === null ? "DELETE" : "POST",
        headers: body === null ? undefined : { "content-type": "application/json" },
        body: body === null ? undefined : JSON.stringify(body),
      });
      setSession(result.session);
    } catch (reason) {
      onError(reason instanceof Error ? reason.message : "That change could not be saved");
    } finally {
      setPending(false);
    }
  }

  const namedColours = colours.filter((colour) => colour.name.trim());
  const namedSizes = sizes.filter((size) => size.label.trim());

  return (
    <div className="mt-4 space-y-4 text-sm">
      <p>Enter the selling price, sizes, stock, and photographs. The model is not called from this screen.</p>
      {mode === "platform" ? (
        <label className="block max-w-sm">
          Store
          <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={chosenStore} onChange={(event) => setChosenStore(event.target.value)} disabled={Boolean(session)}>
            {stores.map((store) => (
              <option key={store.id} value={store.id}>{store.name}</option>
            ))}
          </select>
        </label>
      ) : null}
      <label className="block max-w-xs">
        Selling price (KES)
        <input className="mt-1 w-full rounded-lg border border-line px-3 py-2" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
      </label>
      <div className="space-y-2">
        <p>Colours</p>
        {colours.map((colour, index) => (
          <div key={colour.id ?? index} className="flex flex-wrap gap-2">
            <input className="rounded-lg border border-line px-3 py-2" placeholder="Name" value={colour.name} onChange={(event) => setColours(colours.map((item, itemIndex) => itemIndex === index ? { ...item, name: event.target.value } : item))} />
            <input className="h-10 w-14 rounded-lg border border-line" type="color" value={colour.hex} onChange={(event) => setColours(colours.map((item, itemIndex) => itemIndex === index ? { ...item, hex: event.target.value } : item))} />
            <button type="button" className="underline" onClick={() => setColours(colours.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>
          </div>
        ))}
        <button type="button" className="underline" disabled={colours.length >= 5} onClick={() => setColours([...colours, { name: "", hex: "#111111" }])}>Add colour</button>
      </div>
      <div className="space-y-2">
        <p>Sizes</p>
        {sizes.map((size, index) => (
          <div key={index} className="flex gap-2">
            <input className="rounded-lg border border-line px-3 py-2" placeholder="Label" value={size.label} onChange={(event) => setSizes(sizes.map((item, itemIndex) => itemIndex === index ? { label: event.target.value } : item))} />
            <button type="button" className="underline" onClick={() => setSizes(sizes.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>
          </div>
        ))}
        <button type="button" className="underline" onClick={() => setSizes([...sizes, { label: "" }])}>Add size</button>
      </div>
      {namedColours.length && namedSizes.length ? (
        <div className="overflow-x-auto">
          <table className="min-w-full text-left">
            <thead>
              <tr>
                <th className="py-1 pr-3">Colour</th>
                {namedSizes.map((size) => <th key={size.label} className="py-1 pr-3">{size.label}</th>)}
              </tr>
            </thead>
            <tbody>
              {namedColours.map((colour) => (
                <tr key={colour.name}>
                  <td className="py-1 pr-3">{colour.name}</td>
                  {namedSizes.map((size) => (
                    <td key={size.label} className="py-1 pr-3">
                      <input
                        className="w-20 rounded-lg border border-line px-2 py-1"
                        inputMode="numeric"
                        value={quantityFor(stock, colour.name, size.label)}
                        onChange={(event) => {
                          const quantity = Number(event.target.value || 0);
                          const next = stock.filter((row) => !(row.colourName.toLowerCase() === colour.name.toLowerCase() && row.sizeLabel.toLowerCase() === size.label.toLowerCase()));
                          setStock([...next, { colourName: colour.name, sizeLabel: size.label, quantity: Number.isFinite(quantity) ? quantity : 0, hidden: false }]);
                        }}
                      />
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      ) : null}
      <label className="block">
        Additional notes
        <textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2" rows={3} maxLength={2000} value={prompt} onChange={(event) => setPrompt(event.target.value)} />
      </label>
      <button type="button" disabled={pending} className="rounded-full bg-ink px-4 py-2 text-white" onClick={() => void saveDetails()}>
        {session ? "Update details" : "Save details"}
      </button>
      {message ? <p>{message}</p> : null}
      {session ? (
        <div className="space-y-4">
          {session.colours.map((colour) => {
            const images = session.images.filter((image) => image.colourName === colour.name).sort((a, b) => a.sort - b.sort);
            return (
              <div key={colour.id ?? colour.name} className="rounded-lg border border-line p-3">
                <p>{colour.name}</p>
                <input className="mt-2 block" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={pending} onChange={(event) => void upload(colour.name, event.target.files)} />
                <div className="mt-3 flex flex-wrap gap-3">
                  {images.map((image, index) => (
                    <div key={image.id} className="w-28">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img className="h-28 w-28 rounded-lg object-cover" alt="" src={`/api/admin/ai-studio/uploads/file?key=${encodeURIComponent(image.thumbKey)}`} />
                      <label className="mt-1 flex items-center gap-1">
                        <input type="radio" name="baseline" checked={image.isBaseline} onChange={() => void act(`/api/admin/ai-studio/uploads/${session.id}/baseline`, { imageId: image.id })} />
                        Baseline
                      </label>
                      <div className="mt-1 flex gap-2">
                        <button type="button" className="underline" disabled={index === 0} onClick={() => void act(`/api/admin/ai-studio/uploads/${session.id}/reorder`, { colourName: colour.name, imageIds: images.map((item) => item.id).map((id, itemIndex, ids) => itemIndex === index - 1 ? ids[index] : itemIndex === index ? ids[index - 1] : id) })}>Up</button>
                        <button type="button" className="underline" onClick={() => void act(`/api/admin/ai-studio/uploads/${session.id}/images/${image.id}`, null)}>Remove</button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            );
          })}
          <button
            type="button"
            disabled={pending}
            className="rounded-full bg-ink px-4 py-2 text-white"
            onClick={() => void act("/api/admin/ai-studio/uploads/complete", { sessionId: session.id })}
          >
            Mark photographs ready
          </button>
          <button
            type="button"
            disabled={pending || job?.status === "pending" || job?.status === "processing" || !session.images.some((image) => image.isBaseline)}
            className="rounded-full bg-ink px-4 py-2 text-white disabled:bg-[#f6f6f6] disabled:text-muted"
            onClick={() => void go()}
          >
            {job?.status === "pending" || job?.status === "processing" ? "Generating…" : "GO"}
          </button>
          {generationError ? <p className="text-sale">{generationError}</p> : null}
          <p className="text-muted">GO sends only the baseline photograph. The selling price and stock stay as you entered them. The first attempt runs on this computer. If that result cannot be used, the backup provider runs.</p>
          {job?.status === "failed" ? <p className="text-sale">{job.errorMessage || "Generation failed."}</p> : null}
          {draft && job?.status === "completed" ? (
            <CopyForm
              draft={draft}
              priceCents={session.sellingPriceCents}
              pending={pending}
              canSave={canSave}
              catalogue={catalogue}
              assignments={assignments}
              savedProductId={savedProductId}
              onChange={setDraft}
              onAssignments={setAssignments}
              onSave={() => void saveCopy()}
              onCatalogue={() => void saveCatalogue()}
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function CopyForm({
  draft,
  priceCents,
  pending,
  canSave,
  catalogue,
  assignments,
  savedProductId,
  onChange,
  onAssignments,
  onSave,
  onCatalogue,
}: {
  draft: DraftCopy;
  priceCents: number;
  pending: boolean;
  canSave: boolean;
  catalogue: StoreDepartment[];
  assignments: { department: string; category: string }[];
  savedProductId: string | null;
  onChange: (next: DraftCopy) => void;
  onAssignments: (next: { department: string; category: string }[]) => void;
  onSave: () => void;
  onCatalogue: () => void;
}) {
  function lines(value: string[], key: "departments" | "tags") {
    return (
      <label className="block">
        {key}
        <textarea
          className="mt-1 w-full rounded-lg border border-line px-3 py-2"
          rows={3}
          value={value.join("\n")}
          onChange={(event) => onChange({ ...draft, [key]: event.target.value.split("\n").map((line) => line.trim()) })}
        />
      </label>
    );
  }
  return (
    <div className="space-y-3 rounded-lg border border-line p-3">
      <p>Selling price KES {priceCents / 100}. The model did not set this.</p>
      <label className="block">Name<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={draft.name} onChange={(event) => onChange({ ...draft, name: event.target.value })} /></label>
      <label className="block">Subtitle<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={draft.subtitle} onChange={(event) => onChange({ ...draft, subtitle: event.target.value })} /></label>
      <label className="block">Description<textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2" rows={5} value={draft.description} onChange={(event) => onChange({ ...draft, description: event.target.value })} /></label>
      <label className="block">Category<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={draft.category} onChange={(event) => {
        const category = event.target.value;
        onChange({ ...draft, category });
        if (assignments.length === 1) onAssignments([{ ...assignments[0], category }]);
      }} /></label>
      <label className="block">
        Gender
        <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={draft.gender} onChange={(event) => onChange({ ...draft, gender: event.target.value as DraftCopy["gender"] })}>
          <option value="men">Men</option>
          <option value="women">Women</option>
          <option value="unisex">Unisex</option>
        </select>
      </label>
      <label className="flex items-center gap-2"><input type="checkbox" checked={draft.kids} onChange={(event) => onChange({ ...draft, kids: event.target.checked })} />Kids</label>
      {lines(draft.departments, "departments")}
      {lines(draft.tags, "tags")}
      <div className="space-y-2">
        <p>Catalogue department</p>
        {catalogue.length === 0 ? <p className="text-muted">Add a main category in Catalogue before saving this product.</p> : null}
        {assignments.map((entry, index) => {
          const choices = catalogue.find((department) => department.slug === entry.department)?.categories ?? [];
          return (
            <div key={`${entry.department}-${index}`} className="flex flex-wrap gap-2">
              <select
                className="rounded-lg border border-line px-3 py-2"
                value={entry.department}
                onChange={(event) => onAssignments(assignments.map((item, itemIndex) => itemIndex === index ? { ...item, department: event.target.value } : item))}
              >
                {catalogue.map((department) => <option key={department.slug} value={department.slug}>{department.name}</option>)}
              </select>
              <input
                className="rounded-lg border border-line px-3 py-2"
                value={entry.category}
                placeholder="Category"
                list={`categories-${entry.department}`}
                onChange={(event) => {
                  const category = event.target.value;
                  onAssignments(assignments.map((item, itemIndex) => itemIndex === index ? { ...item, category } : item));
                  if (assignments.length === 1) onChange({ ...draft, category });
                }}
              />
              <datalist id={`categories-${entry.department}`}>
                {choices.map((category) => <option key={category} value={category} />)}
              </datalist>
            </div>
          );
        })}
        {catalogue.length > 0 && assignments.length === 0 ? (
          <button
            type="button"
            className="underline"
            onClick={() => onAssignments([{ department: catalogue[0].slug, category: draft.category.trim() || catalogue[0].categories[0] || "" }])}
          >
            Choose a department
          </button>
        ) : null}
      </div>
      <button type="button" disabled={pending} className="rounded-full bg-ink px-4 py-2 text-white" onClick={onSave}>Save draft copy</button>
      <button type="button" disabled={pending || !canSave || Boolean(savedProductId) || assignments.length === 0 || assignments.some((entry) => !entry.category.trim())} className="rounded-full bg-ink px-4 py-2 text-white disabled:bg-[#f6f6f6] disabled:text-muted" onClick={onCatalogue}>
        {savedProductId ? "In the catalogue" : "Add to catalogue"}
      </button>
      {canSave ? <p className="text-muted">The product stays inactive until you publish it from Products. A new category name is added to the department you pick. Tags become filters on the shop.</p> : <p className="text-muted">An owner or administrator adds this to the catalogue.</p>}
    </div>
  );
}

export function AiStudioDrafts({
  storeId,
  stores,
  mode,
  onOpen,
  onError,
}: {
  storeId: string | null;
  stores: { id: string; name: string }[];
  mode: "platform" | "store";
  onOpen: (id: string) => void;
  onError: (message: string | null) => void;
}) {
  const [chosenStore, setChosenStore] = useState(storeId ?? stores[0]?.id ?? "");
  const [rows, setRows] = useState<{ id: string; status: string; sellingPriceCents: number; imageCount: number; hasBaseline: boolean }[]>([]);

  useEffect(() => {
    const id = mode === "platform" ? chosenStore : storeId;
    if (!id) return;
    void send<{ sessions: typeof rows }>(`/api/admin/ai-studio/uploads?storeId=${encodeURIComponent(id)}`)
      .then((result) => setRows(result.sessions))
      .catch((reason: unknown) => onError(reason instanceof Error ? reason.message : "Drafts could not be loaded"));
  }, [chosenStore, mode, onError, storeId]);

  return (
    <div className="mt-4 space-y-3 text-sm">
      {mode === "platform" ? (
        <select className="rounded-lg border border-line px-3 py-2" value={chosenStore} onChange={(event) => setChosenStore(event.target.value)}>
          {stores.map((store) => <option key={store.id} value={store.id}>{store.name}</option>)}
        </select>
      ) : null}
      {rows.length === 0 ? <p className="text-muted">No open drafts for this store.</p> : null}
      {rows.map((row) => (
        <div key={row.id} className="flex flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3">
          <span>KES {row.sellingPriceCents / 100} · {row.imageCount} photographs · {row.hasBaseline ? "baseline set" : "baseline missing"} · {row.status}</span>
          <button type="button" className="underline" onClick={() => onOpen(row.id)}>Continue</button>
        </div>
      ))}
    </div>
  );
}
