"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { saveProductAction } from "@/app/admin/actions";
import { serviceFieldsFor } from "@/lib/electronics-catalogue";
import type { Product, StorefrontPayload } from "@/lib/types";

export function ServiceForm({ data, onDone }: { data: StorefrontPayload; onDone: (product?: Product) => void }) {
  const router = useRouter();
  const services = data.departments.filter((entry) => !entry.shared && (entry.sourceKind === "service" || entry.sourceKind === "service-category"));
  const [department, setDepartment] = useState(services[0]?.slug ?? "");
  const categories = data.categories.filter((category) => category.department === department);
  const [category, setCategory] = useState(categories[0]?.name ?? "");
  const [name, setName] = useState("");
  const [description, setDescription] = useState("");
  const [price, setPrice] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const chosen = services.find((entry) => entry.slug === department);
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
          name,
          subtitle: "Service",
          description,
          deliveryReturns: "The shop replies to this enquiry with a quote. It is not checked out from the bag.",
          priceKes,
          compareAtKes: null,
          membersOnly: false,
          badge: "",
          gender: "unisex",
          kids: false,
          active: true,
          tags: [],
          listingKind: "service",
          departments: [{ department, category }],
          colors: [],
          sizes: [],
          stock: [],
          images: [],
          details: {},
        });
        if ("error" in result) {
          setMessage(result.error ?? "The service could not be saved");
          return;
        }
        router.refresh();
        onDone({
          id: "id" in result && typeof result.id === "string" ? result.id : crypto.randomUUID(),
          name,
          subtitle: "Service",
          description,
          deliveryReturns: "The shop replies to this enquiry with a quote. It is not checked out from the bag.",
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
        });
      }}
    >
      <h2 className="text-lg font-medium">Add a service</h2>
      <p className="text-sm text-muted">Customers send an enquiry. This does not go through checkout.</p>
      {services.length === 0 ? <p className="text-sm text-sale">Choose a service department before adding a service.</p> : null}
      <label className="block text-sm">Service department
        <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={department} onChange={(event) => { setDepartment(event.target.value); const next = data.categories.find((row) => row.department === event.target.value); setCategory(next?.name ?? ""); }}>
          {services.map((entry) => <option key={entry.id} value={entry.slug}>{entry.name}</option>)}
        </select>
      </label>
      <label className="block text-sm">Service
        <select className="mt-1 w-full rounded-lg border border-line px-3 py-2" value={category} onChange={(event) => setCategory(event.target.value)}>
          {categories.map((entry) => <option key={entry.id} value={entry.name}>{entry.name}</option>)}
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
        <button className="rounded-full bg-ink px-4 py-2 text-sm text-canvas" type="submit">Save service</button>
        <button className="rounded-full border border-line px-4 py-2 text-sm" type="button" onClick={() => onDone()}>Cancel</button>
      </div>
    </form>
  );
}
