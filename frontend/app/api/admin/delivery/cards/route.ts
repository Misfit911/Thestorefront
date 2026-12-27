import { NextRequest, NextResponse } from "next/server";
import { cookies } from "next/headers";
import { readStaffContext } from "@/lib/ai-studio/guard";
import { ADMIN_COOKIE, STORE_ADMIN_COOKIE, readStoreSession, verifyPlatformSession } from "@/lib/auth";
import { listStoreCardVersions } from "@/lib/db/delivery-cards";
import { getStoreById } from "@/lib/db/queries";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

async function authorizeStoreAdmin(storeId: string) {
  const jar = await cookies();
  if (await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value)) return true;
  const staff = await readStaffContext("either");
  if (staff?.storeId === storeId) return true;
  const session = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  const store = await getStoreById(storeId);
  return Boolean(session && session.storeId === storeId && store?.adminAccessEnabled);
}

export async function GET(request: NextRequest) {
  const storeId = (request.nextUrl.searchParams.get("storeId") ?? "").trim();
  if (!storeId) {
    return NextResponse.json({ error: "storeId is required" }, { status: 400 });
  }
  if (!(await authorizeStoreAdmin(storeId))) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }
  const versions = await listStoreCardVersions(storeId);
  return NextResponse.json({ versions });
}
