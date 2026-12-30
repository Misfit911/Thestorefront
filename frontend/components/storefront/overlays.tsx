"use client";

import { useEffect, useRef, useState, type PointerEvent as ReactPointerEvent } from "react";
import { AnimatePresence } from "framer-motion";
import { categoriesForDepartment, filterOptions, PRICE_LABELS } from "@/lib/catalog";
import { formatMoney } from "@/lib/money";
import { orderStatusLabel } from "@/lib/order-status";
import { bagDeliveryDurationNote } from "@/lib/policy";
import { unitPriceCents } from "@/lib/pricing";
import { sortSizes } from "@/lib/sizes";
import { selectionQuantity, variantQuantity } from "@/lib/stock";
import { shopDepartments } from "@/lib/catalog";
import { placeOf } from "@/lib/place";
import {
  defaultServiceIntakeFields,
  validateServiceIntakeAnswers,
  visibleServiceAttributes,
  type ServiceIntakeFieldDef,
} from "@/lib/services";
import { populatedDetailGroups } from "@/lib/industries";
import { departmentLabel, type FilterChip, type OrderReceipt, type Product } from "@/lib/types";
import { MediaImage } from "@/components/media-image";
import { CheckoutSheet } from "@/components/storefront/checkout";
import { DeliveryEstimate } from "@/components/storefront/DeliveryEstimate";
import { HelpSheet } from "@/components/storefront/help";
import { formatEstimateDateRange } from "@/lib/delivery-estimate";
import { useStore, type Overlay } from "@/components/storefront/context";
import { CopyrightLine, Footer } from "@/components/storefront/footer";
import { ThemeToggle } from "@/components/theme-toggle";
import { IconChevron, IconHeart } from "@/components/storefront/icons";
import { ProductPrice } from "@/components/storefront/price";
import { BackLink, Sheet } from "@/components/storefront/sheet";
import { AddedSheet, BagSheet, ProductSheet } from "@/components/storefront/purchase-sheets";

function coversNavigation(overlay: Overlay, previous: Overlay[]) {
  if (overlay.type === "checkout" || overlay.type === "success") return true;
  return previous.some((item) => item.type === "checkout" || item.type === "success");
}

export function Overlays() {
  const { overlays, back } = useStore();
  return (
    <AnimatePresence>
      {overlays.map((overlay, index) => (
        <Sheet
          key={overlay.id}
          variant={variantFor(overlay)}
          onBack={back}
          active={index === overlays.length - 1}
          label={labelFor(overlay)}
          coverNav={coversNavigation(overlay, overlays.slice(0, index))}
          contained={overlay.type === "product"}
          zIndex={60 + index}
        >
          <OverlayBody overlay={overlay} />
        </Sheet>
      ))}
    </AnimatePresence>
  );
}

function variantFor(overlay: Overlay): "full" | "half" | "third" | "side" {
  if (overlay.type === "menu") return "side";
  if (overlay.type === "enquire") return "half";
  if (overlay.type === "added" || (overlay.type === "filter" && overlay.chip)) return "third";
  return "full";
}

function labelFor(overlay: Overlay) {
  switch (overlay.type) {
    case "menu":
      return "Menu";
    case "product":
      return "Product";
    case "enquire":
      return "Enquire";
    case "legal":
      return overlay.title;
    case "added":
      return "Added to bag";
    case "bag":
      return "Bag";
    case "checkout":
      return "Checkout";
    case "success":
      return "Order successful";
    case "orders":
      return "Orders";
    case "help":
      return "Help";
    case "favourites":
      return "Favourites";
    case "filters":
      return "Filters";
    case "filter":
      return "Filter";
  }
}

function OverlayBody({ overlay }: { overlay: Overlay }) {
  switch (overlay.type) {
    case "menu":
      return <MenuSheet />;
    case "product":
      return <ProductSheet productId={overlay.productId} />;
    case "enquire":
      return <EnquireSheet productId={overlay.productId} />;
    case "legal":
      return <LegalSheet title={overlay.title} body={overlay.body} />;
    case "added":
      return <AddedSheet productId={overlay.productId} size={overlay.size} color={overlay.color} />;
    case "bag":
      return <BagSheet review={Boolean(overlay.review)} />;
    case "checkout":
      return <CheckoutSheet />;
    case "success":
      return <SuccessSheet receipt={overlay.receipt} />;
    case "orders":
      return <OrdersSheet />;
    case "help":
      return <HelpSheet />;
    case "favourites":
      return <FavouritesSheet />;
    case "filters":
      return <FiltersSheet />;
    case "filter":
      return <FilterChipSheet chip={overlay.chip} />;
  }
}

function MenuSheet() {
  const { data, chooseDepartment, chooseCategory, push, back, toggleBag } = useStore();
  const [openDepartment, setOpenDepartment] = useState<string | null>(null);
  const drawerDepartments = shopDepartments(data).map((department) => department.slug);
  return (
    <div className="px-6 py-6">
      <div className="flex justify-between">
        <BackLink onClick={back} />
      </div>
      {drawerDepartments.length > 0 ? (
        <nav className="mt-8 space-y-5">
          {drawerDepartments.map((department) => {
            const categories = categoriesForDepartment(data, department);
            const open = openDepartment === department;
            return (
              <div key={department}>
                <button
                  type="button"
                  onClick={() => {
                    if (categories.length === 0) {
                      chooseDepartment(department);
                      return;
                    }
                    setOpenDepartment(open ? null : department);
                  }}
                  className="flex w-full items-center justify-between text-xl"
                >
                  {departmentLabel(department, data.departments)}
                  <IconChevron className={open ? "rotate-180" : "-rotate-90"} />
                </button>
                {open ? (
                  <div className="mt-3 space-y-3 pl-1">
                    {categories.map((category) => (
                      <button
                        key={category.id}
                        type="button"
                        className="block text-left text-base text-muted"
                        onClick={() => chooseCategory(department, category.name)}
                      >
                        {category.name}
                      </button>
                    ))}
                  </div>
                ) : null}
              </div>
            );
          })}
        </nav>
      ) : null}
      <div className={`${drawerDepartments.length > 0 ? "mt-10 border-t border-line pt-6" : "mt-8"} space-y-4 text-base`}>
        <button type="button" className="block" onClick={toggleBag}>Bag</button>
        <button type="button" className="block" onClick={() => push({ type: "orders" })}>Orders</button>
        <button type="button" className="block" onClick={() => push({ type: "help" })}>Help</button>
        <button type="button" className="block" onClick={() => push({ type: "favourites" })}>Favourites</button>
        <CopyrightLine settings={data.settings} className="pt-4 text-sm text-muted" />
        <ThemeToggle className="text-sm text-muted underline" />
      </div>
    </div>
  );
}

export function LocationAccordion({ product }: { product: Product }) {
  const { data } = useStore();
  const { location, href } = placeOf(product.sourceShop, data.settings);
  if (!location) return null;
  return (
    <details className="group mx-5 mt-4 border-t border-line">
      <summary className="flex cursor-pointer list-none items-center justify-between py-4 font-medium">
        Location
        <IconChevron className="transition group-open:rotate-180" />
      </summary>
      <p className="pb-4 text-sm leading-6">
        {href ? (
          <a href={href} target="_blank" rel="noopener noreferrer" className="text-link-600 underline underline-offset-4">
            {location}
          </a>
        ) : (
          location
        )}
      </p>
    </details>
  );
}

