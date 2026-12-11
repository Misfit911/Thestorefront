"use client";

import { useEffect } from "react";

type InstallPromptEvent = Event & { prompt: () => Promise<void> };

export function InstallPrompt() {
  useEffect(() => {
    function onPrompt(event: Event) {
      event.preventDefault();
      (window as Window & { deferredInstall?: InstallPromptEvent }).deferredInstall = event as InstallPromptEvent;
    }
    window.addEventListener("beforeinstallprompt", onPrompt);
    return () => window.removeEventListener("beforeinstallprompt", onPrompt);
  }, []);
  return null;
}
