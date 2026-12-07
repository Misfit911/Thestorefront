"use client";

import Link from "next/link";
import { useState } from "react";
import type { FooterItem, HelpItem, StoreSettings } from "@/lib/types";
import { safeWebUrl } from "@/lib/web-url";
import { useStore } from "@/components/storefront/context";
import { IconChevron } from "@/components/storefront/icons";
import { ThemeToggle } from "@/components/theme-toggle";

export function CopyrightLine({ settings, className }: { settings: StoreSettings; className: string }) {
  const href = safeWebUrl(settings.socialUrl);
  return (
    <p className={className}>
      © {new Date().getFullYear()}{" "}
      {href ? (
        <a href={href} target="_blank" rel="noopener noreferrer" className="underline underline-offset-4">
          {settings.companyName}
        </a>
      ) : (
        settings.companyName
      )}
      .
    </p>
  );
}

export function Footer({
  settings,
  items = [],
  flush = false,
}: {
  settings: StoreSettings;
  items?: FooterItem[];
  help?: HelpItem[];
  flush?: boolean;
}) {
  const { push } = useStore();
  const [contactOpen, setContactOpen] = useState(false);
  const rows = items.length > 0 ? items : [{ id: "help", kind: "text", title: "Help", body: "", sort: 0 }];
  return (
    <footer className={`${flush ? "mt-0" : "mt-8"} border-t border-line px-5 pb-16`}>
      <button
        type="button"
        onClick={() => push({ type: "help" })}
        className="flex w-full items-center justify-between border-t border-line py-4 text-left text-base font-medium"
      >
        Help
        <IconChevron className="-rotate-90" />
      </button>
      {rows.map((item) =>
        item.kind === "contact" ? (
          <div key={item.id} className="border-t border-line">
            <button type="button" className="flex w-full items-center justify-between py-4 text-left text-base font-medium" onClick={() => setContactOpen((open) => !open)}>
              {item.title || "Contact"}
              <IconChevron className={contactOpen ? "rotate-180" : ""} />
            </button>
            {contactOpen ? (
              <div className="space-y-2 pb-5 text-sm leading-6 text-muted">
                {settings.phone ? <p>Phone: {settings.phone}</p> : null}
                {settings.email ? <p>Email: {settings.email}</p> : null}
                {!settings.phone && !settings.email ? <p>This shop has not added a phone or email yet.</p> : null}
              </div>
            ) : null}
          </div>
        ) : (
          <button
            key={item.id}
            type="button"
            onClick={() => push({ type: "legal", title: item.title, body: item.body })}
            className="flex w-full items-center justify-between border-t border-line py-4 text-left text-base font-medium"
          >
            {item.title}
            <IconChevron className="-rotate-90" />
          </button>
        ),
      )}
      <Link href="/terms" className="flex w-full items-center justify-between border-t border-line py-4 text-left text-base font-medium">
        Terms
        <IconChevron className="-rotate-90" />
      </Link>
      <Link href="/privacy" className="flex w-full items-center justify-between border-t border-line py-4 text-left text-base font-medium">
        Privacy
        <IconChevron className="-rotate-90" />
      </Link>
      <div className="flex flex-col gap-3 border-t border-line py-4 md:flex-row md:items-center md:justify-between">
        <CopyrightLine settings={settings} className="text-sm text-muted" />
        <ThemeToggle className="self-start text-sm text-muted underline md:self-auto" />
      </div>
    </footer>
  );
}