export function ProductDescription({ product }: { product: Product }) {
  const { data } = useStore();

  if (product.listingKind === "service") {
    const attributes = visibleServiceAttributes(product.serviceMeta, data.settings.industry);
    return (
      <div className="px-5 pt-6 text-sm leading-6">
        <h3 className="text-base font-medium">Description</h3>
        <p className="mt-2 whitespace-pre-line">{product.description}</p>
        {attributes.length > 0 ? (
          <details className="group mt-4 border-t border-line">
            <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-base font-medium">
              Details
              <IconChevron className="transition group-open:rotate-180" />
            </summary>
            <dl className="space-y-2.5 pb-4 text-sm">
              {attributes.map((item) => (
                <div
                  key={item.key}
                  className="grid grid-cols-1 gap-0.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-3"
                >
                  <dt className="font-medium text-muted">{item.label}</dt>
                  <dd className="whitespace-pre-line text-ink">{item.value}</dd>
                </div>
              ))}
            </dl>
          </details>
        ) : null}
      </div>
    );
  }

  const detailGroups = populatedDetailGroups(product.details, data.settings.industry);
  const showGroupHeadings = detailGroups.length > 1;

  return (
    <div className="px-5 pt-6 text-sm leading-6">
      <h3 className="text-base font-medium">Description</h3>
      <p className="mt-2 whitespace-pre-line">{product.description}</p>
      {detailGroups.length > 0 ? (
        <details className="group mt-4 border-t border-line">
          <summary className="flex cursor-pointer list-none items-center justify-between py-4 text-base font-medium">
            Details
            <IconChevron className="transition group-open:rotate-180" />
          </summary>
          <div className="space-y-5 pb-4 text-sm">
            {detailGroups.map(({ group, items }) => (
              <section key={group}>
                {showGroupHeadings ? (
                  <h4 className="mb-2.5 text-xs font-medium tracking-wide text-muted uppercase">
                    {group}
                  </h4>
                ) : null}
                <dl className="space-y-2.5">
                  {items.map((item) => (
                    <div
                      key={item.key}
                      className="grid grid-cols-1 gap-0.5 sm:grid-cols-[minmax(0,11rem)_minmax(0,1fr)] sm:gap-3"
                    >
                      <dt className="font-medium text-muted">{item.label}</dt>
                      <dd className="whitespace-pre-line text-ink">{item.value}</dd>
                    </div>
                  ))}
                </dl>
              </section>
            ))}
          </div>
        </details>
      ) : null}
    </div>
  );
}

function EnquireSheet({ productId }: { productId: string }) {
  const { data, back } = useStore();
  const product = data.products.find((item) => item.id === productId);
  const [message, setMessage] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [error, setError] = useState("");

  async function submit() {
    if (message.trim().length < 2 || status === "sending") return;
    setStatus("sending");
    setError("");
    try {
      const response = await fetch("/api/enquire", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({ storeSlug: data.settings.slug, productId, message }),
      });
      const json = (await response.json().catch(() => null)) as { error?: string } | null;
      if (!response.ok) {
        setStatus("error");
        setError(json?.error || "The enquiry could not be sent.");
        return;
      }
      setStatus("sent");
    } catch {
      setStatus("error");
      setError("The enquiry could not be sent.");
    }
  }

  return (
    <div className="flex h-full flex-col px-5 py-5">
      <BackLink onClick={back} />
      <h2 className="mt-4 text-2xl font-medium">Enquire</h2>
      {product ? <p className="mt-1 text-sm text-muted">{product.name}</p> : null}
      {status === "sent" ? (
        <p className="mt-6 text-sm leading-6">Your message has been sent. The shop will reply by email.</p>
      ) : (
        <>
          <textarea
            value={message}
            onChange={(event) => setMessage(event.target.value)}
            placeholder="Ask about availability, dimensions, or anything else you want to know about this product."
            className="mt-4 min-h-24 w-full flex-1 resize-y rounded-xl border border-line px-3 py-3 text-sm leading-6 outline-none"
          />
          {data.settings.industry === "apparel" ? (
            <a href="https://www.sizemarker.com/blog/international-size-conversion-charts" target="_blank" rel="noopener noreferrer" className="mt-3 inline-block text-sm text-link-600 underline underline-offset-4">
              Size guide
            </a>
          ) : null}
          {error ? <p className="mt-2 text-sm text-sale">{error}</p> : null}
          <button type="button" disabled={status === "sending" || message.trim().length < 2} onClick={() => void submit()} className="mt-4 w-full rounded-full bg-ink py-3 text-sm text-canvas disabled:bg-[#cfcfcf]">
            {status === "sending" ? "Sending" : "Send enquiry"}
          </button>
        </>
      )}
    </div>
  );
}

function LegalSheet({ title, body }: { title: string; body: string }) {
  const { back } = useStore();
  return (
    <div className="px-5 py-5">
      <BackLink onClick={back} />
      <h2 className="mt-6 text-3xl font-medium">{title}</h2>
      <div className="mt-6 max-w-2xl space-y-4 text-sm leading-6">
        {body.split("\n\n").map((paragraph) => (
          <p key={paragraph.slice(0, 40)} className="whitespace-pre-line">
            {paragraph}
          </p>
        ))}
      </div>
    </div>
  );
}

export function ShareProduct({ slug, productId, name }: { slug: string; productId: string; name: string }) {
  const [note, setNote] = useState<string | null>(null);
  async function share() {
    const url = `${window.location.origin}/${slug}/p/${productId}`;
    if (typeof navigator.share === "function") {
      try {
        await navigator.share({ title: name, url });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === "AbortError") return;
      }
    }
    await navigator.clipboard.writeText(url);
    setNote("Link copied");
    window.setTimeout(() => setNote(null), 2500);
  }
  return (
    <>
      <button type="button" aria-label="Share this product" onClick={() => void share()} className="absolute bottom-3 right-3 z-10 grid h-11 w-11 place-items-center rounded-full border border-white bg-transparent text-white">
        <svg viewBox="0 0 24 24" className="h-5 w-5" fill="none" stroke="currentColor" strokeWidth="1.6" aria-hidden>
          <circle cx="18" cy="5" r="3" />
          <circle cx="6" cy="12" r="3" />
          <circle cx="18" cy="19" r="3" />
          <path d="M8.6 13.5 15.4 17.5M15.4 6.5 8.6 10.5" />
        </svg>
      </button>
      {note ? <p role="status" className="absolute bottom-16 right-3 z-10 rounded-full bg-black/70 px-3 py-1 text-xs text-white">{note}</p> : null}
    </>
  );
}

