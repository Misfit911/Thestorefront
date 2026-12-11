"use client";

import { useEffect, useState } from "react";

export type SaveResult = { ok: true } | { error?: string; field?: string };

export function useSaveNote() {
  const [note, setNote] = useState<string | null>(null);
  const [field, setField] = useState<string | null>(null);

  useEffect(() => {
    if (note !== "Saved") return;
    const timer = window.setTimeout(() => setNote(null), 3000);
    return () => window.clearTimeout(timer);
  }, [note]);

  function report(result: SaveResult) {
    if ("ok" in result) {
      setNote("Saved");
      setField(null);
      return;
    }
    setNote(result.error ?? "Could not save");
    setField(result.field ?? null);
  }

  function fail(name: string, text: string) {
    setField(name);
    setNote(text);
  }

  function edit(name: string) {
    if (field === name) {
      setField(null);
      setNote(null);
    }
  }

  return { note, field, report, fail, edit, invalid: (name: string) => field === name };
}

export function inputClass(invalid: boolean, extra = "") {
  return `mt-1 w-full rounded-lg border px-3 py-2 ${invalid ? "border-sale" : "border-line"} ${extra}`.trim();
}

export function SaveNote({ note }: { note: string | null }) {
  if (!note) return null;
  return <p className={`text-sm ${note === "Saved" ? "text-muted" : "text-sale"}`}>{note}</p>;
}
