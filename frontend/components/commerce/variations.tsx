"use client";

import { Plus, Trash2 } from "lucide-react";
import { duplicateSizeMessage, emptyVariation, type ColourVariation } from "@/lib/commerce/draft";

export function VariationEditor({ sections, onChange, colourLabel = "Colour", sizeLabel = "Size", showColour = true, showSize = true, media, onPreview, maxSections }: { sections: ColourVariation[]; onChange: (next: ColourVariation[]) => void; colourLabel?: string; sizeLabel?: string; showColour?: boolean; showSize?: boolean; media?: { thumbUrl?: string; count: number }[]; onPreview?: (index: number) => void; maxSections?: number }) {
  const duplicate = showSize ? duplicateSizeMessage(sections) : null;
  const grouped = !showColour || (sections.length > 0 && sections.every((section) => Boolean(section.id)));
  function update(index: number, next: ColourVariation) {
    onChange(sections.map((section, sectionIndex) => (sectionIndex === index ? next : section)));
  }
  const axisLabel = [showColour ? colourLabel : "", showSize ? sizeLabel : ""].filter(Boolean).join(" and ") || "product";
  return (
    <div className="space-y-3">
      {sections.map((section, index) => (
        <section key={section.id ?? index} className="space-y-2 rounded-xl border border-line p-3">
          {showColour && media?.[index] ? (
            <div className="flex items-center gap-3">
              <button type="button" className="h-16 w-16 overflow-hidden rounded-lg border border-line bg-canvas" aria-label={`Photographs for ${section.colour || `${colourLabel} ${index + 1}`}`} onClick={() => onPreview?.(index)}>
                {media[index]?.thumbUrl ? <img alt="" src={media[index].thumbUrl} className="h-full w-full object-cover" /> : <span className="grid h-full place-items-center px-1 text-center text-[10px] text-muted">No photo</span>}
              </button>
              <p className="text-xs text-muted">{media[index]?.count ?? 0} photograph{(media[index]?.count ?? 0) === 1 ? "" : "s"}</p>
            </div>
          ) : null}
          <div className="flex items-center justify-between gap-2">
          <p className="text-sm font-medium">{showColour ? `${colourLabel} ${index + 1}` : showSize ? `Stock by ${sizeLabel.toLowerCase()}` : "Stock"}</p>
            {showColour && !section.id ? (
              <button type="button" className="grid h-11 w-11 place-items-center text-sale" aria-label={`Remove ${section.colour || colourLabel.toLowerCase()}`} onClick={() => onChange(sections.filter((_, sectionIndex) => sectionIndex !== index))}>
                <Trash2 className="h-4 w-4" />
              </button>
            ) : null}
          </div>
          {section.sizes.map((row, rowIndex) => (
            <div key={rowIndex} className="grid grid-cols-2 items-end gap-1.5 sm:grid-cols-[minmax(0,1fr)_4.5rem_4.5rem_auto]">
              {showColour && rowIndex === 0 ? (
                <label className="col-span-2 min-w-0 text-xs sm:col-span-1">
                  {colourLabel}
                  <input className="mt-1 h-11 w-full min-w-0 rounded-lg border border-line bg-transparent px-2" value={section.colour} onChange={(event) => update(index, { ...section, colour: event.target.value })} />
                </label>
              ) : null}
              {showSize ? (
                <label className="text-xs">
                  {sizeLabel}
                  <input className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-2" value={row.size} onChange={(event) => update(index, { ...section, sizes: section.sizes.map((entry, entryIndex) => entryIndex === rowIndex ? { ...entry, size: event.target.value } : entry) })} />
                </label>
              ) : null}
              <label className="text-xs">
                Stock
                <input inputMode="numeric" className="mt-1 h-11 w-full rounded-lg border border-line bg-transparent px-2" value={row.quantity ?? ""} onChange={(event) => update(index, { ...section, sizes: section.sizes.map((entry, entryIndex) => entryIndex === rowIndex ? { ...entry, quantity: event.target.value === "" ? null : Number(event.target.value) } : entry) })} />
              </label>
              {showSize ? (
                <div className="col-span-2 flex gap-1.5 sm:col-span-1">
                  <button type="button" className="grid h-11 w-11 place-items-center" aria-label={`Add ${sizeLabel.toLowerCase()}`} onClick={() => update(index, { ...section, sizes: [...section.sizes.slice(0, rowIndex + 1), { size: "", quantity: 1 }, ...section.sizes.slice(rowIndex + 1)] })}>
                    <Plus className="h-4 w-4" />
                  </button>
                  <button type="button" className="grid h-11 w-11 place-items-center text-sale" aria-label={`Remove ${row.size || sizeLabel.toLowerCase()}`} onClick={() => update(index, { ...section, sizes: section.sizes.filter((_, entryIndex) => entryIndex !== rowIndex) })}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              ) : null}
            </div>
          ))}
          {showSize && section.sizes.length === 0 ? (
            <button type="button" className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-3 text-sm" onClick={() => update(index, { ...section, sizes: [{ size: "", quantity: 1 }] })}>
              <Plus className="h-4 w-4" /> Add {sizeLabel.toLowerCase()}
            </button>
          ) : null}
        </section>
      ))}
      {duplicate ? <p className="text-sm text-sale">{duplicate}</p> : null}
      {!showColour || grouped || (maxSections != null && sections.length >= maxSections) ? null : (
        <button type="button" className="inline-flex h-11 items-center gap-2 rounded-full border border-line px-3 text-sm" onClick={() => onChange([...sections, emptyVariation()])}>
          <Plus className="h-4 w-4" /> Add {colourLabel.toLowerCase()}
        </button>
      )}
      {sections.length === 0 ? <p className="text-xs text-muted">Enter a stock quantity for this {axisLabel}.</p> : null}
    </div>
  );
}