function IntakeFieldControl({
  field,
  value,
  onChange,
}: {
  field: ServiceIntakeFieldDef;
  value: string | number | boolean | string[] | undefined;
  onChange: (next: string | number | boolean | string[]) => void;
}) {
  if (field.type === "boolean") {
    return (
      <fieldset className="space-y-1 text-sm">
        <legend className="font-medium">
          {field.label}
          {field.required ? " *" : ""}
        </legend>
        <div className="flex gap-2">
          {[
            { label: "Yes", val: true },
            { label: "No", val: false },
          ].map((option) => (
            <button
              key={option.label}
              type="button"
              onClick={() => onChange(option.val)}
              className={`rounded-full border px-4 py-1.5 text-sm ${
                value === option.val ? "border-ink bg-ink text-canvas" : "border-line"
              }`}
            >
              {option.label}
            </button>
          ))}
        </div>
      </fieldset>
    );
  }
  if (field.type === "select") {
    return (
      <label className="block text-sm">
        <span className="font-medium">
          {field.label}
          {field.required ? " *" : ""}
        </span>
        <select
          className="mt-1 w-full rounded-lg border border-line bg-white px-3 py-2 text-ink"
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
        >
          <option value="">Select an option</option>
          {(field.options ?? []).map((opt) => (
            <option key={opt} value={opt}>
              {opt}
            </option>
          ))}
        </select>
      </label>
    );
  }
  if (field.type === "multi-select") {
    const selected = Array.isArray(value) ? value : [];
    return (
      <fieldset className="space-y-1.5 text-sm">
        <legend className="font-medium">
          {field.label}
          {field.required ? " *" : ""}
        </legend>
        <div className="flex flex-wrap gap-2">
          {(field.options ?? []).map((opt) => {
            const active = selected.includes(opt);
            return (
              <label
                key={opt}
                className={`flex cursor-pointer items-center gap-1.5 rounded-full border px-3 py-1 text-xs ${
                  active ? "border-ink bg-ink text-canvas" : "border-line"
                }`}
              >
                <input
                  type="checkbox"
                  className="sr-only"
                  checked={active}
                  onChange={(event) =>
                    onChange(
                      event.target.checked
                        ? [...selected, opt]
                        : selected.filter((item) => item !== opt),
                    )
                  }
                />
                {opt}
              </label>
            );
          })}
        </div>
      </fieldset>
    );
  }
  if (field.type === "multiline") {
    return (
      <label className="block text-sm">
        <span className="font-medium">
          {field.label}
          {field.required ? " *" : ""}
        </span>
        <textarea
          className="mt-1 w-full rounded-lg border border-line px-3 py-2"
          rows={3}
          placeholder={field.placeholder}
          value={typeof value === "string" ? value : ""}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    );
  }
  if (field.type === "number") {
    return (
      <label className="block text-sm">
        <span className="font-medium">
          {field.label}
          {field.required ? " *" : ""}
        </span>
        <input
          type="number"
          className="mt-1 w-full rounded-lg border border-line px-3 py-2"
          placeholder={field.placeholder}
          value={value == null ? "" : String(value)}
          onChange={(event) => onChange(event.target.value)}
        />
      </label>
    );
  }
  return (
    <label className="block text-sm">
      <span className="font-medium">
        {field.label}
        {field.required ? " *" : ""}
      </span>
      <input
        type="text"
        className="mt-1 w-full rounded-lg border border-line px-3 py-2"
        placeholder={field.placeholder}
        value={typeof value === "string" ? value : ""}
        onChange={(event) => onChange(event.target.value)}
      />
    </label>
  );
}

