import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { GOOGLE_STATE_COOKIE, readStaffState, STAFF_COOKIE } from "@/lib/ai-studio/crypto";
import { staffFitsStudio } from "@/lib/ai-studio/guard";
import { verifyGoogleIdToken } from "@/lib/ai-studio/google";
import { linkGoogleAccount, openStaffSession } from "@/lib/db/ai-studio";
import { siteOrigin } from "@/lib/site";
import { clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

function back(returnTo: string, error: string) {
  const url = new URL(returnTo, siteOrigin());
  url.searchParams.set("staffError", error);
  const response = NextResponse.redirect(url);
  response.cookies.delete(GOOGLE_STATE_COOKIE);
  return response;
}

export async function GET(request: Request) {
  const secret = process.env.SESSION_SECRET;
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
  const jar = await cookies();
  const saved = secret ? await readStaffState(secret, jar.get(GOOGLE_STATE_COOKIE)?.value) : null;
  const returnTo = saved?.returnTo ?? "/admin?tab=ai-studio";
  if (!secret || !clientId || !clientSecret || !saved) return back(returnTo, "google");
  const url = new URL(request.url);
  if (!saved.state || url.searchParams.get("state") !== saved.state || url.searchParams.get("error")) {
    return back(returnTo, "google");
  }
  const code = url.searchParams.get("code");
  if (!code) return back(returnTo, "google");
  const studio = saved.studio === "store" && saved.storeId ? { kind: "store" as const, storeId: saved.storeId } : { kind: "platform" as const };
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${siteOrigin()}/api/auth/staff/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) return back(returnTo, "google");
    const tokens = (await tokenResponse.json()) as { id_token?: string };
    if (!tokens.id_token) return back(returnTo, "google");
    const identity = await verifyGoogleIdToken(tokens.id_token, clientId, saved.nonce);
    if (!identity) return back(returnTo, "google");
    const linked = await linkGoogleAccount(identity);
    if (!linked.user) return back(returnTo, linked.decision === "unknown" ? "unknown" : "denied");
    if (!staffFitsStudio(linked.user, studio)) return back(returnTo, "denied");
    const session = await openStaffSession({
      userId: linked.user.id,
      userAgent: request.headers.get("user-agent") ?? "",
      ip: clientIp(request.headers.get("x-forwarded-for")),
    });
    const redirect = NextResponse.redirect(new URL(returnTo, siteOrigin()));
    redirect.cookies.delete(GOOGLE_STATE_COOKIE);
    redirect.cookies.set(STAFF_COOKIE, session.token, {
      httpOnly: true,
      sameSite: "strict",
      secure: process.env.NODE_ENV === "production",
      path: "/",
      maxAge: 60 * 60 * 12,
    });
    return redirect;
  } catch {
    console.error("staff google");
    return back(returnTo, "google");
  }
}
