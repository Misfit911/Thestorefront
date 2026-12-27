import { isValidDateYmd } from "./delivery-estimate";
import { canonicalProviderId, providerCatalogueForCountry } from "./delivery-providers";
import type { RateBandRow, ZoneRule } from "./delivery-pricing";
import { safeWebUrl } from "./web-url";

export const RATE_CARD_COLUMNS = [
  "provider",
  "service",
  "origin_zone",
  "destination_zone",
  "min_weight_kg",
  "max_weight_kg",
  "base_price",
  "extra_per_kg",
  "fuel_surcharge_pct",
  "remote_surcharge",
  "vat_included",
  "currency",
  "max_length_cm",
  "max_length_girth_cm",
  "volumetric_divisor",
  "min_days",
  "max_days",
  "effective_from",
  "source_url",
] as const;

export const REQUIRED_RATE_COLUMNS = [
  "provider",
  "service",
  "destination_zone",
  "max_weight_kg",
  "base_price",
  "currency",
  "vat_included",
] as const;

export const ZONE_CARD_COLUMNS = [
  "provider",
  "country",
  "county",
  "town_or_postcode_prefix",
  "destination_zone",
  "is_remote",
] as const;

export const REQUIRED_ZONE_COLUMNS = [
  "provider",
  "destination_zone",
] as const;

export type RateColumn = (typeof RATE_CARD_COLUMNS)[number];
export type ZoneColumn = (typeof ZONE_CARD_COLUMNS)[number];
export type CardImportKind = "rates" | "zones";

export type ParsedTable = {
  headers: string[];
  rows: Record<string, string>[];
};

export type ImportRowError = {
  row: number; // 1-based data row (header is row 1 -> first data row is 2)
  field: string;
  message: string;
};

export type RateValidationResult = {
  ok: boolean;
  rows: RateBandRow[];
  errors: ImportRowError[];
  totalRows: number;
};

export type ZoneValidationResult = {
  ok: boolean;
  rows: ZoneRule[];
  errors: ImportRowError[];
  totalRows: number;
};

export const MAX_IMPORT_FILE_BYTES = 5 * 1024 * 1024;
export const MAX_IMPORT_ROWS = 5000;

function normalizeHeader(raw: string): string {
  return raw
    .replace(/^\uFEFF/, "")
    .trim()
    .toLowerCase()
    .replace(/[\s-]+/g, "_")
    .replace(/[^a-z0-9_]/g, "");
}

/** Strict RFC-4180 CSV parser preserving blank cells as empty strings (never null-coerced to 0). */
export function parseCsvTable(rawText: string): ParsedTable {
  const text = rawText.replace(/^\uFEFF/, "");
  const records: string[][] = [];
  let row: string[] = [];
  let cell = "";
  let inQuotes = false;

  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (inQuotes) {
      if (ch === '"') {
        if (text[i + 1] === '"') {
          cell += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        cell += ch;
      }
      continue;
    }
    if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(cell);
      cell = "";
    } else if (ch === "\r") {
      if (text[i + 1] === "\n") i += 1;
      row.push(cell);
      records.push(row);
      row = [];
      cell = "";
    } else if (ch === "\n") {
      row.push(cell);
      records.push(row);
      row = [];
      cell = "";
    } else {
      cell += ch;
    }
  }
  row.push(cell);
  if (row.some((value) => value.trim() !== "")) {
    records.push(row);
  }

  const nonEmpty = records.filter((entry) => entry.some((value) => value.trim() !== ""));
  if (nonEmpty.length === 0) return { headers: [], rows: [] };
  const headers = nonEmpty[0].map((h) => h.trim());
  const rows = nonEmpty.slice(1).map((entry) => {
    const obj: Record<string, string> = {};
    for (let i = 0; i < headers.length; i += 1) {
      const header = headers[i];
      if (!header) continue;
      obj[header] = (entry[i] ?? "").trim();
    }
    return obj;
  });
  return { headers: headers.filter(Boolean), rows };
}

function cellToString(value: unknown): string {
  if (value === null || value === undefined) return "";
  if (value instanceof Date) return value.toISOString().slice(0, 10);
  if (typeof value === "object") {
    const rec = value as { result?: unknown; text?: unknown; richText?: { text: string }[] };
    if (rec.result !== undefined && rec.result !== null) return cellToString(rec.result);
    if (typeof rec.text === "string") return rec.text.trim();
    if (Array.isArray(rec.richText)) return rec.richText.map((part) => part.text).join("").trim();
    return "";
  }
  return String(value).trim();
}