export function ServiceBookingFlow({ product }: { product: Product }) {
  const { data } = useStore();
  const configuredFields =
    product.serviceMeta?.intakeFields && product.serviceMeta.intakeFields.length > 0
      ? [...product.serviceMeta.intakeFields].sort((a, b) => a.order - b.order)
      : defaultServiceIntakeFields(data.settings.industry);

  const [step, setStep] = useState<1 | 2 | 3>(1);
  const [intakeAnswers, setIntakeAnswers] = useState<Record<string, string | number | boolean | string[]>>({});
  const [preferredDate, setPreferredDate] = useState("");
  const [preferredTime, setPreferredTime] = useState("");
  const [fullName, setFullName] = useState("");
  const [phone, setPhone] = useState("");
  const [email, setEmail] = useState("");
  const [specialRequests, setSpecialRequests] = useState("");
  const [status, setStatus] = useState<"idle" | "sending" | "sent" | "error">("idle");
  const [bookingRef, setBookingRef] = useState<string | null>(null);
  const [error, setError] = useState("");
  const inFlightRef = useRef(false);
  const idempotencyKeyRef = useRef<string>("");

  function ensureIdempotencyKey() {
    if (!idempotencyKeyRef.current) {
      idempotencyKeyRef.current =
        typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
          ? crypto.randomUUID()
          : `${Date.now()}-${Math.random().toString(36).slice(2, 10)}`;
    }
    return idempotencyKeyRef.current;
  }

  function nextFromStep1() {
    const missing = validateServiceIntakeAnswers(configuredFields, intakeAnswers);
    if (missing) {
      setError(missing);
      return;
    }
    setError("");
    setStep(2);
  }

  function nextFromStep2() {
    if (!preferredDate) {
      setError("Choose a preferred date");
      return;
    }
    if (!preferredTime) {
      setError("Choose a preferred time");
      return;
    }
    setError("");
    setStep(3);
  }

  async function submit(event: React.FormEvent) {
    event.preventDefault();
    if (inFlightRef.current || status === "sending" || status === "sent") return;
    if (!fullName.trim()) {
      setError("Enter your full name");
      return;
    }
    if (!phone.trim()) {
      setError("Enter your phone number");
      return;
    }
    if (!email.trim() || !email.includes("@")) {
      setError("Enter a valid email address");
      return;
    }
    inFlightRef.current = true;
    setStatus("sending");
    setError("");
    try {
      const response = await fetch("/api/bookings", {
        method: "POST",
        headers: { "content-type": "application/json" },
        body: JSON.stringify({
          storeSlug: data.settings.slug,
          serviceId: product.id,
          preferredDate,
          preferredTime,
          fullName: fullName.trim(),
          phone: phone.trim(),
          email: email.trim(),
          specialRequests: specialRequests.trim(),
          intakeAnswers,
          idempotencyKey: ensureIdempotencyKey(),
        }),
      });
      const json = (await response.json().catch(() => null)) as { orderNumber?: string; error?: string } | null;
      if (!response.ok) {
        setStatus("error");
        setError(json?.error || "Your booking request could not be submitted.");
        inFlightRef.current = false;
        return;
      }
      setBookingRef(json?.orderNumber ?? null);
      setStatus("sent");
    } catch {
      setStatus("error");
      setError("Your booking request could not be submitted.");
      inFlightRef.current = false;
    }
  }

  if (status === "sent") {
    return (
      <div className="rounded-xl border border-line bg-canvas p-4 text-sm leading-6">
        <p className="font-medium">Booking request sent</p>
        {bookingRef ? <p className="mt-1">Reference: {bookingRef}</p> : null}
        <p className="mt-1 text-muted">
          Your request for {preferredDate} at {preferredTime} is pending confirmation from the store. We have sent a summary to {email}.
        </p>
      </div>
    );
  }

  return (
    <form onSubmit={(event) => void submit(event)} className="space-y-4">
      <h2 className="text-lg font-semibold text-ink">Book service</h2>

      <div className="flex items-center justify-between text-xs text-muted">
        <span className="font-medium text-ink">Step {step} of 3</span>
        <span>
          {step === 1 ? "Service details" : step === 2 ? "Preferred date & time" : "Your details"}
        </span>
      </div>

      {step === 1 ? (
        <div className="space-y-3">
          {configuredFields.map((field) => (
            <IntakeFieldControl
              key={field.id}
              field={field}
              value={intakeAnswers[field.key]}
              onChange={(next) =>
                setIntakeAnswers((current) => ({ ...current, [field.key]: next }))
              }
            />
          ))}
          {error ? <p className="text-sm text-sale">{error}</p> : null}
          <button
            type="button"
            onClick={nextFromStep1}
            className="w-full rounded-full bg-ink py-3.5 text-sm font-medium text-canvas"
          >
            Continue
          </button>
        </div>
      ) : null}

      {step === 2 ? (
        <div className="space-y-3">
          <div className="grid grid-cols-2 gap-3">
            <label className="block min-w-0 text-sm">
              <span className="font-medium">Preferred date *</span>
              <input
                type="date"
                className="mt-1 w-full min-w-0 rounded-lg border border-line px-3 py-2"
                value={preferredDate}
                onChange={(event) => setPreferredDate(event.target.value)}
              />
            </label>
            <label className="block min-w-0 text-sm">
              <span className="font-medium">Preferred time *</span>
              <input
                type="time"
                className="mt-1 w-full min-w-0 rounded-lg border border-line px-3 py-2"
                value={preferredTime}
                onChange={(event) => setPreferredTime(event.target.value)}
              />
            </label>
          </div>
          {error ? <p className="text-sm text-sale">{error}</p> : null}
          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => {
                setError("");
                setStep(1);
              }}
              className="rounded-full border border-line px-5 py-3.5 text-sm"
            >
              Back
            </button>
            <button
              type="button"
              onClick={nextFromStep2}
              className="flex-1 rounded-full bg-ink py-3.5 text-sm font-medium text-canvas"
            >
              Continue
            </button>
          </div>
        </div>
      ) : null}

      {step === 3 ? (
        <div className="space-y-3">
          <label className="block text-sm">
            <span className="font-medium">Name *</span>
            <input
              type="text"
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={fullName}
              onChange={(event) => setFullName(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Phone *</span>
            <input
              type="tel"
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={phone}
              onChange={(event) => setPhone(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Email *</span>
            <input
              type="email"
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              value={email}
              onChange={(event) => setEmail(event.target.value)}
            />
          </label>
          <label className="block text-sm">
            <span className="font-medium">Special requests</span>
            <textarea
              className="mt-1 w-full rounded-lg border border-line px-3 py-2"
              rows={3}
              value={specialRequests}
              onChange={(event) => setSpecialRequests(event.target.value)}
            />
          </label>
          {error ? <p className="text-sm text-sale">{error}</p> : null}
          <div className="flex gap-2">
            <button
              type="button"
              disabled={status === "sending"}
              onClick={() => {
                setError("");
                setStep(2);
              }}
              className="rounded-full border border-line px-5 py-3.5 text-sm disabled:opacity-50"
            >
              Back
            </button>
            <button
              type="submit"
              disabled={status === "sending"}
              className="flex-1 rounded-full bg-ink py-3.5 text-sm font-medium text-canvas disabled:opacity-50"
            >
              {status === "sending" ? "Booking…" : "Book service"}
            </button>
          </div>
        </div>
      ) : null}
    </form>

  );
}

// function ProductSheet({ productId }: { productId: string }) {
//   const store = useStore();
//   const product = store.data.products.find((item) => item.id === productId);
//   const [size, setSize] = useState<string | null>(null);
//   const [color, setColor] = useState<string | null>(product?.colors[0]?.name ?? null);
//   const [imageIndex, setImageIndex] = useState(0);
//   const [sizeError, setSizeError] = useState(false);
//   const [stockError, setStockError] = useState<string | null>(null);
//   const swipeStart = useRef<number | null>(null);
//   const saved = product ? store.favourites.includes(product.id) : false;

//   useEffect(() => {
//     setSize(null);
//     setColor(product?.colors[0]?.name ?? null);
//     setImageIndex(0);
//     setSizeError(false);
//     setStockError(null);
//   }, [productId, product?.colors]);

//   useEffect(() => {
//     setImageIndex(0);
//   }, [color, productId]);

//   if (!product) {
//     return (
//       <div className="p-6">
//         <BackLink onClick={store.back} />
//         <p className="mt-6">This product is no longer available.</p>
//       </div>
//     );
//   }

//   const selectedColor = product.colors.find((entry) => entry.name === color) ?? product.colors[0];
//   const images = product.images.filter((image) => !selectedColor || image.colorId === selectedColor.id || image.colorId == null);
//   const gallery = images.length > 0 ? images : product.images;
//   const activeImage = gallery[Math.min(imageIndex, Math.max(gallery.length - 1, 0))];

//   function swipeTo(event: ReactPointerEvent<HTMLDivElement>) {
//     const start = swipeStart.current;
//     swipeStart.current = null;
//     if (start == null || gallery.length < 2) return;
//     const delta = event.clientX - start;
//     if (Math.abs(delta) < 40) return;
//     setImageIndex((current) => Math.min(gallery.length - 1, Math.max(0, current + (delta < 0 ? 1 : -1))));
//   }

//   function add() {
//     if (product && product.sizes.length > 0 && !size) {
//       setSizeError(true);
//       return;
//     }
//     if (!product) return;
//     const available = selectionQuantity(product, color, size);
//     const key = `${product.id}|${size ?? ""}|${color ?? ""}`;
//     const inBag = store.bag.find((line) => line.key === key)?.quantity ?? 0;
//     if (available == null || available - inBag < 1) {
//       setStockError(available && available > 0 ? `Only ${available} available in that size and colour.` : "That size and colour is sold out.");
//       return;
//     }
//     setStockError(null);
//     store.addToBag({ productId: product.id, size, color });
//   }

//   return (
//     <div className="flex h-full min-h-0 flex-col md:grid md:grid-cols-2">
//   <div
//     className="relative hidden touch-pan-y bg-canvas md:flex md:h-full md:min-h-0 md:items-center md:justify-center md:overflow-hidden md:p-10"
//     onPointerDown={(event) => {
//       swipeStart.current = event.clientX;
//     }}
//     onPointerUp={swipeTo}
//   >
//     {activeImage ? (
//       <MediaImage src={activeImage.image} alt={activeImage.alt || product.name} className="max-h-[72vh] w-auto max-w-full object-contain" />
//     ) : null}
//     <ShareProduct slug={store.data.settings.slug} productId={product.id} name={product.name} />
//   </div>
//   <div className="min-h-0 flex-1 overflow-y-auto md:h-full">
//     <div className="px-5 pt-5">
//       <BackLink onClick={store.back} />
//       <h2 className="mt-4 text-2xl font-medium">{product.name}</h2>
//       <p className="text-muted">{product.subtitle}</p>
//       <ProductPrice product={product} member={Boolean(store.member)} tone="sheet" />
//       {product.badge === "Highly Rated" ? (
//         <p className="mt-3 inline-flex rounded-full border border-line px-3 py-1 text-sm">Highly Rated</p>
//       ) : null}
//     </div>
//     <div
//       className="relative mt-4 touch-pan-y bg-canvas md:hidden"
//       onPointerDown={(event) => {
//         swipeStart.current = event.clientX;
//       }}
//       onPointerUp={swipeTo}
//     >
//       {activeImage ? <MediaImage src={activeImage.image} alt={activeImage.alt || product.name} className="aspect-square w-full object-contain" /> : null}
//       <ShareProduct slug={store.data.settings.slug} productId={product.id} name={product.name} />
//     </div>
//     {gallery.length > 1 ? (
//       <div className="scrollbar-none-sm flex gap-2 overflow-x-auto px-5 py-3">
//         {gallery.map((image, index) => (
//           <button
//             key={image.id}
//             type="button"
//             aria-label={`Show image ${index + 1}`}
//             aria-pressed={index === imageIndex}
//             onClick={() => setImageIndex(index)}
//             className="shrink-0"
//           >
//             <MediaImage src={image.image} alt="" className={`h-16 w-16 object-cover ${index === imageIndex ? "border-2 border-ink" : "border border-line"}`} />
//           </button>
//         ))}
//       </div>
//     ) : null}
//     {product.colors.length > 0 ? (
//       <div className="flex gap-2 px-5 pt-2">
//         {product.colors.map((entry) => (
//           <button
//             key={entry.id}
//             type="button"
//             aria-label={entry.name}
//             onClick={() => {
//               setColor(entry.name);
//               setStockError(null);
//               if (size && product && variantQuantity(product.stock, entry.name, size) < 1) setSize(null);
//             }}
//             className={`h-8 w-8 rounded-full border ${color === entry.name ? "border-ink" : "border-line"}`}
//             style={{ background: entry.hex }}
//           />
//         ))}
//       </div>
//     ) : null}
//     {product.listingKind === "service" ? null : (
//     <div className="px-5 pt-5">
//       <div className="flex items-center justify-between gap-3">
//         {product.sizes.length > 0 ? <p className="text-base font-medium">Select Size</p> : <span />}
//         <button type="button" className="ml-auto text-base font-medium text-link-600" onClick={() => store.push({ type: "enquire", productId: product.id })}>
//           Enquire
//         </button>
//       </div>
//       {product.sizes.length > 0 ? (
//         <div>
//           <div className="mt-3 grid grid-cols-2 gap-2">
//             {sortSizes(product.sizes).map((entry) => {
//               const colourName = (selectedColor?.name ?? color ?? "").trim().toLowerCase();
//               const offered = product.stock.find(
//                 (row) => row.colorName.trim().toLowerCase() === colourName && row.sizeLabel.trim().toLowerCase() === entry.label.trim().toLowerCase(),
//               );
//               if (offered?.hidden) return null;
//               const available = variantQuantity(product.stock, selectedColor?.name ?? color, entry.label);
//               return (
//                 <button
//                   key={entry.id}
//                   type="button"
//                   disabled={available < 1}
//                   onClick={() => {
//                     setSize(entry.label);
//                     setSizeError(false);
//                     setStockError(null);
//                   }}
//                   className={`rounded-md border px-2 py-3 text-sm ${size === entry.label ? "border-ink bg-ink text-canvas" : "border-line"} disabled:text-muted disabled:line-through`}
//                 >
//                   <span className="block">{available < 1 ? `${entry.label} · Sold out` : entry.label}</span>
//                   {available >= 1 && available <= 3 ? <span className="mt-1 block text-xs font-medium text-sale">{available} left</span> : null}
//                 </button>
//               );
//             })}
//           </div>
//           {sizeError ? <p className="mt-2 text-sm text-sale">Select a size</p> : null}
//           {stockError ? <p className="mt-2 text-sm text-sale">{stockError}</p> : null}
//         </div>
//       ) : null}
//     </div>
//     )}
//     <ProductDescription product={product} />
//     <LocationAccordion product={product} />
//     <div className="px-5 pt-4">
//       {product.listingKind === "service" ? (
//         <ServiceBookingFlow product={product} />
//       ) : (
//         <>
//           <button type="button" onClick={add} className="w-full rounded-full bg-ink py-3.5 text-canvas">
//             Add to Bag
//           </button>
//           <DeliveryEstimate
//             config={product.sourceShop.deliveryEstimateConfig ?? store.data.settings.deliveryEstimateConfig}
//             variant="product"
//             className="mt-2.5 justify-center"
//           />
//         </>
//       )}
//       <button type="button" onClick={() => store.toggleFavourite(product.id)} className="mt-3 flex w-full items-center justify-center gap-2 rounded-full border border-line py-3 text-sm">
//         <IconHeart filled={saved} />
//         {saved ? "Saved to Favourites" : "Favourite"}
//       </button>
//     </div>
//     {/* <details className="group mx-5 mt-4 border-t border-line">
//       <summary className="flex cursor-pointer list-none items-center justify-between py-4 font-medium">
//         Delivery and returns
//         <IconChevron className="transition group-open:rotate-180" />
//       </summary>
//       <p className="pb-4 text-sm leading-6 text-muted">{product.deliveryReturns}</p>
//     </details> */}
//     <Footer settings={store.data.settings} items={store.data.footer} />
//   </div>
// </div>
//   );
// }

// function AddedSheet({ productId, size, color }: { productId: string; size: string | null; color: string | null }) {
//   const { data, back, push } = useStore();
//   const product = data.products.find((item) => item.id === productId);
//   return (
//     <div className="p-6">
//       <BackLink onClick={back} />
//       <h2 className="mt-6 text-2xl font-medium">Added to Bag</h2>
//       <p className="mt-3 text-sm">{product?.name}</p>
//       <p className="text-sm text-muted">{[color, size].filter(Boolean).join(" · ")}</p>
//       <button type="button" onClick={() => push({ type: "bag" })} className="mt-6 w-full rounded-full bg-ink py-3.5 text-canvas">
//         View Bag
//       </button>
//     </div>
//   );
// }

// function BagSheet({ review = false }: { review?: boolean }) {
//   const store = useStore();
//   const signedIn = Boolean(store.member);
//   const subtotal = store.bag.reduce((sum, line) => {
//     const product = store.data.products.find((item) => item.id === line.productId);
//     return sum + (product ? unitPriceCents(product, signedIn) * line.quantity : 0);
//   }, 0);
//   const currency = store.data.settings.currency === "GBP" ? "GBP" : "KES";
//   const vatInclusive = Boolean(store.data.settings.vatInclusiveLabel);
//   return (
//     <div className="flex min-h-full flex-col">
//       <div className="px-5 pt-5 text-center">
//         <div className="text-left"><BackLink onClick={store.back} /></div>
//         <h2 className="mt-4 text-3xl font-medium">Bag</h2>
//         <p className="mt-1 text-sm text-muted">
//           {store.bagCount} {store.bagCount === 1 ? "item" : "items"} | {formatMoney(subtotal, currency)}
//           {vatInclusive ? " · VAT inclusive" : ""}
//         </p>
//       </div>
//       {store.bag.length === 0 ? (
//         <div className="px-6 py-16 text-center">
//           <p>Your bag is empty.</p>
//           <button type="button" onClick={store.back} className="mt-4 text-sm underline underline-offset-4">Continue shopping</button>
//         </div>
//       ) : (
//         <>
//           <div className="mx-5 mt-4 rounded-md border border-line p-4 text-sm leading-6">
//             {bagDeliveryDurationNote({
//               fastestDeliveryDays: store.data.fulfillmentOptions.fastestDeliveryDays ?? null,
//               deliveryEnabled: store.data.fulfillmentOptions.delivery,
//               country: store.data.settings.country,
//               timezone: store.data.settings.timezone,
//               deliveryProviders: store.data.fulfillmentOptions.deliveryProviders,
//               deliveryEstimateConfig: store.data.settings.deliveryEstimateConfig ?? null,
//             })}
//           </div>
//           <ul className="mt-4 space-y-5 px-5">
//             {store.bag.map((line) => {
//               const product = store.data.products.find((item) => item.id === line.productId);
//               return (
//                 <li key={line.key} className="flex gap-3 border-t border-line pt-4">
//                   <div className="h-28 w-28 shrink-0 bg-canvas">
//                     {product?.images[0] ? <MediaImage src={product.images[0].image} alt="" className="h-full w-full object-cover" /> : null}
//                   </div>
//                   <div className="min-w-0 flex-1 text-sm">
//                     {product ? <ProductPrice product={product} member={signedIn} /> : <p className="font-medium">Unavailable</p>}
//                     <p className="mt-1">{product?.name ?? "This item is no longer sold"}</p>
//                     <p className="text-muted">{product?.subtitle}</p>
//                     <p className="text-muted">{[line.color, line.size].filter(Boolean).join(" · ")}</p>
//                     <div className="mt-3 flex items-center gap-3">
//                       <button type="button" aria-label="Decrease quantity" className="h-8 w-8 rounded-full border border-line" onClick={() => store.setQty(line.key, line.quantity - 1)}>-</button>
//                       <span>{line.quantity}</span>
//                       <button
//                         type="button"
//                         aria-label="Increase quantity"
//                         className="h-8 w-8 rounded-full border border-line disabled:text-muted"
//                         disabled={product ? line.quantity >= Math.min(10, variantQuantity(product.stock, line.color, line.size)) : false}
//                         onClick={() => store.setQty(line.key, line.quantity + 1)}
//                       >
//                         +
//                       </button>
//                       <button type="button" className="ml-auto underline underline-offset-4" onClick={() => store.removeLine(line.key)}>Remove</button>
//                     </div>
//                   </div>
//                 </li>
//               );
//             })}
//           </ul>
//           {review ? null : (
//             <div className="sticky bottom-0 mt-auto bg-white p-5">
//               <button type="button" onClick={() => store.push({ type: "checkout" })} className="w-full rounded-full bg-ink py-3.5 text-canvas">
//                 Go to Checkout
//               </button>
//             </div>
//           )}
//         </>
//       )}
//     </div>
//   );
// }

function SuccessSheet({ receipt }: { receipt: OrderReceipt }) {
  const { back, data } = useStore();
  const currency = receipt.currency ?? (data.settings.currency === "GBP" ? "GBP" : "KES");
  const estimateText =
    receipt.deliveryEstimateLabel ||
    (receipt.deliveryEstimateMinDate || receipt.deliveryEstimateMaxDate
      ? formatEstimateDateRange(receipt.deliveryEstimateMinDate ?? "", receipt.deliveryEstimateMaxDate ?? "")
      : "");
  return (
    <div>
      <div className="px-5 pt-5">
        <BackLink onClick={back} label="Back to shop" />
        <h2 className="mt-6 text-3xl font-medium">Order placed successfully</h2>
        <p className="mt-2 text-sm text-muted">Order {receipt.orderNumber}</p>
        <p className="mt-4 text-sm leading-6">
          {receipt.fullName}<br />
          {receipt.email}<br />
          {receipt.fulfillment === "pickup" ? (
            <>Store pickup: {receipt.pickupPointAddress || receipt.pickupAddress}</>
          ) : receipt.fulfillment === "mtaani" ? (
            <>
              Pickup Mtaani: {receipt.pickupPointName || "Collection point"}
              {receipt.pickupPointAddress ? <><br />{receipt.pickupPointAddress}</> : null}
            </>
          ) : (
            <>
              {receipt.deliveryProviderName ? <>Provider: {receipt.deliveryProviderName}<br /></> : null}
              {[receipt.area, receipt.street].filter(Boolean).join(", ")}
              {receipt.deliveryBuilding ? <><br />{receipt.deliveryBuilding}</> : null}
              {receipt.deliveryInstructions ? <><br />{receipt.deliveryInstructions}</> : null}
            </>
          )}
        </p>
        {estimateText && receipt.fulfillment !== "pickup" ? (
          <p className="mt-2 text-xs text-muted">
            {receipt.fulfillment === "mtaani" ? "Estimated availability" : "Estimated delivery"}: {estimateText}
            {receipt.deliveryZone ? ` (${receipt.deliveryZone})` : ""}
          </p>
        ) : null}
        {receipt.mpesaReceipt ? <p className="mt-2 text-sm">M-Pesa receipt {receipt.mpesaReceipt}</p> : null}
      </div>
      <ul className="mt-6 space-y-3 px-5 text-sm">
        {receipt.items.map((item, index) => (
          <li key={`${item.name}-${index}`} className="flex justify-between gap-3">
            <span>{item.name} × {item.quantity}</span>
            <span>{formatMoney(item.unitPriceCents * item.quantity, currency)}</span>
          </li>
        ))}
      </ul>
      <div className="mt-4 space-y-1 px-5 text-sm">
        <p className="flex justify-between text-muted">
          <span>
            {receipt.fulfillment === "pickup"
              ? "Store pickup"
              : receipt.fulfillment === "mtaani"
                ? "Pickup Mtaani fee"
                : "Delivery"}
          </span>
          <span>{receipt.deliveryFeeCents === 0 ? "Free" : formatMoney(receipt.deliveryFeeCents, currency)}</span>
        </p>
        <p className="flex justify-between text-base font-medium">
          <span>
            Total{receipt.vatInclusiveLabel ? <span className="ml-2 text-xs font-normal text-muted">VAT inclusive</span> : null}
          </span>
          <span>{formatMoney(receipt.totalCents, currency)}</span>
        </p>
      </div>
      <InstallPrompt receipt={receipt} />
    </div>
  );
}

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice: Promise<{ outcome: "accepted" | "dismissed" }>;
};

function installEvent() {
  return (window as Window & { deferredInstall?: InstallPromptEvent }).deferredInstall ?? null;
}

function InstallPrompt({ receipt }: { receipt: OrderReceipt }) {
  const [installed, setInstalled] = useState(false);
  const [tip, setTip] = useState(false);
  const [pending, setPending] = useState(false);
  const [note, setNote] = useState<string | null>(null);
  useEffect(() => {
    const standalone = window.matchMedia("(display-mode: standalone)").matches || ("standalone" in navigator && Boolean((navigator as Navigator & { standalone?: boolean }).standalone));
    setInstalled(standalone);
    function onInstalled() {
      (window as Window & { deferredInstall?: InstallPromptEvent }).deferredInstall = undefined;
      setInstalled(true);
    }
    window.addEventListener("appinstalled", onInstalled);
    if ("serviceWorker" in navigator) void navigator.serviceWorker.register("/sw.js").catch(() => undefined);
    return () => window.removeEventListener("appinstalled", onInstalled);
  }, []);
  if (installed) return null;
  async function install() {
    if (pending) return;
    setPending(true);
    setNote(null);
    const prompt = installEvent();
    if (!prompt) {
      setNote("Open the browser menu and choose Install app or Create shortcut.");
      setPending(false);
      return;
    }
    try {
      (window as Window & { deferredInstall?: InstallPromptEvent }).deferredInstall = undefined;
      await prompt.prompt();
      const choice = await prompt.userChoice;
      if (choice.outcome !== "accepted") return;
      const registration = await navigator.serviceWorker.register("/sw.js");
      const permission = await Notification.requestPermission();
      if (permission === "granted" && process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY) {
        const subscription = await registration.pushManager.subscribe({
          userVisibleOnly: true,
          applicationServerKey: urlBase64ToUint8Array(process.env.NEXT_PUBLIC_VAPID_PUBLIC_KEY),
        });
        await fetch("/api/orders/notify", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderNumber: receipt.orderNumber, email: receipt.email, subscription }),
        });
      }
      setNote(permission === "denied" ? "Updates are not sent if permission is denied." : "The shop was added to your home screen.");
    } catch {
      setNote("The app could not be installed from this browser.");
    } finally {
      setPending(false);
    }
  }
  return (
    <div className="mt-6 px-5 pb-6 text-center">
      <button type="button" disabled={pending} className="rounded-full bg-ink px-5 py-3 text-canvas disabled:opacity-60" onClick={() => void install()}>Install</button>
      <p className="mt-3 text-sm leading-6">
        Install the app on your home screen and turn on notifications to receive updates of your order.{" "}
        <button type="button" className="underline" onClick={() => setTip((value) => !value)}>Installation info</button>
      </p>
      {tip ? <p className="mt-2 text-sm text-muted">On iPhone, notifications work after the shop is added to the Home Screen. Updates are not sent if permission is denied.</p> : null}
      {note ? <p className="mt-2 text-sm">{note}</p> : null}
    </div>
  );
}

