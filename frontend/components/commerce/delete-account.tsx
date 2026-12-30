"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";

export function DeleteAccount({ slug, role }: { slug: string; role: string }) {
  const router = useRouter();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  if (role !== "owner") return null;

  async function remove() {
    const sure = window.confirm("Delete this shop account? You will lose all shop data, including products, orders, and settings.");
    if (!sure) return;
    setBusy(true);
    setError(null);
    try {
      const response = await fetch(`/api/studio/${encodeURIComponent(slug)}/account`, { method: "DELETE" });
      const json = (await response.json().catch(() => ({}))) as { error?: string };
      if (!response.ok) throw new Error(json.error || "The account could not be deleted");
      router.replace("/studio");
    } catch (reason) {
      setError(reason instanceof Error ? reason.message : "The account could not be deleted");
      setBusy(false);
    }
  }

  return (
    <div className="rounded-2xl border border-line p-4">
      <h2 className="text-sm font-semibold">Delete account</h2>
      <p className="mt-1 text-sm text-muted">This permanently removes the shop and every product, order, and setting.</p>
      {error ? <p role="alert" className="mt-2 text-sm text-sale">{error}</p> : null}
      <button type="button" disabled={busy} onClick={() => void remove()} className="mt-3 min-h-11 rounded-full border border-sale px-4 text-sm text-sale disabled:opacity-50">
        {busy ? "Deleting…" : "Delete account"}
      </button>
    </div>
  );
}
