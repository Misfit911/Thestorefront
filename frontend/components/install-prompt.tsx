"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

type InstallPromptEvent = Event & {
  prompt: () => Promise<void>;
  userChoice?: Promise<{ outcome: "accepted" | "dismissed" }>;
};

const NON_INSTALL_ROOTS = new Set(["", "shops", "studio", "admin", "privacy", "terms", "staff"]);

function supportsCustomInstallPrompt(pathname: string | null): boolean {
  if (!pathname) return false;
  const firstSegment = pathname.split("/")[1] ?? "";
  return Boolean(firstSegment) && !NON_INSTALL_ROOTS.has(firstSegment);
}

export function InstallPrompt() {
  const pathname = usePathname();

  useEffect(() => {
    if (!supportsCustomInstallPrompt(pathname)) return;
    const win = window as Window & { deferredInstall?: InstallPromptEvent };
    function onPrompt(event: Event) {
      event.preventDefault();
      win.deferredInstall = event as InstallPromptEvent;
    }
    function onInstalled() {
      win.deferredInstall = undefined;
    }
    window.addEventListener("beforeinstallprompt", onPrompt);
    window.addEventListener("appinstalled", onInstalled);
    return () => {
      window.removeEventListener("beforeinstallprompt", onPrompt);
      window.removeEventListener("appinstalled", onInstalled);
    };
  }, [pathname]);

  return null;
}