function urlBase64ToUint8Array(base64String: string) {
  const padding = "=".repeat((4 - (base64String.length % 4)) % 4);
  const base64 = (base64String + padding).replace(/-/g, "+").replace(/_/g, "/");
  const raw = window.atob(base64);
  return Uint8Array.from(raw, (char) => char.charCodeAt(0));
}

function OrdersSheet() {
  const { knownOrders, back } = useStore();
  const [orderNumber, setOrderNumber] = useState("");
  const [email, setEmail] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [found, setFound] = useState<OrderReceipt | null>(null);
  const [saved, setSaved] = useState<OrderReceipt[]>([]);
  const [looking, setLooking] = useState(false);
  const foundRef = useRef(found);
  foundRef.current = found;

  useEffect(() => {
    let cancelled = false;
    async function load() {
      const receipts: OrderReceipt[] = [];
      for (const order of knownOrders) {
        const response = await fetch("/api/orders/lookup", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ orderNumber: order.orderNumber, email: order.email }),
        });
        if (response.ok) receipts.push((await response.json()) as OrderReceipt);
      }
      if (!cancelled) setSaved(receipts);
      const current = foundRef.current;
      if (!current) return;
      const response = await fetch("/api/orders/lookup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ orderNumber: current.orderNumber, email: current.email }),
      });
      if (response.ok && !cancelled) setFound((await response.json()) as OrderReceipt);
    }
    void load();
    const timer = window.setInterval(() => void load(), 10_000);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, [found?.email, found?.orderNumber, knownOrders]);

  async function lookup() {
    if (looking) return;
    setLooking(true);
    setError(null);
    setFound(null);
    const response = await fetch("/api/orders/lookup", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ orderNumber, email }),
    });
    const json = await response.json();
    if (!response.ok) {
      setError(json.error || "No order found");
      setLooking(false);
      return;
    }
    setFound(json as OrderReceipt);
    setLooking(false);
  }

  return (
    <div className="px-5 py-5">
      <BackLink onClick={back} />
      <h2 className="mt-6 text-3xl font-medium">Orders</h2>
      <form
        className="mt-5 space-y-3"
        onSubmit={(event) => {
          event.preventDefault();
          void lookup();
        }}
      >
        <input value={orderNumber} onChange={(event) => setOrderNumber(event.target.value)} placeholder="Order number" className="w-full rounded-xl border border-line px-3 py-3 text-sm" />
        <input value={email} onChange={(event) => setEmail(event.target.value)} placeholder="Email address" type="email" className="w-full rounded-xl border border-line px-3 py-3 text-sm" />
        <button type="submit" disabled={looking} className="w-full rounded-full bg-ink py-3 text-sm text-canvas disabled:opacity-60">Look up order</button>
      </form>
      {error ? <p className="mt-3 text-sm text-sale">{error}</p> : null}
      <div className="mt-6 space-y-4">
        {found ? <ReceiptSummary receipt={found} /> : null}
        {saved.map((receipt) => (
          <ReceiptSummary key={receipt.orderId} receipt={receipt} />
        ))}
        {saved.length === 0 && !found ? <p className="text-sm text-muted">Orders placed on this browser show up here. You can also look one up with the order number and email.</p> : null}
      </div>
    </div>
  );
}

