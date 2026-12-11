"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Check, ChevronDown } from "lucide-react";
import { departmentCatalogue } from "@/lib/industries";

export function CatalogueGate({
  slug,
  industry,
  onReady,
}: {
  slug: string;
  industry: string;
  onReady: () => void;
}) {
  const router = useRouter();
  const catalogue = departmentCatalogue(industry);
  const [selected, setSelected] = useState<Set<string>>(() => new Set());
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  function toggle(id: string) {
    setSelected((current) => {
      const next = new Set(current);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }

  async function continueSetup() {
    if (selected.size === 0 || busy) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/studio/${slug}/catalogue-ready`, {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ departmentIds: [...selected] }),
      });
      const json = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setError(json?.error || "Those departments could not be saved");
        setBusy(false);
        return;
      }
      onReady();
      router.replace(`/${slug}/studio`);
      router.refresh();
    } catch {
      setError("Those departments could not be saved");
      setBusy(false);
    }
  }

  return (
    <div className="fixed inset-0 z-[80] flex items-end justify-center bg-ink/55 p-4 sm:items-center">
      <div className="flex max-h-[90dvh] w-full max-w-lg flex-col overflow-hidden rounded-2xl bg-canvas text-ink shadow-xl">
        <div className="border-b border-line px-5 py-4">
          <h2 className="text-lg font-medium">Choose your departments</h2>
          <p className="mt-1 text-sm text-muted">Select at least one department for this shop. You can change these later in Storefront.</p>
        </div>
        <div className="min-h-0 flex-1 space-y-2 overflow-y-auto px-5 py-4">
          {catalogue.map((department) => {
            const expanded = open[department.id] ?? false;
            const on = selected.has(department.id);
            return (
              <div key={department.id} className="rounded-xl border border-line">
                <div className="flex items-center gap-3 px-3 py-3">
                  <button
                    type="button"
                    aria-pressed={on}
                    aria-label={on ? `Deselect ${department.name}` : `Select ${department.name}`}
                    className={`grid h-6 w-6 shrink-0 place-items-center rounded border-2 border-line ${on ? "bg-ink text-canvas" : "bg-transparent"}`}
                    onClick={() => toggle(department.id)}
                  >
                    {on ? <Check className="h-4 w-4" /> : null}
                  </button>
                  <button
                    type="button"
                    className="flex min-w-0 flex-1 items-center justify-between text-left"
                    aria-expanded={expanded}
                    onClick={() => setOpen((current) => ({ ...current, [department.id]: !expanded }))}
                  >
                    <span>
                      <span className="block font-medium">{department.name}</span>
                      <span className="block text-xs text-muted">{department.categories.length} categories</span>
                    </span>
                    <ChevronDown className={`h-4 w-4 ${expanded ? "rotate-180" : ""}`} />
                  </button>
                </div>
                {expanded ? (
                  <ul className="space-y-1 border-t border-line px-3 py-2 text-sm text-muted">
                    {department.categories.map((category) => (
                      <li key={category.id}>{category.name}</li>
                    ))}
                  </ul>
                ) : null}
              </div>
            );
          })}
        </div>
        <div className="border-t border-line px-5 py-4">
          {error ? <p className="mb-3 text-sm text-sale">{error}</p> : null}
          {selected.size > 0 ? (
            <button
              type="button"
              disabled={busy}
              className="w-full rounded-full bg-ink py-3 text-sm text-canvas disabled:opacity-50"
              onClick={() => void continueSetup()}
            >
              {busy ? "Saving…" : "Continue"}
            </button>
          ) : (
            <p className="text-center text-sm text-muted">Select at least one department to continue.</p>
          )}
        </div>
      </div>
    </div>
  );
}
