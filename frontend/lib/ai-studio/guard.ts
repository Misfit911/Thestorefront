import { cookies } from "next/headers";
import { ADMIN_COOKIE, readStoreSession, STORE_ADMIN_COOKIE, verifyPlatformSession } from "@/lib/auth";
import { STAFF_COOKIE, sha256Hex } from "@/lib/ai-studio/crypto";
import { canGenerate, canManageAiSettings, type StaffRole } from "@/lib/ai-studio/roles";
import { staffByTokenHash } from "@/lib/db/ai-studio";
import { getStoreById } from "@/lib/db/queries";

export type StudioContext = { kind: "platform" } | { kind: "store"; storeId: string };

export type StaffContext = {
  sessionId: string;
  userId: string;
  email: string;
  fullName: string;
  role: StaffRole;
  storeId: string | null;
};

export function denied(message: string, status: number) {
  return Response.json({ error: message }, { status });
}

export async function readStudioContext(): Promise<StudioContext | null> {
  const jar = await cookies();
  if (await verifyPlatformSession(jar.get(ADMIN_COOKIE)?.value)) return { kind: "platform" };
  const session = await readStoreSession(jar.get(STORE_ADMIN_COOKIE)?.value);
  if (!session) return null;
  const store = await getStoreById(session.storeId);
  if (!store?.adminAccessEnabled || store.slug !== session.slug) return null;
  return { kind: "store", storeId: store.id };
}

export async function readStaffContext(): Promise<StaffContext | null> {
  const jar = await cookies();
  const token = jar.get(STAFF_COOKIE)?.value;
  if (!token) return null;
  return staffByTokenHash(sha256Hex(token));
}

export async function setStaffCookie(token: string) {
  const jar = await cookies();
  jar.set(STAFF_COOKIE, token, {
    httpOnly: true,
    sameSite: "strict",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
}

export async function clearStaffCookie() {
  const jar = await cookies();
  const token = jar.get(STAFF_COOKIE)?.value;
  jar.delete(STAFF_COOKIE);
  return token ?? null;
}

export function staffFitsStudio(staff: { role: StaffRole; storeId: string | null }, studio: StudioContext) {
  if (staff.role === "owner") {
    if (!staff.storeId) return studio.kind === "platform";
    return studio.kind === "store" && studio.storeId === staff.storeId;
  }
  if (studio.kind === "store") return staff.storeId === studio.storeId;
  return true;
}

export async function requireStudio() {
  const studio = await readStudioContext();
  if (!studio) return { ok: false as const, response: denied("Sign in to Studio first", 401) };
  return { ok: true as const, studio };
}

export async function requireStaff() {
  const gate = await requireStudio();
  if (!gate.ok) return gate;
  const staff = await readStaffContext();
  if (!staff) return { ok: false as const, response: denied("Sign in to AI Product Studio", 401) };
  if (!staffFitsStudio(staff, gate.studio)) {
    return { ok: false as const, response: denied("This account cannot be used in this studio", 403) };
  }
  if (!canGenerate(staff.role)) return { ok: false as const, response: denied("This account cannot use AI Product Studio", 403) };
  return { ok: true as const, studio: gate.studio, staff };
}

export async function requireOwner() {
  const gate = await requireStaff();
  if (!gate.ok) return gate;
  if (!canManageAiSettings(gate.staff.role)) {
    return { ok: false as const, response: denied("Only the owner can change this", 403) };
  }
  return gate;
}
