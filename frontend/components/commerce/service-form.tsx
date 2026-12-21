"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveProductAction } from "@/app/admin/actions";
import { serviceFieldsFor } from "@/lib/electronics-catalogue";
import { departmentLabel, type MainCategory, type Product, type StorefrontPayload } from "@/lib/types";

const SERVICE_NOTICE = "The shop replies to this enquiry with a quote. It is not checked out from the bag.";

export function ServiceForm({ data, initial, onDone }: { data: StorefrontPayload; initial?: Product; onDone: (product?: Product) => void }) {
  const router = useRouter();
  const services = data.departments.filter((entry) => !entry.shared && (entry.sourceKind === "service" || entry.sourceKind === "service-category"));
  const assigned = initial?.departments[0];
  const departmentOptions: MainCategory[] = assigned && !services.some((entry) => entry.slug === assigned.department)
    ? [{ id: assigned.department, slug: assigned.department, name: departmentLabel(assigned.department, data.departments), sort: 0 }, ...services]
    : services;
  const [department, setDepartment] = useState(assigned?.department ?? services[0]?.slug ?? "");
  const [category, setCategory] = useState(assigned?.category ?? data.categories.find((entry) => entry.department === (assigned?.department ?? services[0]?.slug))?.name ?? "");
  const [name, setName] = useState(initial?.name ?? "");
  const [description, setDescription] = useState(initial?.description ?? "");
  const [price, setPrice] = useState(initial ? String(initial.priceCents / 100) : "");
  const [message, setMessage] = useState<string | null>(null);
  const chosen = departmentOptions.find((entry) => entry.slug === department);
  const categories = data.categories.filter((entry) => entry.department === department);
  const fields = serviceFieldsFor(chosen?.sourceId ?? "");

  return (
    <form
      className="space-y-3 rounded-2xl bg-white p-4"
      onSubmit={async (event) => {
        event.preventDefault();
        if (!department || !category) {
          setMessage("Category: choose a service");
          return;
        }
        const estimate = price.trim() ? Number(price) : 0;
        if (price.trim() && !Number.isFinite(estimate)) {
          setMessage("Estimate: enter a number");
          return;
        }
        const priceKes = Number.isFinite(estimate) ? estimate : 0;
        const result = await saveProductAction(data.storeId, {
          id: initial?.id,
          name,
          subtitle: "Service",
          description,
          deliveryReturns: initial?.deliveryReturns ?? SERVICE_NOTICE,
          priceKes,
          compareAtKes: null,
          membersOnly: false,
          badge: "",
          gender: "unisex",
          kids: false,
          active: initial?.active ?? true,
          tags: [],
          listingKind: "service",
          departments: [{ department, category }],
          colors: [],
          sizes: [],
          stock: [],
          images: [],
          details: initial?.details ?? {},
        });
        if ("error" in result) {
          setMessage(result.error ?? "The service could not be saved");
          return;
        }
        router.refresh();
        const base: Product = initial ?? {
          id: "id" in result && typeof result.id === "string" ? result.id : crypto.randomUUID(),
          name,
          subtitle: "Service",
          description,
          deliveryReturns: SERVICE_NOTICE,
          priceCents: Math.round(priceKes * 100),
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
          images: [],
          tags: [],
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
        };
        onDone({
          ...base,
          id: "id" in result && typeof result.id === "string" ? result.id : base.id,
          name,
          subtitle: "Service",
          description,
          deliveryReturns: base.deliveryReturns,
          priceCents: Math.round(priceKes * 100),
          departments: [{ department, category }],
          active: base.active,
          listingKind: "service",
        });
      }}
    >
      <h2 className="text-lg font-medium">{initial ? "Edit service" : "Add a service"}</h2>
      <p className="text-sm text-muted">Customers send an enquiry. This does not go through checkout.</p>
      {services.length === 0 && !assigned ? <p className="text-sm text-sale">Choose a service department before adding a service.</p> : null}
      <label className="block text-sm">Service department
        <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={department} onChange={(event) => {
          setDepartment(event.target.value);
          const next = data.categories.find((row) => row.department === event.target.value);
          setCategory(next?.name ?? "");
        }}>
          {departmentOptions.map((entry) => <option key={entry.id} value={entry.slug}>{entry.name}</option>)}
        </select>
      </label>
      <label className="block text-sm">Service
        <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={category} onChange={(event) => setCategory(event.target.value)}>
          {categories.length === 0 && !category ? <option value="">No services yet</option> : null}
          {categories.map((entry) => <option key={entry.id} value={entry.name}>{entry.name}</option>)}
          {category && !categories.some((entry) => entry.name === category) ? <option value={category}>{category}</option> : null}
        </select>
      </label>
      <label className="block text-sm">Name<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={name} onChange={(event) => setName(event.target.value)} required /></label>
      <label className="block text-sm">Description<textarea className="mt-1 w-full rounded-lg border border-line px-3 py-2" rows={4} value={description} onChange={(event) => setDescription(event.target.value)} required /></label>
      <label className="block text-sm">Estimate ({data.settings.currency === "GBP" ? "GBP" : "KES"}, optional)<input className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={price} onChange={(event) => setPrice(event.target.value)} /></label>
      {fields.length > 0 ? (
        <div>
          <p className="text-sm font-medium">Fields customers fill in</p>
          <ul className="mt-1 text-sm text-muted">
            {fields.map((field) => <li key={field.key}>{field.label}</li>)}
            <li>Name, phone, and email</li>
          </ul>
        </div>
      ) : null}
      {message ? <p className="text-sm text-sale">{message}</p> : null}
      <div className="flex gap-2">
        <button className="rounded-full bg-ink px-4 py-2 text-sm text-canvas" type="submit">{initial ? "Save changes" : "Save service"}</button>
        <button className="rounded-full border border-line px-4 py-2 text-sm" type="button" onClick={() => onDone()}>Cancel</button>
      </div>
    </form>
  );
}