function ReceiptSummary({ receipt }: { receipt: OrderReceipt }) {
  const { data } = useStore();
  const currency = data.settings.currency === "GBP" ? "GBP" : "KES";
  const key = `nn-order-seen:${receipt.orderId}`;
  const [unseen, setUnseen] = useState(false);
  useEffect(() => {
    const seen = window.localStorage.getItem(key);
    if (!seen) {
      window.localStorage.setItem(key, receipt.status);
      setUnseen(false);
      return;
    }
    setUnseen(seen !== receipt.status);
  }, [key, receipt.status]);
  return (
    <article className="rounded-xl border border-line p-4 text-sm">
      <button
        type="button"
        className="flex w-full items-center justify-between text-left"
        onClick={() => {
          window.localStorage.setItem(key, receipt.status);
          setUnseen(false);
        }}
      >
        <span className="font-medium">{receipt.orderNumber}</span>
        {unseen ? <span className="h-2 w-2 rounded-full bg-sale" aria-label="Status changed" /> : null}
      </button>
      <p className="text-muted">{orderStatusLabel(receipt.status)}</p>
      {receipt.deliveryProviderName ? (
        <p className="mt-1 text-xs text-muted">Provider: {receipt.deliveryProviderName}</p>
      ) : null}
      {receipt.fulfillment === "mtaani" && receipt.pickupPointName ? (
        <p className="mt-1 text-xs text-muted">
          Pickup Mtaani: {receipt.pickupPointName}
          {receipt.pickupPointAddress ? ` · ${receipt.pickupPointAddress}` : ""}
        </p>
      ) : null}
      {receipt.fulfillment !== "pickup" &&
      (receipt.deliveryEstimateLabel || receipt.deliveryEstimateMinDate || receipt.deliveryEstimateMaxDate) ? (
        <p className="mt-1 text-xs text-muted">
          {receipt.fulfillment === "mtaani" ? "Estimated availability" : "Estimated delivery"}:{" "}
          {receipt.deliveryEstimateLabel ||
            formatEstimateDateRange(receipt.deliveryEstimateMinDate ?? "", receipt.deliveryEstimateMaxDate ?? "")}
        </p>
      ) : null}
      <p className="mt-2">
        {formatMoney(receipt.totalCents, currency)}
        {receipt.vatInclusiveLabel ? <span className="ml-2 text-xs text-muted">VAT inclusive</span> : null}
      </p>
      <ul className="mt-2 space-y-1 text-muted">
        {receipt.items.map((item, index) => (
          <li key={`${item.name}-${index}`}>{item.name} × {item.quantity}</li>
        ))}
      </ul>
    </article>
  );
}

