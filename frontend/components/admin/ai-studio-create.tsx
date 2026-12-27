"use client";

import { useEffect, useState } from "react";
import { nameWithoutColour, colourHexFromValue } from "@/lib/ai-studio/generation";
import { colourStockMatrix } from "@/lib/ai-studio/uploads";

const POPULAR_COLOURS = ["beige", "black", "blue", "brown", "burgundy", "charcoal", "cream", "gold", "green", "grey", "khaki", "navy", "olive", "orange", "pink", "purple", "red", "silver", "white", "yellow"];
const COLOUR_KEY = "studio-colour-names";
const PHOTO_TYPES = new Set(["image/jpeg", "image/png", "image/webp"]);

function displayColour(name: string) {
  const trimmed = name.trim().toLowerCase();
  return trimmed ? trimmed.charAt(0).toUpperCase() + trimmed.slice(1) : "";
}

function storedColour(name: string) {
  return name.trim().toLowerCase();
}

function savedColours() {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(window.localStorage.getItem(COLOUR_KEY) || "[]") as unknown;
    return Array.isArray(parsed) ? parsed.filter((item): item is string => typeof item === "string") : [];
  } catch {
    return [];
  }
}

function rememberColour(name: string) {
  const stored = storedColour(name);
  if (!stored) return;
  const next = [...new Set([...savedColours(), stored])];
  window.localStorage.setItem(COLOUR_KEY, JSON.stringify(next));
}

type ColourSize = { label: string; quantity: string };
type Colour = { id?: string; name: string; hex: string; sizes: ColourSize[] };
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
  colours: { id?: string; name: string; hex: string }[];
  sizes: { label: string }[];
  stock: Stock[];
  images: StudioImage[];
};

function coloursFromSession(session: Pick<UploadSession, "colours" | "sizes" | "stock">): Colour[] {
  return session.colours.map((colour) => ({
    id: colour.id,
    name: colour.name,
    hex: colour.hex,
    sizes: session.sizes.flatMap((size) => {
      const row = session.stock.find(
        (item) =>
          storedColour(item.colourName) === storedColour(colour.name) &&
          item.sizeLabel.toLowerCase() === size.label.toLowerCase() &&
          !item.hidden,
      );
      return row ? [{ label: size.label, quantity: String(row.quantity) }] : [];
    }),
  }));
}

function mergeSessionColours(local: Colour[], session: Pick<UploadSession, "colours" | "sizes" | "stock">): Colour[] {
  const restored = coloursFromSession(session);
  const merged = restored.map((colour) => {
    const previous = local.find((item) => (colour.id && item.id === colour.id) || storedColour(item.name) === storedColour(colour.name));
    if (!previous) return colour;
    const extras = previous.sizes.filter((size) => {
      const label = size.label.trim().toLowerCase();
      if (!label) return true;
      return !colour.sizes.some((saved) => saved.label.toLowerCase() === label);
    });
    return extras.length ? { ...colour, sizes: [...colour.sizes, ...extras] } : colour;
  });
  const pending = local.filter((colour) => !colour.name.trim() && !colour.id);
  return [...merged, ...pending];
}
type DraftCopy = {
  name: string;
  subtitle: string;
  description: string;
  category: string;
  gender: "men" | "women" | "unisex";
  kids: boolean;
  departments: string[];
  tags: string[];
  weightKg?: number | null;
  shippingCategory?: string | null;
};

function presentCopy(copy: DraftCopy, colours: string[]): DraftCopy {
  return {
    ...copy,
    name: nameWithoutColour(copy.name, colours),
  };
}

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
  output?: DraftCopy | null;
};

