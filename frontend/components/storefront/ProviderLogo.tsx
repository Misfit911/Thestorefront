"use client";

import { useState } from "react";

function initialsOf(name: string) {
  const words = name
    .trim()
    .split(/\s+/)
    .filter(Boolean);
  if (words.length === 0) return "?";
  if (words.length === 1) return words[0].slice(0, 2).toUpperCase();
  return `${words[0][0]}${words[1][0]}`.toUpperCase();
}

export function ProviderLogo({
  name,
  logoPath,
  className = "h-8 w-16",
}: {
  name: string;
  logoPath?: string;
  className?: string;
}) {
  const [failed, setFailed] = useState(false);

  if (!logoPath || failed) {
    return (
      <span
        aria-label={name}
        title={name}
        className={`inline-flex shrink-0 items-center justify-center rounded-md border border-line bg-canvas px-1.5 text-[11px] font-semibold tracking-wide text-ink ${className}`}
      >
        {initialsOf(name)}
      </span>
    );
  }

  return (
    <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden rounded-md border border-line bg-white p-1 ${className}`}>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={logoPath}
        alt={name}
        className="h-full w-full object-contain"
        loading="lazy"
        onError={() => setFailed(true)}
      />
    </span>
  );
}
