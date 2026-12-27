import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readStaffContext } from "@/lib/ai-studio/guard";
import { ADMIN_COOKIE, STORE_ADMIN_COOKIE, readStoreSession, verifyPlatformSession } from "@/lib/auth";
import {
  autoMapColumns,
  MAX_IMPORT_FILE_BYTES,
  parseCsvTable,
  parseXlsxTable,
  RATE_CARD_COLUMNS,
  validateRateImport,
  validateZoneImport,
  ZONE_CARD_COLUMNS,
  type CardImportKind,
} from "@/lib/delivery-cards";
import {
  importRateCardVersion,
  importZoneCardVersion,
  listActiveZoneNames,
} from "@/lib/db/delivery-cards";
import { getStoreById } from "@/lib/db/queries";
import { providerCatalogueForCountry } from "@/lib/delivery-providers";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authorizeStoreEditor(storeId: string): Promise<{ ok: true; actor: string } | { ok: false }> {
  const jar = await cookies();
  if (await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value)) {
    return { ok: true, actor: "platform-admin" };
  }
  const staff = await readStaffContext("either");
  if (staff?.storeId === storeId) {
    return { ok: true, actor: staff.userId };
  }
  const session = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  const store = await getStoreById(storeId);
  if (session && session.storeId === storeId && store?.adminAccessEnabled) {
    return { ok: true, actor: `store:${storeId}` };
  }
  return { ok: false };
}

function isSameOrigin(request: NextRequest): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;
  const host = request.headers.get("x-forwarded-host") || request.headers.get("host");
  if (!host) return true;
  try {
    return new URL(origin).host === host;
  } catch {
    return false;
  }
}

export async function POST(request: NextRequest) {
  if (!isSameOrigin(request)) {
    return NextResponse.json({ error: "Invalid origin" }, { status: 403 });
  }
  let formData: FormData;
  try {
    formData = await request.formData();
  } catch {
    return NextResponse.json({ error: "Invalid multipart form upload" }, { status: 400 });
  }

  const storeId = String(formData.get("storeId") ?? "").trim();
  const providerId = String(formData.get("providerId") ?? "").trim().toLowerCase();
  const kindRaw = String(formData.get("kind") ?? "").trim().toLowerCase();
  const modeRaw = String(formData.get("mode") ?? "preview").trim().toLowerCase();
  const mappingRaw = String(formData.get("mapping") ?? "").trim();
  const file = formData.get("file");

  if (!storeId) return NextResponse.json({ error: "storeId is required" }, { status: 400 });
  const auth = await authorizeStoreEditor(storeId);
  if (!auth.ok) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const store = await getStoreById(storeId);
  if (!store) return NextResponse.json({ error: "Store not found" }, { status: 404 });

  if (kindRaw !== "rates" && kindRaw !== "zones") {
    return NextResponse.json({ error: "kind must be rates or zones" }, { status: 400 });
  }
  const kind: CardImportKind = kindRaw;
  const mode = modeRaw === "commit" ? "commit" : "preview";

  const catalogue = providerCatalogueForCountry(store.country);
  if (!providerId || !catalogue.some((p) => p.id === providerId)) {
    return NextResponse.json(
      { error: `Select a valid ${store.country} delivery provider before uploading.` },
      { status: 400 },
    );
  }

  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Choose a CSV or XLSX file to upload." }, { status: 400 });
  }
  if (file.size <= 0) {
    return NextResponse.json({ error: "The uploaded file is empty." }, { status: 400 });
  }
  if (file.size > MAX_IMPORT_FILE_BYTES) {
    return NextResponse.json({ error: "File is too large (max 5 MB)." }, { status: 400 });
  }

  const lowerName = file.name.toLowerCase();
  if (lowerName.endsWith(".xls")) {
    return NextResponse.json(
      { error: "Legacy .xls files are not supported. Save the file as .xlsx or .csv and upload again." },
      { status: 400 },
    );
  }
  if (!lowerName.endsWith(".csv") && !lowerName.endsWith(".xlsx")) {
    return NextResponse.json({ error: "Only .csv and .xlsx files are supported." }, { status: 400 });
  }

  let table;
  try {
    const buffer = Buffer.from(await file.arrayBuffer());
    table = lowerName.endsWith(".xlsx") ? await parseXlsxTable(buffer) : parseCsvTable(buffer.toString("utf-8"));
  } catch (error) {
    console.error("Delivery card parse failed", error);
    return NextResponse.json({ error: "Could not read the spreadsheet. Check the file format." }, { status: 400 });
  }

  if (table.headers.length === 0) {
    return NextResponse.json({ error: "No column headers found in the file." }, { status: 400 });
  }

  let mapping: Record<string, string> = autoMapColumns(table.headers, kind);
  if (mappingRaw) {
    try {
      const parsed = JSON.parse(mappingRaw);
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        const clean: Record<string, string> = {};
        const headerSet = new Set(table.headers);
        const allowed = new Set<string>(kind === "rates" ? RATE_CARD_COLUMNS : ZONE_CARD_COLUMNS);
        for (const [key, val] of Object.entries(parsed)) {
          if (allowed.has(key) && typeof val === "string" && headerSet.has(val)) {
            clean[key] = val;
          }
        }
        mapping = clean;
      }
    } catch {
      return NextResponse.json({ error: "Invalid column mapping payload." }, { status: 400 });
    }
  }

  if (kind === "zones") {
    const validation = validateZoneImport({
      table,
      mapping,
      country: store.country,
      expectedProviderId: providerId,
    });
    if (mode === "preview" || !validation.ok) {
      return NextResponse.json({
        ok: validation.ok,
        kind,
        headers: table.headers,
        mapping,
        totalRows: validation.totalRows,
        validCount: validation.rows.length,
        errors: validation.errors.slice(0, 200),
        preview: validation.rows.slice(0, 25),
      }, { status: mode === "commit" && !validation.ok ? 400 : 200 });
    }
    const created = await importZoneCardVersion({
      storeId: store.id,
      providerId,
      sourceFilename: file.name,
      importedBy: auth.actor,
      zones: validation.rows,
    });
    return NextResponse.json({ ok: true, committed: true, kind, ...created });
  }

  const knownZones = await listActiveZoneNames(store.id, providerId);
  const validation = validateRateImport({
    table,
    mapping,
    country: store.country,
    currency: store.currency,
    expectedProviderId: providerId,
    knownZones: knownZones.length > 0 ? knownZones : null,
  });
  if (mode === "preview" || !validation.ok) {
    return NextResponse.json({
      ok: validation.ok,
      kind,
      headers: table.headers,
      mapping,
      totalRows: validation.totalRows,
      validCount: validation.rows.length,
      errors: validation.errors.slice(0, 200),
      preview: validation.rows.slice(0, 25),
      zonesMissingWarning: knownZones.length === 0 ? "No active zones uploaded yet for this provider. Upload zones first so destination zones can be checked and matched at checkout." : null,
    }, { status: mode === "commit" && !validation.ok ? 400 : 200 });
  }

  const created = await importRateCardVersion({
    storeId: store.id,
    providerId,
    currency: store.currency,
    sourceFilename: file.name,
    importedBy: auth.actor,
    rows: validation.rows,
  });
  return NextResponse.json({ ok: true, committed: true, kind, ...created });
}