async function send<T>(url: string, init?: RequestInit): Promise<T> {
  const response = await fetch(url, init);
  const json = (await response.json().catch(() => ({}))) as T & { error?: string };
  if (!response.ok) throw new Error(json.error || "Request failed");
  return json;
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
  stores: { id: string; name: string; currency?: string }[];
  initialId: string | null;
  canSave: boolean;
  onError: (message: string | null) => void;
}) {
  const [chosenStore, setChosenStore] = useState(storeId ?? stores[0]?.id ?? "");
  const [price, setPrice] = useState("");
  const [prompt, setPrompt] = useState("");
  const [colours, setColours] = useState<Colour[]>([]);
  const [copyDirty, setCopyDirty] = useState(false);
  const [session, setSession] = useState<UploadSession | null>(null);
  const [pending, setPending] = useState(false);
  const [message, setMessage] = useState<string | null>(null);
  const [job, setJob] = useState<GenerationJob | null>(null);
  const [draft, setDraft] = useState<DraftCopy | null>(null);
  const [generationError, setGenerationError] = useState<string | null>(null);
  const [catalogue, setCatalogue] = useState<StoreDepartment[]>([]);
  const [assignments, setAssignments] = useState<{ department: string; category: string }[]>([]);
  const [savedProductId, setSavedProductId] = useState<string | null>(null);
  const [photoErrors, setPhotoErrors] = useState<Record<string, string>>({});
  const [colourChoices, setColourChoices] = useState<string[]>(POPULAR_COLOURS);
  const [actionNote, setActionNote] = useState<string | null>(null);

  useEffect(() => {
    setColourChoices([...new Set([...POPULAR_COLOURS, ...savedColours()])].sort());
  }, []);

  useEffect(() => {
    if (!initialId) return;
    void send<{ session: UploadSession }>(`/api/admin/ai-studio/uploads/${initialId}`)
      .then((result) => {
        setSession(result.session);
        setChosenStore(result.session.storeId);
        setPrice(String(result.session.sellingPriceCents / 100));
        setPrompt(result.session.additionalPrompt);
        setColours(coloursFromSession(result.session));
        setCopyDirty(false);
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
        if (copy) {
          setDraft(presentCopy(copy, session.colours.map((colour) => colour.name)));
          setCopyDirty(false);
        }
        paintHex(detail.generation.output);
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
            setDraft(presentCopy(copy, session?.colours.map((colour) => colour.name) ?? []));
            setCopyDirty(false);
            setMessage(null);
          }
          paintHex(result.generation.output);
        })
        .catch((reason: unknown) => onError(reason instanceof Error ? reason.message : "Generation could not be read"));
    }, 2000);
    return () => window.clearInterval(timer);
  }, [job?.id, job?.status, onError]);

  useEffect(() => {
    if (!session || job?.status !== "completed") return;
    void send<{ departments: StoreDepartment[] }>(`/api/admin/ai-studio/stores/${session.storeId}/departments`)
      .then((result) => setCatalogue(result.departments))
      .catch((reason: unknown) => onError(reason instanceof Error ? reason.message : "Departments could not be loaded"));
  }, [job?.status, onError, session]);

  useEffect(() => {
    if (assignments.length > 0 || catalogue.length === 0 || !draft) return;
    const named = draft.departments.filter(Boolean);
    const matches = named.flatMap((name) => {
      const key = name.toLowerCase();
      const match = catalogue.find((department) => department.name.toLowerCase() === key || department.slug.toLowerCase() === key);
      return match ? [match] : [];
    });
    const chosen = matches.length > 0 ? matches : catalogue.slice(0, 1);
    const next = chosen.flatMap((department) => {
      const known = department.categories.find((name) => name.toLowerCase() === draft.category.trim().toLowerCase());
      const category = known ?? (draft.category.trim() || department.categories[0] || "");
      return category ? [{ department: department.slug, category }] : [];
    });
    const unique = next.filter((entry, index) => next.findIndex((item) => item.department === entry.department && item.category.toLowerCase() === entry.category.toLowerCase()) === index);
    if (unique.length > 0) setAssignments(unique);
  }, [assignments.length, catalogue, draft]);

  function payload() {
    const namedColours = colours.filter((colour) => colour.name.trim());
    const matrix = colourStockMatrix(namedColours.map((colour) => ({ name: storedColour(colour.name), sizes: colour.sizes })));
    return {
      storeId: mode === "platform" ? chosenStore : undefined,
      sellingPriceKes: Number(price),
      additionalPrompt: prompt,
      colours: namedColours.map((colour) => ({ id: colour.id, name: storedColour(colour.name), hex: colour.hex })),
      sizes: matrix.sizes,
      stock: matrix.stock,
    };
  }

  function paintHex(output: unknown) {
    const pairs = colourHexFromValue(output);
    if (pairs.length === 0) return;
    setColours((current) =>
      current.map((colour) => {
        const match = pairs.find((item) => storedColour(item.name) === storedColour(colour.name));
        return match ? { ...colour, hex: match.hex } : colour;
      }),
    );
  }

  async function persistDetails() {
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
    setColours((current) => mergeSessionColours(current, result.session));
    return result.session;
  }

  async function upload(colourName: string, files: FileList | null) {
    const key = storedColour(colourName);
    if (!files?.length) return;
    const existing = (session?.images ?? []).filter((image) => storedColour(image.colourName) === key).length;
    const incoming = [...files];
    if (incoming.some((file) => !PHOTO_TYPES.has(file.type))) {
      setPhotoErrors((current) => ({ ...current, [key]: "Use a JPEG, PNG, or WebP photograph." }));
      return;
    }
    if (existing + incoming.length > 7) {
      setPhotoErrors((current) => ({ ...current, [key]: "This colour can have 7 photographs." }));
      return;
    }
    if (!Number(price)) {
      setPhotoErrors((current) => ({ ...current, [key]: "Enter the selling price before adding photographs." }));
      return;
    }
    setPending(true);
    setPhotoErrors((current) => ({ ...current, [key]: "" }));
    try {
      const current = await persistDetails();
      if (!current) return;
      for (const file of incoming) {
        const body = new FormData();
        body.set("file", file);
        body.set("colourName", key);
        const result = await send<{ session: UploadSession }>(`/api/admin/ai-studio/uploads/${current.id}/images`, { method: "POST", body });
        setSession(result.session);
      }
    } catch (reason) {
      setPhotoErrors((current) => ({ ...current, [key]: reason instanceof Error ? reason.message : "Photograph could not be uploaded" }));
    } finally {
      setPending(false);
    }
  }

  function resetProduct(note: string) {
    setActionNote(note);
    setJob(null);
    setDraft(null);
    setSession(null);
    setSavedProductId(null);
    setAssignments([]);
    setColours([]);
    setCopyDirty(false);
    setPrompt("");
    setPrice("");
    setGenerationError(null);
    setMessage(null);
  }

  async function go() {
    if (pending) return;
    setPending(true);
    onError(null);
    setGenerationError(null);
    setActionNote(null);
    setCopyDirty(false);
    try {
      const current = await persistDetails();
      const result = await send<{ job: GenerationJob }>("/api/admin/ai-studio/generations", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ sessionId: current.id, idempotencyKey: crypto.randomUUID() }),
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

  async function saveCatalogue(publish: boolean) {
    if (pending || !job || !draft) return;
    setPending(true);
    onError(null);
    setActionNote(null);
    try {
      await persistDetails();
      await send<{ productId: string; alreadySaved: boolean }>(`/api/admin/ai-studio/generations/${job.id}/save`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          copy: {
            ...draft,
            departments: draft.departments.filter(Boolean),
            tags: draft.tags.filter(Boolean),
          },
          departments: assignments,
          publish,
        }),
      });
      resetProduct(publish ? "Published on the shop." : "Saved as a draft. It stays off the shop.");
    } catch (reason) {
      setActionNote(reason instanceof Error ? reason.message : "The product could not be saved");
    } finally {
      setPending(false);
    }
  }

  async function act(url: string, body: unknown) {
    if (!session || pending) return;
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
  const photosReady = namedColours.every((colour) => (session?.images ?? []).some((image) => storedColour(image.colourName) === storedColour(colour.name)));
  const stockReady = namedColours.every((colour) => {
    const labeled = colour.sizes.filter((size) => size.label.trim());
    return labeled.length > 0 && labeled.every((size) => size.quantity.trim() !== "" && Number.isFinite(Number(size.quantity)));
  });
  const canGenerate = !pending && job?.status !== "pending" && job?.status !== "processing" && namedColours.length > 0 && photosReady && stockReady && Boolean(session?.images.some((image) => image.isBaseline)) && Number(price) > 0;

  return (
    <div className="mt-4 space-y-4 text-sm">
      <p>Add a colour, set its sizes and stock, then add its photographs. Select one baseline photo. Generate uses that photograph only.</p>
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
        Selling price ({stores.find((store) => store.id === (session?.storeId || chosenStore))?.currency === "GBP" ? "GBP" : "KES"})
        <input className="mt-1 w-full rounded-lg border border-line px-3 py-2" inputMode="decimal" value={price} onChange={(event) => setPrice(event.target.value)} />
      </label>
      <div className="space-y-3">
        {colours.map((colour, index) => {
          const key = storedColour(colour.name) || `colour-${index}`;
          const images = (session?.images ?? []).filter((image) => storedColour(image.colourName) === storedColour(colour.name)).sort((left, right) => left.sort - right.sort);
          const isLast = index === colours.length - 1;
          return (
            <div key={colour.id ?? index} className="space-y-2">
              <div className="space-y-3 rounded-lg border border-line p-3">
                <div className="flex flex-wrap items-center gap-2">
                  <ColourField
                    value={colour.name}
                    choices={colourChoices}
                    onChange={(name) => {
                      rememberColour(name);
                      setColourChoices([...new Set([...POPULAR_COLOURS, ...savedColours()])].sort());
                      setColours(colours.map((item, itemIndex) => itemIndex === index ? { ...item, name } : item));
                    }}
                  />
                  {colour.hex && colour.hex !== "#111111" ? (
                    <span className="inline-flex items-center gap-2 text-muted">
                      <span className="inline-block h-4 w-4 rounded-full border border-line" style={{ background: colour.hex }} />
                      {displayColour(colour.name)} {colour.hex}
                    </span>
                  ) : null}
                  <button type="button" className="underline" onClick={() => setColours(colours.filter((_, itemIndex) => itemIndex !== index))}>Remove</button>
                </div>
                <p className="text-muted">Maximum 7 photographs for this colour.</p>
                <div className="space-y-2">
                  <p>sizes</p>
                  <button
                    type="button"
                    className="underline"
                    onClick={() => setColours(colours.map((item, itemIndex) => itemIndex === index ? { ...item, sizes: [...item.sizes, { label: "", quantity: "" }] } : item))}
                  >
                    add size
                  </button>
                  {colour.sizes.map((size, sizeIndex) => (
                    <div key={sizeIndex} className="flex flex-wrap items-center gap-2">
                      <input
                        className="rounded-lg border border-line px-3 py-2"
                        placeholder="label"
                        value={size.label}
                        onChange={(event) => {
                          const label = event.target.value;
                          setColours(colours.map((item, itemIndex) => itemIndex === index ? { ...item, sizes: item.sizes.map((entry, entryIndex) => entryIndex === sizeIndex ? { ...entry, label } : entry) } : item));
                        }}
                      />
                      <input
                        className="w-24 rounded-lg border border-line px-3 py-2"
                        inputMode="numeric"
                        placeholder="stock"
                        value={size.quantity}
                        onChange={(event) => {
                          const quantity = event.target.value.replace(/[^\d]/g, "");
                          setColours(colours.map((item, itemIndex) => itemIndex === index ? { ...item, sizes: item.sizes.map((entry, entryIndex) => entryIndex === sizeIndex ? { ...entry, quantity } : entry) } : item));
                        }}
                      />
                      <button
                        type="button"
                        className="underline"
                        onClick={() => setColours(colours.map((item, itemIndex) => itemIndex === index ? { ...item, sizes: item.sizes.filter((_, entryIndex) => entryIndex !== sizeIndex) } : item))}
                      >
                        Remove
                      </button>
                    </div>
                  ))}
                </div>
                <div className="space-y-2">
                  <p>choose or take a photo</p>
                  <div className="flex flex-wrap gap-3">
                    <label className="underline">
                      from device
                      <input className="sr-only" type="file" accept="image/jpeg,image/png,image/webp" multiple disabled={pending || !colour.name.trim()} onChange={(event) => { void upload(colour.name, event.target.files); event.target.value = ""; }} />
                    </label>
                    <label className="underline">
                      camera
                      <input
                        className="sr-only"
                        type="file"
                        accept="image/jpeg,image/png,image/webp"
                        capture="environment"
                        disabled={pending || !colour.name.trim()}
                        onClick={() => {
                          void navigator.mediaDevices?.getUserMedia({ video: true }).then((stream) => stream.getTracks().forEach((track) => track.stop())).catch(() => setPhotoErrors((current) => ({ ...current, [key]: "Camera permission was denied." })));
                        }}
                        onChange={(event) => { void upload(colour.name, event.target.files); event.target.value = ""; }}
                      />
                    </label>
                  </div>
                  {photoErrors[key] ? <p className="text-sale">{photoErrors[key]}</p> : null}
                  <div className="flex flex-wrap gap-3">
                    {images.map((image) => (
                      <div key={image.id} className="w-28">
                        <button
                          type="button"
                          className="block"
                          disabled={pending || !session}
                          onClick={() => session ? void act(`/api/admin/ai-studio/uploads/${session.id}/baseline`, { imageId: image.id }) : undefined}
                        >
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img className={`h-28 w-28 rounded-lg object-cover ${image.isBaseline ? "ring-2 ring-member ring-offset-2" : ""}`} alt="" src={`/api/admin/ai-studio/uploads/file?key=${encodeURIComponent(image.thumbKey)}`} />
                        </button>
                        <button type="button" className="underline" disabled={pending || !session} onClick={() => session ? void act(`/api/admin/ai-studio/uploads/${session.id}/images/${image.id}`, null) : undefined}>Remove</button>
                      </div>
                    ))}
                  </div>
                </div>
              </div>
              {isLast && images.length > 0 ? <p>select one baseline photo</p> : null}
            </div>
          );
        })}
        <button
          type="button"
          className="underline disabled:opacity-40"
          disabled={colours.length >= 5}
          onClick={() => {
            if (colours.length >= 5) {
              setPhotoErrors((current) => ({ ...current, colour: "A product can have 5 colours." }));
              return;
            }
            setColours([...colours, { name: "", hex: "#111111", sizes: [] }]);
          }}
        >
          Add colour
        </button>
        {photoErrors.colour ? <p className="text-sale">{photoErrors.colour}</p> : null}
      </div>
      <label className="block">
        <span className="sr-only">Additional notes</span>
        <textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2" rows={3} maxLength={2000} placeholder="optional short note describing your selected product" value={prompt} onChange={(event) => setPrompt(event.target.value)} />
      </label>
      {message ? <p>{message}</p> : null}
      <button
        type="button"
        disabled={!canGenerate}
        className="rounded-full bg-ink px-4 py-2 text-canvas disabled:bg-[#f6f6f6] disabled:text-muted"
        onClick={() => void go()}
      >
        {job?.status === "pending" || job?.status === "processing" ? "Generating…" : "Generate"}
      </button>
      {generationError ? <p className="text-sale">{generationError}</p> : null}
      {job?.status === "failed" ? <p className="text-sale">{job.errorMessage || "Generation failed."}</p> : null}
      {actionNote ? <p>{actionNote}</p> : null}
      {draft && job?.status === "completed" && session ? (
        <CopyForm
          draft={draft}
          priceCents={session.sellingPriceCents}
          pending={pending}
          canSave={canSave}
          catalogue={catalogue}
          assignments={assignments}
          dirty={copyDirty}
          onChange={(next) => {
            setCopyDirty(true);
            setDraft(next);
          }}
          onAssignments={(next) => {
            setCopyDirty(true);
            setAssignments(next);
          }}
          onRegenerate={() => void go()}
          onDraft={() => void saveCatalogue(false)}
          onPublish={() => void saveCatalogue(true)}
          note={actionNote}
          currency={stores.find((store) => store.id === (session?.storeId || chosenStore))?.currency}
        />
      ) : null}
    </div>
  );
}