/** Parses an XLSX buffer using exceljs (no legacy binary .xls support). */
export async function parseXlsxTable(buffer: Buffer | ArrayBuffer | Uint8Array): Promise<ParsedTable> {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const data = buffer instanceof Uint8Array
    ? Buffer.from(buffer.buffer, buffer.byteOffset, buffer.byteLength)
    : buffer instanceof ArrayBuffer
      ? Buffer.from(buffer)
      : buffer;
  await workbook.xlsx.load(data as unknown as Parameters<typeof workbook.xlsx.load>[0]);
  const sheet = workbook.worksheets[0];
  if (!sheet) return { headers: [], rows: [] };

  const headerRow = sheet.getRow(1);
  const headers: string[] = [];
  const colIndices: number[] = [];
  headerRow.eachCell({ includeEmpty: false }, (cell, colNumber) => {
    const label = cellToString(cell.value);
    if (label) {
      headers.push(label);
      colIndices.push(colNumber);
    }
  });
  if (headers.length === 0) return { headers: [], rows: [] };

  const rows: Record<string, string>[] = [];
  for (let r = 2; r <= sheet.rowCount; r += 1) {
    if (rows.length >= MAX_IMPORT_ROWS) break;
    const sheetRow = sheet.getRow(r);
    const obj: Record<string, string> = {};
    let hasValue = false;
    for (let i = 0; i < headers.length; i += 1) {
      const val = cellToString(sheetRow.getCell(colIndices[i]).value);
      obj[headers[i]] = val;
      if (val !== "") hasValue = true;
    }
    if (hasValue) rows.push(obj);
  }
  return { headers, rows };
}

/** Auto-maps uploaded column headers to canonical schema columns. */
export function autoMapColumns(headers: string[], kind: CardImportKind): Record<string, string> {
  const targetCols = kind === "rates" ? RATE_CARD_COLUMNS : ZONE_CARD_COLUMNS;
  const byNorm = new Map<string, string>();
  for (const h of headers) byNorm.set(normalizeHeader(h), h);
  const mapping: Record<string, string> = {};
  for (const col of targetCols) {
    const exact = byNorm.get(normalizeHeader(col));
    if (exact) {
      mapping[col] = exact;
      continue;
    }
    // Minimal obvious aliases for usability.
    const aliases: Record<string, string[]> = {
      town_or_postcode_prefix: ["town", "postcode", "postcode_prefix", "town_postcode", "postal_code"],
      destination_zone: ["zone", "dest_zone"],
      min_weight_kg: ["min_weight", "min_kg"],
      max_weight_kg: ["max_weight", "max_kg"],
      base_price: ["price", "base_fee", "rate"],
      extra_per_kg: ["extra_kg", "per_extra_kg", "additional_per_kg"],
      fuel_surcharge_pct: ["fuel_pct", "fuel_surcharge"],
      remote_surcharge: ["remote_fee"],
      vat_included: ["includes_vat", "vat_inclusive"],
      max_length_girth_cm: ["max_girth_cm", "girth_limit_cm"],
      volumetric_divisor: ["dim_divisor", "divisor"],
      min_days: ["eta_min", "min_eta_days"],
      max_days: ["eta_max", "max_eta_days"],
      effective_from: ["valid_from", "start_date"],
      source_url: ["source", "url"],
      is_remote: ["remote"],
    };
    for (const alias of aliases[col] ?? []) {
      const hit = byNorm.get(alias);
      if (hit) {
        mapping[col] = hit;
        break;
      }
    }
  }
  return mapping;
}

function applyMapping(row: Record<string, string>, mapping: Record<string, string>, col: string): string {
  const sourceHeader = mapping[col];
  if (!sourceHeader) return "";
  return (row[sourceHeader] ?? "").trim();
}

function parseBool(raw: string): boolean | null {
  const v = raw.trim().toLowerCase();
  if (["true", "1", "yes", "y"].includes(v)) return true;
  if (["false", "0", "no", "n"].includes(v)) return false;
  return null;
}

