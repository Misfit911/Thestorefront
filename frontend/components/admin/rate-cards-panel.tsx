"use client";

import { useCallback, useEffect, useState } from "react";
import { Download, Upload } from "lucide-react";
import { inputClass } from "@/components/commerce/save-note";
import {
  RATE_CARD_COLUMNS,
  REQUIRED_RATE_COLUMNS,
  REQUIRED_ZONE_COLUMNS,
  ZONE_CARD_COLUMNS,
  type CardImportKind,
  type ImportRowError,
} from "@/lib/delivery-cards";
import { providerCatalogueForCountry } from "@/lib/delivery-providers";

type CardVersionSummary = {
  id: string;
  kind: "rates" | "zones";
  providerId: string;
  version: number;
  status: string;
  currency?: string;
  sourceFilename: string;
  rowCount: number;
  createdAt: string;
};

type PreviewResponse = {
  ok: boolean;
  kind: CardImportKind;
  headers: string[];
  mapping: Record<string, string>;
  totalRows: number;
  validCount: number;
  errors: ImportRowError[];
  preview: Array<Record<string, unknown>>;
  zonesMissingWarning?: string | null;
  error?: string;
};

export function RateCardsPanel({ storeId, country, currency }: { storeId: string; country: string; currency: string }) {
  const catalogue = providerCatalogueForCountry(country);
  const [providerId, setProviderId] = useState(catalogue[0]?.id ?? "");
  const [kind, setKind] = useState<CardImportKind>("zones");
  const [file, setFile] = useState<File | null>(null);
  const [mapping, setMapping] = useState<Record<string, string>>({});
  const [preview, setPreview] = useState<PreviewResponse | null>(null);
  const [versions, setVersions] = useState<CardVersionSummary[]>([]);
  const [loadingVersions, setLoadingVersions] = useState(false);
  const [busy, setBusy] = useState(false);
  const [statusMessage, setStatusMessage] = useState<{ kind: "ok" | "error"; text: string } | null>(null);

  const loadVersions = useCallback(async () => {
    setLoadingVersions(true);
    try {
      const response = await fetch(`/api/admin/delivery/cards?storeId=${encodeURIComponent(storeId)}`, {
        cache: "no-store",
      });
      if (!response.ok) return;
      const data = (await response.json()) as { versions?: CardVersionSummary[] };
      setVersions(Array.isArray(data.versions) ? data.versions : []);
    } finally {
      setLoadingVersions(false);
    }
  }, [storeId]);

  useEffect(() => {
    let cancelled = false;
    fetch(`/api/admin/delivery/cards?storeId=${encodeURIComponent(storeId)}`, {
      cache: "no-store",
    })
      .then(async (response) => {
        if (!response.ok || cancelled) return;
        const data = (await response.json()) as { versions?: CardVersionSummary[] };
        if (!cancelled) {
          setVersions(Array.isArray(data.versions) ? data.versions : []);
        }
      })
      .catch(() => {
        // Ignore transient fetch errors on initial load; manual refresh button remains available.
      });
    return () => {
      cancelled = true;
    };
  }, [storeId]);

  const expectedColumns: readonly string[] = kind === "rates" ? RATE_CARD_COLUMNS : ZONE_CARD_COLUMNS;
  const requiredSet = new Set<string>(kind === "rates" ? REQUIRED_RATE_COLUMNS : REQUIRED_ZONE_COLUMNS);

  function resetPreview() {
    setPreview(null);
    setMapping({});
    setStatusMessage(null);
  }

  async function runUpload(mode: "preview" | "commit", nextMapping?: Record<string, string>) {
    if (!file) {
      setStatusMessage({ kind: "error", text: "Choose a CSV or XLSX file first." });
      return;
    }
    if (!providerId) {
      setStatusMessage({ kind: "error", text: "Select a delivery provider." });
      return;
    }
    setBusy(true);
    setStatusMessage(null);
    try {
      const body = new FormData();
      body.set("storeId", storeId);
      body.set("providerId", providerId);
      body.set("kind", kind);
      body.set("mode", mode);
      body.set("file", file);
      const activeMap = nextMapping ?? (Object.keys(mapping).length > 0 ? mapping : null);
      if (activeMap) {
        body.set("mapping", JSON.stringify(activeMap));
      }
      const response = await fetch("/api/admin/delivery/import", { method: "POST", body });
      const data = (await response.json()) as PreviewResponse & { committed?: boolean; version?: number; rowCount?: number };
      if (!response.ok && !data.errors) {
        setStatusMessage({ kind: "error", text: data.error ?? "Upload failed." });
        return;
      }
      if (data.committed) {
        setStatusMessage({
          kind: "ok",
          text: `Imported ${kind} v${data.version} (${data.rowCount} rows). Previous active card archived.`,
        });
        setPreview(null);
        setMapping({});
        setFile(null);
        await loadVersions();
        return;
      }
      setPreview(data);
      setMapping(data.mapping ?? {});
      if (data.ok) {
        setStatusMessage({ kind: "ok", text: `Preview ready: ${data.validCount} valid rows.` });
      } else {
        setStatusMessage({
          kind: "error",
          text: `Fix ${data.errors.length} validation error${data.errors.length === 1 ? "" : "s"} before importing.`,
        });
      }
    } catch {
      setStatusMessage({ kind: "error", text: "Could not reach the import endpoint." });
    } finally {
      setBusy(false);
    }
  }

  function updateMapping(targetCol: string, sourceHeader: string) {
    const next = { ...mapping };
    if (sourceHeader) {
      next[targetCol] = sourceHeader;
    } else {
      delete next[targetCol];
    }
    setMapping(next);
  }

  return (
    <div className="space-y-4 rounded-xl border border-line bg-canvas/40 p-3">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div>
          <h4 className="text-sm font-medium">Zone &amp; Rate Cards (CSV / XLSX)</h4>
          <p className="text-xs text-muted">
            Upload zones first, then rate cards per provider. New uploads create a new version and archive the old one. Expected currency: {currency}.
          </p>
        </div>
        <div className="flex flex-wrap gap-1.5">
          <a
            href={`/api/admin/delivery/template?kind=${kind}&format=csv`}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-medium"
          >
            <Download className="h-3 w-3" /> {kind} CSV
          </a>
          <a
            href={`/api/admin/delivery/template?kind=${kind}&format=xlsx`}
            className="inline-flex items-center gap-1 rounded-full border border-line bg-white px-2.5 py-1 text-xs font-medium"
          >
            <Download className="h-3 w-3" /> {kind} XLSX
          </a>
        </div>
      </div>

      <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
        <label className="block text-xs">
          Provider
          <select
            className={inputClass(false, "bg-white text-sm")}
            value={providerId}
            onChange={(event) => {
              setProviderId(event.target.value);
              resetPreview();
            }}
          >
            {catalogue.map((entry) => (
              <option key={entry.id} value={entry.id}>
                {entry.name}
              </option>
            ))}
          </select>
        </label>

        <label className="block text-xs">
          Card type
          <select
            className={inputClass(false, "bg-white text-sm")}
            value={kind}
            onChange={(event) => {
              setKind(event.target.value === "rates" ? "rates" : "zones");
              resetPreview();
            }}
          >
            <option value="zones">Zones</option>
            <option value="rates">Rates</option>
          </select>
        </label>

        <label className="block text-xs">
          File (.csv or .xlsx, max 5 MB)
          <input
            type="file"
            accept=".csv,.xlsx,text/csv,application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"
            className="mt-1 block w-full text-xs"
            onChange={(event) => {
              setFile(event.target.files?.[0] ?? null);
              resetPreview();
            }}
          />
        </label>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <button
          type="button"
          disabled={busy || !file}
          onClick={() => void runUpload("preview")}
          className="inline-flex items-center gap-1.5 rounded-full border border-ink bg-white px-4 py-1.5 text-xs font-medium text-ink disabled:opacity-40"
        >
          <Upload className="h-3.5 w-3.5" /> {busy ? "Checking…" : "Preview & validate"}
        </button>
        {preview?.ok ? (
          <button
            type="button"
            disabled={busy}
            onClick={() => void runUpload("commit", mapping)}
            className="rounded-full bg-ink px-4 py-1.5 text-xs font-medium text-canvas disabled:opacity-40"
          >
            {busy ? "Importing…" : `Import ${kind} as new version (${preview.validCount} rows)`}
          </button>
        ) : null}
        {statusMessage ? (
          <span className={`text-xs ${statusMessage.kind === "error" ? "text-sale" : "text-emerald-700"}`}>
            {statusMessage.text}
          </span>
        ) : null}
      </div>

      {preview ? (
        <div className="space-y-3 border-t border-line pt-3">
          {preview.zonesMissingWarning ? (
            <p className="rounded-lg border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-900">
              {preview.zonesMissingWarning}
            </p>
          ) : null}

          <div className="space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <p className="text-xs font-medium">Column mapping</p>
              <button
                type="button"
                disabled={busy}
                onClick={() => void runUpload("preview", mapping)}
                className="rounded-full border border-line bg-white px-2.5 py-1 text-xs"
              >
                Re-validate mapping
              </button>
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-3">
              {expectedColumns.map((col) => (
                <label key={col} className="block text-[11px] text-muted">
                  <span className="font-medium text-ink">
                    {col}
                    {requiredSet.has(col) ? " *" : ""}
                  </span>
                  <select
                    className={inputClass(false, "mt-0.5 bg-white text-xs")}
                    value={mapping[col] ?? ""}
                    onChange={(event) => updateMapping(col, event.target.value)}
                  >
                    <option value="">— unmapped —</option>
                    {preview.headers.map((header) => (
                      <option key={header} value={header}>
                        {header}
                      </option>
                    ))}
                  </select>
                </label>
              ))}
            </div>
          </div>

          {preview.errors.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs font-medium text-sale">Errors ({preview.errors.length})</p>
              <div className="max-h-48 overflow-auto rounded-lg border border-sale/30 bg-white p-2 text-xs">
                <ul className="space-y-1">
                  {preview.errors.slice(0, 50).map((err, idx) => (
                    <li key={`${err.row}-${err.field}-${idx}`}>
                      <span className="font-medium">Row {err.row}</span> [{err.field}]: {err.message}
                    </li>
                  ))}
                </ul>
                {preview.errors.length > 50 ? (
                  <p className="mt-1 text-muted">…and {preview.errors.length - 50} more errors.</p>
                ) : null}
              </div>
            </div>
          ) : null}

          {preview.preview.length > 0 ? (
            <div className="space-y-1">
              <p className="text-xs font-medium">
                Preview (showing {preview.preview.length} of {preview.validCount} valid rows)
              </p>
              <div className="max-h-48 overflow-auto rounded-lg border border-line bg-white">
                <table className="w-full text-left text-[11px]">
                  <thead className="border-b border-line bg-canvas/60">
                    <tr>
                      {kind === "zones" ? (
                        <>
                          <th className="px-2 py-1">County</th>
                          <th className="px-2 py-1">Town/Prefix</th>
                          <th className="px-2 py-1">Zone</th>
                          <th className="px-2 py-1">Remote</th>
                        </>
                      ) : (
                        <>
                          <th className="px-2 py-1">Service</th>
                          <th className="px-2 py-1">Zone</th>
                          <th className="px-2 py-1">Weight (kg)</th>
                          <th className="px-2 py-1">Base ({currency})</th>
                          <th className="px-2 py-1">VAT incl.</th>
                        </>
                      )}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-line">
                    {preview.preview.map((row, idx) => (
                      <tr key={idx}>
                        {kind === "zones" ? (
                          <>
                            <td className="px-2 py-1">{String(row.county ?? "")}</td>
                            <td className="px-2 py-1">{String(row.townOrPostcodePrefix ?? "")}</td>
                            <td className="px-2 py-1 font-medium">{String(row.destinationZone ?? "")}</td>
                            <td className="px-2 py-1">{row.isRemote ? "Yes" : "No"}</td>
                          </>
                        ) : (
                          <>
                            <td className="px-2 py-1">{String(row.service ?? "")}</td>
                            <td className="px-2 py-1">{String(row.destinationZone ?? "")}</td>
                            <td className="px-2 py-1">
                              {String(row.minWeightKg ?? 0)}–{String(row.maxWeightKg ?? "")}
                            </td>
                            <td className="px-2 py-1">{((Number(row.basePriceCents) || 0) / 100).toFixed(2)}</td>
                            <td className="px-2 py-1">{row.vatIncluded ? "Yes" : "No"}</td>
                          </>
                        )}
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </div>
          ) : null}
        </div>
      ) : null}

      <div className="space-y-1.5 border-t border-line pt-3">
        <p className="text-xs font-medium">Uploaded versions</p>
        {loadingVersions ? (
          <p className="text-xs text-muted">Loading versions…</p>
        ) : versions.length === 0 ? (
          <p className="text-xs text-muted">No zone or rate cards uploaded yet. Shop fallback fees will be used and labelled &ldquo;Estimated&rdquo;.</p>
        ) : (
          <div className="max-h-44 overflow-auto rounded-lg border border-line bg-white">
            <table className="w-full text-left text-[11px]">
              <thead className="border-b border-line bg-canvas/60">
                <tr>
                  <th className="px-2 py-1">Provider</th>
                  <th className="px-2 py-1">Type</th>
                  <th className="px-2 py-1">Version</th>
                  <th className="px-2 py-1">Status</th>
                  <th className="px-2 py-1">Rows</th>
                  <th className="px-2 py-1">File</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-line">
                {versions.map((v) => (
                  <tr key={v.id}>
                    <td className="px-2 py-1 font-medium">{v.providerId}</td>
                    <td className="px-2 py-1">{v.kind}</td>
                    <td className="px-2 py-1">v{v.version}</td>
                    <td className="px-2 py-1">
                      <span className={v.status === "active" ? "font-medium text-emerald-700" : "text-muted"}>
                        {v.status}
                      </span>
                    </td>
                    <td className="px-2 py-1">{v.rowCount}</td>
                    <td className="px-2 py-1 text-muted">{v.sourceFilename}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>
    </div>
  );
}
