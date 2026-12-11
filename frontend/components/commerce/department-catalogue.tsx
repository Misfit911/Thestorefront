"use client";

import { useState } from "react";
import { Check, ChevronDown } from "lucide-react";
import { chooseCatalogueAction } from "@/app/admin/actions";
import { departmentCatalogue, departmentLimit, type CatalogueDepartment } from "@/lib/industries";
import { CUSTOMS_SLUG } from "@/lib/stores";
import type { StorefrontPayload } from "@/lib/types";

function sameName(left: string, right: string) {
  return left.trim().toLowerCase() === right.trim().toLowerCase();
}

function kindFor(department: CatalogueDepartment, category: boolean) {
  if (department.listing === "service") return category ? "service-category" : "service";
  return category ? "category" : "department";
}

export function DepartmentCatalogue({ data, onDone }: { data: StorefrontPayload; onDone: (message: string) => void }) {
  const catalogue = departmentCatalogue(data.settings.industry);
  const [open, setOpen] = useState<Record<string, boolean>>({});
  const [ticks, setTicks] = useState<Record<string, boolean>>({});
  const [rowNote, setRowNote] = useState<Record<string, string>>({});
  const own = data.departments.filter((entry) => !entry.shared);
  const customs = data.settings.slug === CUSTOMS_SLUG;
  const limit = departmentLimit(data.settings.plan);
  if (catalogue.length === 0) return null;
  const services = catalogue.filter((department) => department.listing === "service");
  const products = catalogue.filter((department) => department.listing !== "service");

  function matches(kind: string, id: string, name: string) {
    if (id in ticks) return ticks[id];
    return own.some((entry) => (entry.sourceKind === kind && entry.sourceId === id) || ((!entry.sourceKind || entry.sourceId === "") && sameName(entry.name, name)));
  }

  async function choose(key: string, rowId: string, input: { departmentId: string; categoryId?: string; selected: boolean }) {
    setTicks((current) => ({ ...current, [key]: input.selected }));
    const result = await chooseCatalogueAction(data.storeId, input);
    if ("error" in result && result.error) {
      setTicks((current) => {
        const next = { ...current };
        delete next[key];
        return next;
      });
      if (result.error === "upgrade your plan to add more departments") {
        setRowNote((current) => ({ ...current, [rowId]: result.error }));
        return;
      }
      onDone(result.error);
      return;
    }
    setRowNote((current) => {
      const next = { ...current };
      delete next[rowId];
      return next;
    });
    onDone("Saved");
  }

  function tree(departments: CatalogueDepartment[]) {
    return departments.map((department) => {
      const selected = matches(kindFor(department, false), department.id, department.name);
      const chosen = department.categories.filter((category) => matches(kindFor(department, true), category.id, category.name));
      const expanded = open[department.id] ?? (selected || chosen.length > 0);
      return (
        <div key={department.id} className="rounded-xl border border-line">
          <div className="flex items-center gap-3 px-3 py-3">
            <button
              type="button"
              aria-pressed={selected}
              aria-label={selected ? `Deselect ${department.name}` : `Select ${department.name}`}
              className={`grid h-6 w-6 shrink-0 place-items-center rounded border-2 border-white ${selected ? "bg-emerald-600 text-white" : "bg-transparent"}`}
              onClick={() => void choose(department.id, department.id, { departmentId: department.id, selected: !selected })}
            >
              {selected ? <Check className="h-4 w-4" /> : null}
            </button>
            <button type="button" className="flex min-w-0 flex-1 items-center justify-between text-left" aria-expanded={expanded} onClick={() => setOpen((current) => ({ ...current, [department.id]: !expanded }))}>
              <span>
                <span className="block font-medium">{department.name}</span>
                <span className="block text-xs text-muted">{selected ? "Entire department selected" : chosen.length > 0 ? `${chosen.length} selected` : "No categories selected"}</span>
              </span>
              <ChevronDown className={`h-4 w-4 ${expanded ? "rotate-180" : ""}`} />
            </button>
          </div>
          {rowNote[department.id] ? <p className="px-3 pb-3 text-sm text-sale">{rowNote[department.id]}</p> : null}
          {expanded ? (
            <ul className="space-y-1 border-t border-line px-3 py-2">
              {department.categories.map((category) => {
                const on = chosen.some((entry) => entry.id === category.id);
                return (
                  <li key={category.id}>
                    <button
                      type="button"
                      aria-pressed={on}
                      className="flex min-h-11 w-full items-center gap-3 text-left text-sm"
                      onClick={() => void choose(category.id, department.id, { departmentId: department.id, categoryId: category.id, selected: !on })}
                    >
                      <span className={`grid h-6 w-6 shrink-0 place-items-center rounded border-2 border-white ${on ? "bg-emerald-600 text-white" : "bg-transparent"}`}>
                        {on ? <Check className="h-4 w-4" /> : null}
                      </span>
                      {category.name}
                    </button>
                  </li>
                );
              })}
            </ul>
          ) : null}
        </div>
      );
    });
  }

  return (
    <div className="mt-4 space-y-3">
      {services.length > 0 ? (
        <>
          <div>
            <h2 className="text-base font-medium">Products</h2>
            <p className="text-sm text-muted">Checkout catalogue. Select an entire department, or open it and select individual categories. A whole department counts as one. Each selected category counts as one.</p>
          </div>
          {tree(products)}
          <div>
            <h2 className="text-base font-medium">Services</h2>
            <p className="text-sm text-muted">Enquiry only. These do not use the bag or checkout.</p>
          </div>
          {tree(services)}
        </>
      ) : (
        <>
          <div>
            <h2 className="text-base font-medium">Choose your shop departments</h2>
            <p className="text-sm text-muted">Select an entire department, or open it and select individual categories. A whole department counts as one. Each selected category counts as one.</p>
          </div>
          {tree(products)}
        </>
      )}
      <div>
        <h3 className="text-sm font-medium">Active shop departments</h3>
        <p className="text-xs text-muted">{customs ? `${own.length} selected` : `${own.length} of ${limit}`}</p>
        {own.length === 0 ? <p className="mt-1 text-sm text-muted">None yet.</p> : (
          <ul className="mt-1 text-sm">
            {own.map((entry) => <li key={entry.id}>{entry.name}</li>)}
          </ul>
        )}
      </div>
    </div>
  );
}
