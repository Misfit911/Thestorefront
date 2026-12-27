import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readStaffContext } from "@/lib/ai-studio/guard";
import { ADMIN_COOKIE, STORE_ADMIN_COOKIE, readStoreSession, verifyPlatformSession } from "@/lib/auth";
import { buildTemplateCsv, buildTemplateXlsx, type CardImportKind } from "@/lib/delivery-cards";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function isAuthorizedAdmin(): Promise<boolean> {
  const jar = await cookies();
  if (await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value)) return true;
  const staff = await readStaffContext("either");
  if (staff) return true;
  const storeSession = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  return Boolean(storeSession);
}

export async function GET(request: NextRequest) {
  if (!(await isAuthorizedAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const kindParam = request.nextUrl.searchParams.get("kind");
  const formatParam = request.nextUrl.searchParams.get("format");
  const kind: CardImportKind = kindParam === "zones" ? "zones" : "rates";
  const format = formatParam === "xlsx" ? "xlsx" : "csv";

  if (format === "xlsx") {
    const buffer = await buildTemplateXlsx(kind);
    return new NextResponse(new Uint8Array(buffer), {
      status: 200,
      headers: {
        "Content-Type": "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        "Content-Disposition": `attachment; filename="delivery-${kind}-template.xlsx"`,
        "Cache-Control": "no-store",
      },
    });
  }

  const csv = buildTemplateCsv(kind);
  return new NextResponse(csv, {
    status: 200,
    headers: {
      "Content-Type": "text/csv; charset=utf-8",
      "Content-Disposition": `attachment; filename="delivery-${kind}-template.csv"`,
      "Cache-Control": "no-store",
    },
  });
}