function FavouritesSheet() {
  const { data, favourites, back, push, member } = useStore();
  const products = favourites
    .map((id) => data.products.find((product) => product.id === id))
    .filter((product): product is Product => Boolean(product));
  return (
    <div className="px-5 py-5">
      <BackLink onClick={back} />
      <h2 className="mt-6 text-3xl font-medium">Favourites</h2>
      {products.length === 0 ? <p className="mt-6 text-sm text-muted">Found something you would like to purchase?</p> : null}
      <div className="mt-6 grid grid-cols-2 gap-3">
        {products.map((product) => (
          <button key={product.id} type="button" className="text-left" onClick={() => push({ type: "product", productId: product.id })}>
            <div className="aspect-square bg-canvas">
              {product.images[0] ? <MediaImage src={product.images[0].image} alt="" className="h-full w-full object-cover" /> : null}
            </div>
            <p className="mt-2 text-sm font-medium">{product.name}</p>
            <ProductPrice product={product} member={Boolean(member)} />
          </button>
        ))}
      </div>
    </div>
  );
}

function Check({ checked, label, onChange }: { checked: boolean; label: string; onChange: () => void }) {
  return (
    <label className="flex items-center gap-3 py-2 text-sm">
      <input type="checkbox" checked={checked} onChange={onChange} className="h-4 w-4 accent-black" />
      {label}
    </label>
  );
}