function parseStrictNumber(raw: string): { blank: true } | { blank: false; ok: true; value: number } | { blank: false; ok: false } {
  const cleaned = raw.trim().replace(/,/g, "");
  if (cleaned === "") return { blank: true };
  if (!/^-?\d+(?:\.\d+)?$/.test(cleaned)) return { blank: false, ok: false };
  const value = Number(cleaned);
  if (!Number.isFinite(value)) return { blank: false, ok: false };
  return { blank: false, ok: true, value };
}

function matchProviderId(raw: string, country: string): string | null {
  const key = canonicalProviderId(raw);
  if (!key) return null;
  const catalogue = providerCatalogueForCountry(country);
  const byId = catalogue.find((entry) => entry.id.toLowerCase() === key);
  if (byId) return byId.id;
  const byName = catalogue.find((entry) => entry.name.toLowerCase() === key);
  return byName?.id ?? null;
}

export function validateZoneImport(input: {
  table: ParsedTable;
  mapping: Record<string, string>;
  country: string;
  expectedProviderId?: string | null;
}): ZoneValidationResult {
  const errors: ImportRowError[] = [];
  const rows: ZoneRule[] = [];
  if (input.table.rows.length > MAX_IMPORT_ROWS) {
    errors.push({ row: 0, field: "file", message: `Too many rows (max ${MAX_IMPORT_ROWS}).` });
    return { ok: false, rows: [], errors, totalRows: input.table.rows.length };
  }
  if (input.table.rows.length === 0) {
    errors.push({ row: 0, field: "file", message: "The file has no data rows." });
    return { ok: false, rows: [], errors, totalRows: 0 };
  }
  for (const required of REQUIRED_ZONE_COLUMNS) {
    if (!input.mapping[required]) {
      errors.push({ row: 1, field: required, message: `Column "${required}" must be mapped.` });
    }
  }
  if (errors.length > 0) return { ok: false, rows: [], errors, totalRows: input.table.rows.length };

  const seenKeys = new Set<string>();
  const expectedProvider = (input.expectedProviderId ?? "").trim().toLowerCase();

  for (let i = 0; i < input.table.rows.length; i += 1) {
    const raw = input.table.rows[i];
    const rowNum = i + 2;
    const rawProvider = applyMapping(raw, input.mapping, "provider");
    const country = applyMapping(raw, input.mapping, "country").toUpperCase();
    const county = applyMapping(raw, input.mapping, "county");
    const townOrPostcodePrefix = applyMapping(raw, input.mapping, "town_or_postcode_prefix");
    const destinationZone = applyMapping(raw, input.mapping, "destination_zone");
    const rawRemote = applyMapping(raw, input.mapping, "is_remote");

    const providerId = matchProviderId(rawProvider, input.country);
    if (!providerId) {
      errors.push({ row: rowNum, field: "provider", message: `Unknown provider "${rawProvider}" for ${input.country}.` });
      continue;
    }
    if (expectedProvider && providerId !== expectedProvider) {
      errors.push({ row: rowNum, field: "provider", message: `Provider "${rawProvider}" does not match selected provider "${expectedProvider}".` });
      continue;
    }
    if (!destinationZone) {
      errors.push({ row: rowNum, field: "destination_zone", message: "destination_zone is required." });
      continue;
    }
    if (!country && !county && !townOrPostcodePrefix) {
      errors.push({ row: rowNum, field: "country", message: "Provide at least country, county, or town_or_postcode_prefix." });
      continue;
    }
    let isRemote = false;
    if (rawRemote !== "") {
      const parsedBool = parseBool(rawRemote);
      if (parsedBool === null) {
        errors.push({ row: rowNum, field: "is_remote", message: `Invalid boolean "${rawRemote}" (use true/false or yes/no).` });
        continue;
      }
      isRemote = parsedBool;
    }

    const dedupeKey = [
      providerId,
      country.toLowerCase(),
      county.toLowerCase(),
      townOrPostcodePrefix.toLowerCase(),
    ].join("|");
    if (seenKeys.has(dedupeKey)) {
      errors.push({ row: rowNum, field: "destination_zone", message: "Duplicate zone rule for the same provider and location." });
      continue;
    }
    seenKeys.add(dedupeKey);

    rows.push({
      provider: providerId,
      country,
      county,
      townOrPostcodePrefix,
      destinationZone,
      isRemote,
    });
  }

  return { ok: errors.length === 0 && rows.length > 0, rows, errors, totalRows: input.table.rows.length };
}

