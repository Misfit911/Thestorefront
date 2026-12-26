import Link from "next/link";
import { MediaImage } from "@/components/media-image";

const SPONSORS = [
  { src: "/fb_logo.png", alt: "Facebook" },
  { src: "/ig_logo.png", alt: "Instagram" },
  { src: "/g_logo.png", alt: "Google" },
  { src: "/AHA_STATIC.png", alt: "AHA" },
  { src: "/NXTgen_logo.png", alt: "NXTgen" },
];

function SponsorRow() {
  // Two identical sequences: animation translates by 50% for a seamless loop.
  const items = [...SPONSORS, ...SPONSORS];
  return (
    <div className="relative overflow-hidden">
      <div className="sponsor-marquee flex w-max items-center gap-10 pr-10 sm:gap-14 sm:pr-14">
        {items.map((logo, index) => (
          <div
            key={`${logo.src}-${index}`}
            className="flex h-12 w-28 shrink-0 items-center justify-center rounded-xl bg-white/95 px-3 py-2 shadow-sm sm:h-14 sm:w-36"
            aria-hidden={index >= SPONSORS.length}
          >
            <MediaImage
              src={logo.src}
              alt={index < SPONSORS.length ? logo.alt : ""}
              className="max-h-full w-auto max-w-full object-contain"
            />
          </div>
        ))}
      </div>
      <div className="pointer-events-none absolute inset-y-0 left-0 w-10 bg-gradient-to-r from-[#0b1a2a] to-transparent sm:w-20" />
      <div className="pointer-events-none absolute inset-y-0 right-0 w-10 bg-gradient-to-l from-[#0b1a2a] to-transparent sm:w-20" />
    </div>
  );
}

export function SiteFooter() {
  const year = new Date().getFullYear();
  return (
    <div className="text-white">
      <section aria-label="Sponsored by" className="border-y border-white/10 bg-[#0b1a2a] px-6 py-10">
        <div className="mx-auto max-w-6xl">
          <p className="text-center text-[11px] font-semibold uppercase tracking-[0.35em] text-white/60">
            Sponsored by
          </p>
          <div className="mt-6">
            <SponsorRow />
          </div>
        </div>
      </section>

      <footer className="bg-[#07111f] px-6 py-10">
        <div className="mx-auto flex max-w-6xl flex-col items-center gap-4 text-center">
          <nav aria-label="Legal" className="flex flex-wrap items-center justify-center gap-x-6 gap-y-2 text-sm text-white/80">
            <Link href="/privacy" className="underline underline-offset-4 transition hover:text-white">
              Privacy Policy
            </Link>
            <Link href="/terms" className="underline underline-offset-4 transition hover:text-white">
              Terms
            </Link>
          </nav>
          <p className="text-sm text-white/60">© {year} Customs KE. All rights reserved.</p>
        </div>
      </footer>
    </div>
  );
}