function FiltersSheet() {
  const store = useStore();
  const options = filterOptions(store.data.products, store.department, store.filters.category, Boolean(store.member));
  return (
    <div className="px-5 py-5">
      <BackLink onClick={store.back} />
      <div className="mt-4 flex items-center justify-between">
        <h2 className="text-2xl font-medium">Filters</h2>
        <button type="button" className="text-sm underline underline-offset-4" onClick={store.clearFilters}>Clear</button>
      </div>
      <FilterGroups options={options} />
    </div>
  );
}

function FilterChipSheet({ chip }: { chip: FilterChip }) {
  const store = useStore();
  const options = filterOptions(store.data.products, store.department, store.filters.category, Boolean(store.member));
  const titles: Record<FilterChip, string> = { gender: "Gender", kids: "Kids", price: "Shop By Price", sale: "Sale & Offers", size: "Size", color: "Colour", tag: "Tags" };
  return (
    <div className="px-5 py-5">
      <BackLink onClick={store.back} />
      <h2 className="mt-4 text-2xl font-medium">{titles[chip]}</h2>
      <div className="mt-3">
        <FilterGroups options={options} only={chip} />
      </div>
    </div>
  );
}

function FilterSection({
  label,
  expanded,
  onToggle,
  children,
}: {
  label: string;
  expanded: boolean;
  onToggle?: () => void;
  children: React.ReactNode;
}) {
  return (
    <fieldset>
      <legend className="mt-2 w-full">
        {onToggle ? (
          <button type="button" className="flex w-full items-center justify-between py-3 text-sm font-medium" aria-expanded={expanded} onClick={onToggle}>
            {label}
            <IconChevron className={expanded ? "rotate-180" : ""} />
          </button>
        ) : (
          <span className="block py-3 text-sm font-medium">{label}</span>
        )}
      </legend>
      {expanded ? children : null}
    </fieldset>
  );
}

function FilterGroups({
  options,
  only,
}: {
  options: ReturnType<typeof filterOptions>;
  only?: FilterChip;
}) {
  const store = useStore();
  const [open, setOpen] = useState<FilterChip | null>(only ?? null);
  const show = (key: FilterChip) => !only || only === key;
  function toggle(key: FilterChip) {
    if (only) return;
    setOpen((current) => (current === key ? null : key));
  }
  return (
    <div className="mt-2">
      {show("gender") && store.data.settings.industry === "apparel" ? (
        <FilterSection label="Gender" expanded={open === "gender"} onToggle={only ? undefined : () => toggle("gender")}>
          {options.genders.map((gender) => (
            <Check key={gender} checked={store.filters.genders.includes(gender)} label={gender[0].toUpperCase() + gender.slice(1)} onChange={() => store.toggleGender(gender)} />
          ))}
        </FilterSection>
      ) : null}
      {show("kids") && store.data.settings.industry === "apparel" ? (
        <FilterSection label="Kids" expanded={open === "kids"} onToggle={only ? undefined : () => toggle("kids")}>
          {options.kids ? <Check checked={store.filters.kids.includes("kids")} label="Kids" onChange={() => store.toggleKids("kids")} /> : null}
          {options.adults ? <Check checked={store.filters.kids.includes("adult")} label="Adult" onChange={() => store.toggleKids("adult")} /> : null}
        </FilterSection>
      ) : null}
      {show("price") ? (
        <FilterSection label="Shop By Price" expanded={open === "price"} onToggle={only ? undefined : () => toggle("price")}>
          {options.prices.map((band) => (
            <Check key={band} checked={store.filters.prices.includes(band)} label={PRICE_LABELS[band]} onChange={() => store.togglePrice(band)} />
          ))}
        </FilterSection>
      ) : null}
      {show("sale") && options.sale ? (
        <FilterSection label="Sale & Offers" expanded={open === "sale"} onToggle={only ? undefined : () => toggle("sale")}>
          <Check checked={store.filters.sale} label="Sale & Offers" onChange={store.toggleSale} />
        </FilterSection>
      ) : null}
      {show("size") ? (
        <FilterSection label="Size" expanded={open === "size"} onToggle={only ? undefined : () => toggle("size")}>
          {options.sizes.map((size) => (
            <Check key={size} checked={store.filters.sizes.includes(size)} label={size} onChange={() => store.toggleSize(size)} />
          ))}
        </FilterSection>
      ) : null}
      {show("color") ? (
        <FilterSection label="Colour" expanded={open === "color"} onToggle={only ? undefined : () => toggle("color")}>
          {options.colors.map((color) => (
            <Check key={color} checked={store.filters.colors.includes(color)} label={color} onChange={() => store.toggleColor(color)} />
          ))}
        </FilterSection>
      ) : null}
      {show("tag") && options.tags.length > 0 ? (
        <FilterSection label="Tags" expanded={open === "tag"} onToggle={only ? undefined : () => toggle("tag")}>
          {options.tags.map((tag) => (
            <Check key={tag} checked={store.filters.tags.some((selected) => selected.toLowerCase() === tag.toLowerCase())} label={tag} onChange={() => store.toggleTag(tag)} />
          ))}
        </FilterSection>
      ) : null}
    </div>
  );
}