export function validateRateImport(input: {
  table: ParsedTable;
  mapping: Record<string, string>;
  country: string;
  currency: string;
  expectedProviderId?: string | null;
  knownZones?: string[] | null;
}): RateValidationResult {
  const errors: ImportRowError[] = [];
  const rows: RateBandRow[] = [];
  const shopCurrency = input.currency.trim().toUpperCase();
  const expectedProvider = (input.expectedProviderId ?? "").trim().toLowerCase();
  const knownZoneSet =
    input.knownZones && input.knownZones.length > 0
      ? new Set(input.knownZones.map((z) => z.trim().toLowerCase()).filter(Boolean))
      : null;

  if (input.table.rows.length > MAX_IMPORT_ROWS) {
    errors.push({ row: 0, field: "file", message: `Too many rows (max ${MAX_IMPORT_ROWS}).` });
    return { ok: false, rows: [], errors, totalRows: input.table.rows.length };
  }
  if (input.table.rows.length === 0) {
    errors.push({ row: 0, field: "file", message: "The file has no data rows." });
    return { ok: false, rows: [], errors, totalRows: 0 };
  }
  for (const required of REQUIRED_RATE_COLUMNS) {
    if (!input.mapping[required]) {
      errors.push({ row: 1, field: required, message: `Required column "${required}" must be mapped.` });
    }
  }
  if (errors.length > 0) return { ok: false, rows: [], errors, totalRows: input.table.rows.length };

  const bandGroups = new Map<string, Array<{ rowNum: number; min: number; max: number }>>();
  const seenKeys = new Set<string>();

  for (let i = 0; i < input.table.rows.length; i += 1) {
    const raw = input.table.rows[i];
    const rowNum = i + 2;
    let rowFailed = false;
    const fail = (field: string, message: string) => {
      errors.push({ row: rowNum, field, message });
      rowFailed = true;
    };

    const rawProvider = applyMapping(raw, input.mapping, "provider");
    const providerId = matchProviderId(rawProvider, input.country);
    if (!providerId) {
      fail("provider", `Unknown provider "${rawProvider}" for ${input.country}.`);
    } else if (expectedProvider && providerId !== expectedProvider) {
      fail("provider", `Provider "${rawProvider}" does not match selected provider "${expectedProvider}".`);
    }

    const service = applyMapping(raw, input.mapping, "service");
    if (!service) fail("service", "service is required.");

    const originZoneRaw = applyMapping(raw, input.mapping, "origin_zone");
    const originZone = originZoneRaw || null;

    const destinationZone = applyMapping(raw, input.mapping, "destination_zone");
    if (!destinationZone) {
      fail("destination_zone", "destination_zone is required.");
    } else if (knownZoneSet && !knownZoneSet.has(destinationZone.toLowerCase())) {
      fail("destination_zone", `Unknown zone "${destinationZone}" (upload it in the zones card first).`);
    }

    const minW = parseStrictNumber(applyMapping(raw, input.mapping, "min_weight_kg"));
    let minWeightKg: number | null = null;
    if (!minW.blank) {
      if (!minW.ok || minW.value < 0) fail("min_weight_kg", "min_weight_kg must be a non-negative number.");
      else minWeightKg = minW.value;
    }

    const maxW = parseStrictNumber(applyMapping(raw, input.mapping, "max_weight_kg"));
    let maxWeightKg = 0;
    if (maxW.blank || !maxW.ok || maxW.value <= 0) {
      fail("max_weight_kg", "max_weight_kg is required and must be greater than 0.");
    } else {
      maxWeightKg = maxW.value;
    }

    if (minWeightKg !== null && maxWeightKg > 0 && minWeightKg > maxWeightKg) {
      fail("min_weight_kg", "min_weight_kg cannot exceed max_weight_kg.");
    }

    const baseP = parseStrictNumber(applyMapping(raw, input.mapping, "base_price"));
    let basePriceCents = 0;
    if (baseP.blank || !baseP.ok || baseP.value < 0) {
      fail("base_price", "base_price is required and cannot be negative.");
    } else {
      basePriceCents = Math.round(baseP.value * 100);
    }

    const extraP = parseStrictNumber(applyMapping(raw, input.mapping, "extra_per_kg"));
    let extraPerKgCents: number | null = null;
    if (!extraP.blank) {
      if (!extraP.ok || extraP.value < 0) fail("extra_per_kg", "extra_per_kg cannot be negative.");
      else extraPerKgCents = Math.round(extraP.value * 100);
    }

    const fuelP = parseStrictNumber(applyMapping(raw, input.mapping, "fuel_surcharge_pct"));
    let fuelSurchargePct: number | null = null;
    if (!fuelP.blank) {
      if (!fuelP.ok || fuelP.value < 0) fail("fuel_surcharge_pct", "fuel_surcharge_pct cannot be negative.");
      else fuelSurchargePct = fuelP.value;
    }

    const remoteP = parseStrictNumber(applyMapping(raw, input.mapping, "remote_surcharge"));
    let remoteSurchargeCents: number | null = null;
    if (!remoteP.blank) {
      if (!remoteP.ok || remoteP.value < 0) fail("remote_surcharge", "remote_surcharge cannot be negative.");
      else remoteSurchargeCents = Math.round(remoteP.value * 100);
    }

    const rawVat = applyMapping(raw, input.mapping, "vat_included");
    const vatIncluded = parseBool(rawVat);
    if (vatIncluded === null) {
      fail("vat_included", "vat_included is required (use true/false or yes/no).");
    }

    const currency = applyMapping(raw, input.mapping, "currency").toUpperCase();
    if (!currency) {
      fail("currency", "currency is required.");
    } else if (shopCurrency && currency !== shopCurrency) {
      fail("currency", `Currency "${currency}" does not match shop currency "${shopCurrency}".`);
    }

    const maxLen = parseStrictNumber(applyMapping(raw, input.mapping, "max_length_cm"));
    let maxLengthCm: number | null = null;
    if (!maxLen.blank) {
      if (!maxLen.ok || maxLen.value < 0) fail("max_length_cm", "max_length_cm cannot be negative.");
      else maxLengthCm = maxLen.value;
    }

    const maxGirth = parseStrictNumber(applyMapping(raw, input.mapping, "max_length_girth_cm"));
    let maxLengthGirthCm: number | null = null;
    if (!maxGirth.blank) {
      if (!maxGirth.ok || maxGirth.value < 0) fail("max_length_girth_cm", "max_length_girth_cm cannot be negative.");
      else maxLengthGirthCm = maxGirth.value;
    }

    const volDiv = parseStrictNumber(applyMapping(raw, input.mapping, "volumetric_divisor"));
    let volumetricDivisor: number | null = null;
    if (!volDiv.blank) {
      if (!volDiv.ok || volDiv.value <= 0) fail("volumetric_divisor", "volumetric_divisor must be greater than 0.");
      else volumetricDivisor = volDiv.value;
    }

    const minD = parseStrictNumber(applyMapping(raw, input.mapping, "min_days"));
    let minDays: number | null = null;
    if (!minD.blank) {
      if (!minD.ok || minD.value < 0 || !Number.isInteger(minD.value)) {
        fail("min_days", "min_days must be a non-negative integer.");
      } else {
        minDays = minD.value;
      }
    }

    const maxD = parseStrictNumber(applyMapping(raw, input.mapping, "max_days"));
    let maxDays: number | null = null;
    if (!maxD.blank) {
      if (!maxD.ok || maxD.value < 0 || !Number.isInteger(maxD.value)) {
        fail("max_days", "max_days must be a non-negative integer.");
      } else {
        maxDays = maxD.value;
      }
    }

    if (minDays !== null && maxDays !== null && minDays > maxDays) {
      fail("min_days", "min_days cannot exceed max_days.");
    }

    const effectiveFromRaw = applyMapping(raw, input.mapping, "effective_from");
    let effectiveFrom: string | null = null;
    if (effectiveFromRaw) {
      if (!isValidDateYmd(effectiveFromRaw)) {
        fail("effective_from", `Invalid date "${effectiveFromRaw}" (use YYYY-MM-DD).`);
      } else {
        effectiveFrom = effectiveFromRaw;
      }
    }

    const sourceUrlRaw = applyMapping(raw, input.mapping, "source_url");
    let sourceUrl: string | null = null;
    if (sourceUrlRaw) {
      const safe = safeWebUrl(sourceUrlRaw);
      if (!safe) fail("source_url", `Invalid URL "${sourceUrlRaw}" (use http:// or https://).`);
      else sourceUrl = safe;
    }

    if (rowFailed || !providerId || vatIncluded === null) continue;

    const effectiveMin = minWeightKg ?? 0;
    const dedupeKey = [
      providerId,
      service.toLowerCase(),
      (originZone ?? "").toLowerCase(),
      destinationZone.toLowerCase(),
      effectiveMin,
      maxWeightKg,
      effectiveFrom ?? "",
    ].join("|");
    if (seenKeys.has(dedupeKey)) {
      errors.push({ row: rowNum, field: "max_weight_kg", message: "Duplicate rate band row." });
      continue;
    }
    seenKeys.add(dedupeKey);

    const groupKey = [
      providerId,
      service.toLowerCase(),
      (originZone ?? "").toLowerCase(),
      destinationZone.toLowerCase(),
      effectiveFrom ?? "",
    ].join("|");
    const bucket = bandGroups.get(groupKey) ?? [];
    bucket.push({ rowNum, min: effectiveMin, max: maxWeightKg });
    bandGroups.set(groupKey, bucket);

    rows.push({
      provider: providerId,
      service,
      originZone,
      destinationZone,
      minWeightKg,
      maxWeightKg,
      basePriceCents,
      extraPerKgCents,
      fuelSurchargePct,
      remoteSurchargeCents,
      vatIncluded,
      currency,
      maxLengthCm,
      maxLengthGirthCm,
      volumetricDivisor,
      minDays,
      maxDays,
      effectiveFrom,
      sourceUrl,
    });
  }

  // Reject overlapping weight bands within the same (provider, service, origin, destination, effective_from).
  // Touching boundaries like [0, 1] and [1, 5] are allowed because the engine matches them deterministically.
  for (const group of bandGroups.values()) {
    const sorted = [...group].sort((a, b) => a.min - b.min || a.max - b.max);
    for (let i = 1; i < sorted.length; i += 1) {
      const prev = sorted[i - 1];
      const curr = sorted[i];
      if (curr.min < prev.max - 1e-9) {
        errors.push({
          row: curr.rowNum,
          field: "min_weight_kg",
          message: `Weight band ${curr.min}–${curr.max} kg overlaps with row ${prev.rowNum} (${prev.min}–${prev.max} kg).`,
        });
      }
    }
  }

  return { ok: errors.length === 0 && rows.length > 0, rows, errors, totalRows: input.table.rows.length };
}

