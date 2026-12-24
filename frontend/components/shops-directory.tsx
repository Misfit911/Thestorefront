"use client";

import { useState } from "react";
import { CountryPicker, type CountryCode } from "@/components/country-picker";
import { MediaImage } from "@/components/media-image";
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
  const visibleStores = stores.filter((store) => store.country === country);

  function handleCountryChange(next: CountryCode) {
    setCountry(next);
    const url = new URL(window.location.href);
    if (next === "KE") url.searchParams.delete("country");
    else url.searchParams.set("country", next);
    window.history.replaceState(window.history.state, "", `${url.pathname}${url.search}${url.hash}`);
  }

  return (
    <>
      <CountryPicker value={country} onChange={handleCountryChange} />
      {visibleStores.length === 0 ? (
        <p className="text-2xl font-bold">No shops are open in {COUNTRY_NAMES[country]} yet. Check back soon.</p>
      ) : (
        <>
          <h2 className="text-3xl font-bold tracking-tight">
            {visibleStores.length} {visibleStores.length === 1 ? "shop" : "shops"} open in {COUNTRY_NAMES[country]}
          </h2>
          <ul className="mt-8 grid gap-6 sm:grid-cols-2 lg:grid-cols-3">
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
        </>
      )}
    </>
  );
}