function CopyForm({
  draft,
  priceCents,
  pending,
  canSave,
  dirty,
  catalogue,
  assignments,
  onChange,
  onAssignments,
  onRegenerate,
  onDraft,
  onPublish,
  note,
  currency,
}: {
  draft: DraftCopy;
  priceCents: number;
  pending: boolean;
  canSave: boolean;
  dirty: boolean;
  catalogue: StoreDepartment[];
  assignments: { department: string; category: string }[];
  onChange: (next: DraftCopy) => void;
  onAssignments: (next: { department: string; category: string }[]) => void;
  onRegenerate: () => void;
  onDraft: () => void;
  onPublish: () => void;
  note: string | null;
  currency?: string;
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
      <p>Selling price {currency === "GBP" ? "£" : "KES "}{priceCents / 100}. The model did not set this.</p>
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
      <div className="grid grid-cols-1 gap-2 sm:grid-cols-2">
        <label className="block">
          Suggested shipping weight (kg)
          <input
            type="number"
            min="0"
            step="any"
            className="mt-1 w-full rounded-lg border border-line px-3 py-2"
            placeholder="Blank = unknown"
            value={draft.weightKg ?? ""}
            onChange={(event) => {
              const raw = event.target.value.trim();
              onChange({ ...draft, weightKg: raw === "" ? null : Number(raw) });
            }}
          />
        </label>
        <label className="block">
          Suggested shipping category
          <input
            type="text"
            className="mt-1 w-full rounded-lg border border-line px-3 py-2"
            placeholder="standard"
            value={draft.shippingCategory ?? ""}
            onChange={(event) => onChange({ ...draft, shippingCategory: event.target.value.trim() ? event.target.value : null })}
          />
        </label>
      </div>
      <div className="space-y-2">
        <p>Catalogue department</p>
        {catalogue.length === 0 ? <p className="text-muted">Add a main category in Storefront before saving this product.</p> : null}
        {(() => {
          const fresh = draft.departments.find((name) => !catalogue.some((department) => department.name.toLowerCase() === name.toLowerCase() || department.slug === name));
          const chosenNew = assignments.some((entry) => !catalogue.some((department) => department.slug === entry.department));
          if (fresh && catalogue.length >= 10 && chosenNew) return <p className="text-sale">This shop already has 10 main categories. Choose an existing one.</p>;
          return null;
        })()}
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
                {catalogue.length < 10 ? draft.departments.filter((name) => !catalogue.some((department) => department.name.toLowerCase() === name.toLowerCase())).map((name) => <option key={name} value={name}>{name}</option>) : null}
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
      {(() => {
        const blocked = assignments.some((entry) => !catalogue.some((department) => department.slug === entry.department)) && catalogue.length >= 10;
        const ready = !pending && canSave && assignments.length > 0 && assignments.every((entry) => entry.category.trim()) && !blocked;
        return (
          <div className="flex flex-wrap gap-2">
            <button type="button" disabled={pending} className="rounded-full bg-ink px-4 py-2 text-canvas disabled:bg-[#f6f6f6] disabled:text-muted" onClick={onRegenerate}>Regenerate</button>
            <button type="button" disabled={!ready || !dirty} className="rounded-full bg-ink px-4 py-2 text-canvas disabled:bg-[#f6f6f6] disabled:text-muted" onClick={onDraft}>Save draft</button>
            <button type="button" disabled={!ready} className="rounded-full bg-ink px-4 py-2 text-canvas disabled:bg-[#f6f6f6] disabled:text-muted" onClick={onPublish}>Save</button>
          </div>
        );
      })()}
      {note ? <p>{note}</p> : null}
      {canSave ? <p className="text-muted">Save puts the product on the shop. Save draft keeps it off the shop.</p> : <p className="text-muted">An owner or administrator publishes this product.</p>}
    </div>
  );
}