function neutralizeCell(value: string): string {
  if (/^[=+\-@\t\r]/.test(value)) return `'${value}`;
  return value;
}

function csvEscape(value: string): string {
  const safe = neutralizeCell(value);
  if (/[",\r\n]/.test(safe)) return `"${safe.replace(/"/g, '""')}"`;
  return safe;
}

export function buildTemplateCsv(kind: CardImportKind): string {
  const headers = kind === "rates" ? [...RATE_CARD_COLUMNS] : [...ZONE_CARD_COLUMNS];
  const sample =
    kind === "rates"
      ? [
          "fargo", "Standard", "", "nairobi", "0", "1", "350", "100", "0", "0", "true", "KES", "100", "250", "5000", "1", "2", "2026-01-01", "",
        ]
      : ["fargo", "KE", "Nairobi", "Westlands", "nairobi", "false"];
  return `${headers.map(csvEscape).join(",")}\n${sample.map(csvEscape).join(",")}\n`;
}

export async function buildTemplateXlsx(kind: CardImportKind): Promise<Buffer> {
  const ExcelJS = await import("exceljs");
  const workbook = new ExcelJS.Workbook();
  const sheet = workbook.addWorksheet(kind === "rates" ? "Rates" : "Zones");
  const headers = kind === "rates" ? [...RATE_CARD_COLUMNS] : [...ZONE_CARD_COLUMNS];
  sheet.addRow(headers);
  const sample =
    kind === "rates"
      ? [
          "fargo", "Standard", "", "nairobi", 0, 1, 350, 100, 0, 0, true, "KES", 100, 250, 5000, 1, 2, "2026-01-01", "",
        ]
      : ["fargo", "KE", "Nairobi", "Westlands", "nairobi", false];
  sheet.addRow(sample.map((cell) => (typeof cell === "string" ? neutralizeCell(cell) : cell)));
  sheet.getRow(1).font = { bold: true };
  headers.forEach((h, idx) => {
    sheet.getColumn(idx + 1).width = Math.max(14, h.length + 2);
  });
  const arrayBuffer = await workbook.xlsx.writeBuffer();
  return Buffer.from(arrayBuffer);
}
