"use client";

import { useMemo, useState } from "react";
import { CountryPicker, type CountryCode } from "@/components/country-picker";
import { MediaImage } from "@/components/media-image";
import { industryLabel } from "@/lib/industries";
import type { DirectoryStore } from "@/lib/db/queries";

const COUNTRY_NAMES: Record<CountryCode, string> = {
  KE: "Kenya",
  GB: "United Kingdom",
};

// Painted shopfront colours. Each pair keeps text readable.
const PAINTS = [
  { wall: "#C7321B", ink: "#FFFFFF" },
  { wall: "#0B6B45", ink: "#FFFFFF" },
  { wall: "#FFC21A", ink: "#14205C" },
  { wall: "#2446C7", ink: "#FFFFFF" },
  { wall: "#FF9EBB", ink: "#14205C" },
];

function Awning({ color }: { color: string }) {
  const stripes = `repeating-linear-gradient(90deg, ${color} 0 32px, #FFF8E7 32px 64px)`;
  const scallops = "radial-gradient(circle at 16px 0, #000 15.5px, transparent 16px)";
  return (
    <div
      aria-hidden
      className="origin-top transition-transform duration-300 group-hover:scale-y-125 group-focus-visible:scale-y-125 motion-reduce:transition-none"
    >
      <div className="h-9" style={{ background: stripes }} />
      <div
        className="h-4"
        style={{
          background: stripes,
          maskImage: scallops,
          maskSize: "32px 16px",
          WebkitMaskImage: scallops,
          WebkitMaskSize: "32px 16px",
        }}
      />
    </div>
  );
}

export function ShopsDirectory({ stores, initialCountry = "KE" }: { stores: DirectoryStore[]; initialCountry?: CountryCode }) {
  const [country, setCountry] = useState<CountryCode>(initialCountry);
  const [industry, setIndustry] = useState("all");

  const countryStores = useMemo(() => stores.filter((store) => store.country === country), [stores, country]);
  const industries = useMemo(() => {
    const seen = new Set<string>();
    for (const store of countryStores) seen.add(store.industry || "apparel");
    return [...seen].sort((a, b) => industryLabel(a).localeCompare(industryLabel(b)));
  }, [countryStores]);
  const activeIndustry = industry !== "all" && industries.includes(industry) ? industry : "all";
  const visibleStores = activeIndustry === "all" ? countryStores : countryStores.filter((store) => (store.industry || "apparel") === activeIndustry);

  function handleCountryChange(next: CountryCode) {
    setCountry(next);
    setIndustry("all");
    const url = new URL(window.location.href);
    if (next === "KE") url.searchParams.delete("country");
    else url.searchParams.set("country", next);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  return (
    <>
      <CountryPicker value={country} onChange={handleCountryChange} />

      <div className="mb-8 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
        <div>
          <h2 className="text-3xl font-bold tracking-tight">
            {visibleStores.length} {visibleStores.length === 1 ? "shop" : "shops"} open in {COUNTRY_NAMES[country]}
          </h2>
          <p className="mt-1 text-sm text-[#14205C]/70">Showing shops with visible status.</p>
        </div>
        <label className="block text-sm font-bold">
          <span className="mb-1 block">Industry</span>
          <select
            value={activeIndustry}
            onChange={(e) => setIndustry(e.target.value)}
            className="w-full rounded-xl border-2 border-[#14205C]/20 bg-white px-4 py-3 text-base font-medium text-[#14205C] outline-none focus:border-[#14205C] sm:min-w-[260px]"
          >
            <option value="all">All industries</option>
            {industries.map((value) => (
              <option key={value} value={value}>
                {industryLabel(value)}
              </option>
            ))}
          </select>
        </label>
      </div>

      {visibleStores.length === 0 ? (
        <p className="text-2xl font-bold">
          {countryStores.length === 0
            ? `No shops are open in ${COUNTRY_NAMES[country]} yet. Check back soon.`
            : `No shops found for this industry in ${COUNTRY_NAMES[country]}.`}
        </p>
      ) : (
        <ul className="grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
          {visibleStores.map((store, i) => {
            const paint = PAINTS[i % PAINTS.length];
            return (
              <li key={store.slug}>
                <a
                  href={`/${store.slug}`}
                  className="group flex h-full flex-col overflow-hidden rounded-t-[2rem] rounded-b-lg outline-offset-4 transition duration-300 hover:-translate-y-2 hover:shadow-2xl focus-visible:outline focus-visible:outline-4 focus-visible:outline-[#14205C] motion-reduce:transform-none motion-reduce:transition-none"
                  style={{ background: paint.wall, color: paint.ink }}
                >
                  <Awning color={paint.wall === "#FFC21A" ? "#C7321B" : "#14205C"} />
                  <div className="flex flex-1 flex-col p-7">
                    <span className="flex h-24 w-24 items-center">
                      <MediaImage src={store.logo} alt="" className="h-full w-full object-contain object-left" />
                    </span>
                    <span className="mt-6 break-words text-4xl font-extrabold leading-none tracking-tight">
                      {store.companyName}
                    </span>
                    {store.description ? (
                      <span className="mt-3 line-clamp-3 text-base leading-relaxed">{store.description}</span>
                    ) : null}
                    <span className="mt-auto pt-8">
                      <span className="inline-block rounded-full bg-white px-5 py-2.5 text-sm font-bold text-[#14205C]">
                        Visit shop
                      </span>
                    </span>
                  </div>
                </a>
              </li>
            );
          })}
        </ul>
      )}
    </>
  );
}