function ColourField({ value, choices, onChange }: { value: string; choices: string[]; onChange: (name: string) => void }) {
  const [text, setText] = useState(displayColour(value));
  const [open, setOpen] = useState(false);
  useEffect(() => setText(displayColour(value)), [value]);
  const query = text.trim().toLowerCase();
  const matches = choices.filter((name) => name.includes(query)).slice(0, 8);
  return (
    <div className="relative">
      <input
        className="rounded-lg border border-line px-3 py-2"
        placeholder="Colour"
        value={text}
        onChange={(event) => {
          setText(event.target.value);
          setOpen(true);
        }}
        onFocus={() => setOpen(true)}
        onBlur={() => {
          const name = storedColour(text);
          onChange(name);
          setText(displayColour(name));
          setOpen(false);
        }}
      />
      {open && matches.length ? (
        <ul className="absolute z-10 mt-1 max-h-40 w-full overflow-auto rounded-lg border border-line bg-white">
          {matches.map((name) => (
            <li key={name}>
              <button
                type="button"
                className="block w-full px-3 py-2 text-left"
                onMouseDown={(event) => {
                  event.preventDefault();
                  onChange(name);
                  setText(displayColour(name));
                  setOpen(false);
                }}
              >
                {displayColour(name)}
              </button>
            </li>
          ))}
        </ul>
      ) : null}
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
  stores: { id: string; name: string; currency?: string }[];
  mode: "platform" | "store";
  onOpen: (id: string) => void;
  onError: (message: string | null) => void;
}) {
  const [chosenStore, setChosenStore] = useState(storeId ?? stores[0]?.id ?? "");
  const [rows, setRows] = useState<{ id: string; status: string; sellingPriceCents: number; imageCount: number; hasBaseline: boolean; createdAt: string }[]>([]);

  useEffect(() => {
    const id = mode === "platform" ? chosenStore : storeId;
    if (!id) return;
    void send<{ sessions: typeof rows }>(`/api/admin/ai-studio/uploads?storeId=${encodeURIComponent(id)}`)
      .then((result) => setRows([...result.sessions].sort((left, right) => right.createdAt.localeCompare(left.createdAt))))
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
        <button key={row.id} type="button" className="flex w-full flex-wrap items-center justify-between gap-2 rounded-lg border border-line p-3 text-left" onClick={() => onOpen(row.id)}>
          <span>{stores.find((store) => store.id === (mode === "platform" ? chosenStore : storeId))?.currency === "GBP" ? "£" : "KES "}{row.sellingPriceCents / 100} · {row.imageCount} photographs · {row.hasBaseline ? "baseline set" : "baseline missing"} · {row.status}</span>
        </button>
      ))}
    </div>
  );
}
