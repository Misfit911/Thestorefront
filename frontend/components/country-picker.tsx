"use client";

import type { ReactNode } from "react";

export type CountryCode = "KE" | "GB";

const COUNTRIES: { code: CountryCode; name: string; flag: ReactNode }[] = [
  {
    code: "KE",
    name: "Kenya",
    flag: (
      <>
        <path fill="#000" d="M0 0h60v12H0z" />
        <path fill="#fff" d="M0 12h60v2H0zM0 26h60v2H0z" />
        <path fill="#B00" d="M0 14h60v12H0z" />
        <path fill="#060" d="M0 28h60v12H0z" />
        <ellipse cx="30" cy="20" rx="7" ry="13" fill="#B00" stroke="#fff" strokeWidth="1.5" />
      </>
    ),
  },
  {
    code: "GB",
    name: "United Kingdom",
    flag: (
      <>
        <path fill="#012169" d="M0 0h60v40H0z" />
        <path stroke="#fff" strokeWidth="8" d="M0 0l60 40M60 0L0 40" />
        <path stroke="#C8102E" strokeWidth="3" d="M0 0l60 40M60 0L0 40" />
        <path stroke="#fff" strokeWidth="13" d="M30 0v40M0 20h60" />
        <path stroke="#C8102E" strokeWidth="8" d="M30 0v40M0 20h60" />
      </>
    ),
  },
];

export function CountryPicker({ value, onChange }: { value: CountryCode; onChange: (code: CountryCode) => void }) {
  return (
    <fieldset className="mb-10 min-w-0">
      <legend className="mb-4 text-3xl font-bold tracking-tight">Where are you shopping?</legend>
      <div className="flex flex-row flex-nowrap gap-3 sm:gap-4">
        {COUNTRIES.map((country) => (
          <label
            key={country.code}
            className="flex min-w-0 flex-1 cursor-pointer items-center gap-2.5 rounded-2xl border-2 border-[#14205C]/20 bg-white p-3 text-[#14205C] transition-colors hover:border-[#14205C] has-[:checked]:border-[#14205C] has-[:checked]:bg-[#FFC21A] has-[:focus-visible]:outline has-[:focus-visible]:outline-4 has-[:focus-visible]:outline-offset-2 has-[:focus-visible]:outline-[#2446C7] sm:max-w-sm sm:gap-4 sm:p-4"
          >
            <input
              type="radio"
              name="country"
              value={country.code}
              checked={value === country.code}
              onChange={() => onChange(country.code)}
              className="sr-only"
            />
            <svg aria-hidden viewBox="0 0 60 40" className="h-8 w-12 shrink-0 rounded-md sm:h-10 sm:w-[3.75rem]">
              {country.flag}
            </svg>
            <span className="text-base font-bold leading-tight sm:text-lg">{country.name}</span>
          </label>
        ))}
      </div>
    </fieldset>
  );
}
