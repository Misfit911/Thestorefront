import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { COMMERCE_COOKIE, GOOGLE_STATE_COOKIE, readStaffState, STAFF_COOKIE } from "@/lib/ai-studio/crypto";
import { staffFitsStudio } from "@/lib/ai-studio/guard";
import { verifyGoogleIdToken } from "@/lib/ai-studio/google";
import { linkGoogleAccount, openStaffSession } from "@/lib/db/ai-studio";
import { createTrialShop } from "@/lib/commerce/accounts";
import { getStoreById } from "@/lib/db/queries";
import { authOrigin } from "@/lib/site";
import { clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";

const staffCookie = {
  httpOnly: true,
  sameSite: "strict" as const,
  secure: process.env.NODE_ENV === "production",
  path: "/",
  maxAge: 60 * 60 * 12,
};

function googleName(idToken: string) {
  try {
    const payload = JSON.parse(Buffer.from(idToken.split(".")[1] ?? "", "base64url").toString("utf8")) as { name?: string };
    return typeof payload.name === "string" ? payload.name.trim() : "";
  } catch {
    return "";
  }
}

async function shopStudio(storeId: string) {
  const store = await getStoreById(storeId);
  return store ? `/${store.slug}/studio` : "/studio";
}

function back(returnTo: string, error: string, origin: string) {
  const url = new URL(returnTo, origin);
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
  const origin = authOrigin(request);
  if (!secret || !clientId || !clientSecret || !saved) return back(returnTo, "google", origin);
  const url = new URL(request.url);
  if (!saved.state || url.searchParams.get("state") !== saved.state || url.searchParams.get("error")) {
    return back(returnTo, "google", origin);
  }
  const code = url.searchParams.get("code");
  if (!code) return back(returnTo, "google", origin);
  const studio = saved.studio === "store" && saved.storeId ? { kind: "store" as const, storeId: saved.storeId } : { kind: "platform" as const };
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "content-type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code,
        client_id: clientId,
        client_secret: clientSecret,
        redirect_uri: `${origin}/api/auth/staff/google/callback`,
        grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) return back(returnTo, "google", origin);
    const tokens = (await tokenResponse.json()) as { id_token?: string };
    if (!tokens.id_token) return back(returnTo, "google", origin);
    const identity = await verifyGoogleIdToken(tokens.id_token, clientId, saved.nonce);
    if (!identity) return back(returnTo, "google", origin);
    const shopSignIn = saved.studio === "signup" || saved.studio === "signin" || saved.studio === "store";
    const linked = await linkGoogleAccount(identity, { shop: shopSignIn, storeId: saved.storeId });
    if (linked.decision === "choose") return back(returnTo, "choose", origin);
    let user = linked.user;
    if (!user && linked.decision === "unknown") {
      if (saved.studio === "signin") return back(returnTo, "unknown", origin);
      const shopName = saved.shopName?.trim() ?? "";
      if (saved.studio === "signup" && shopName.length < 2) return back("/studio", "shop", origin);
      const created = await createTrialShop({
        fullName: googleName(tokens.id_token) || identity.email,
        email: identity.email,
        password: null,
        shopName: shopName || googleName(tokens.id_token) || "Shop",
        googleSub: identity.sub,
        industry: saved.industry,
        country: saved.country,
        plan: saved.plan,
        verified: true,
      });
      if ("error" in created) return back(returnTo, "google", origin);
      const session = await openStaffSession({
        userId: created.userId,
        userAgent: request.headers.get("user-agent") ?? "",
        ip: clientIp(request.headers.get("x-forwarded-for")),
      });
      const redirect = NextResponse.redirect(new URL(`/${created.slug}/studio`, origin));
      redirect.cookies.delete(GOOGLE_STATE_COOKIE);
      redirect.cookies.set(COMMERCE_COOKIE, session.token, staffCookie);
      return redirect;
    }
    if (!user) return back(returnTo, linked.decision === "unknown" ? "unknown" : "denied", origin);
    if (shopSignIn) {
      if (!user.storeId) return back(returnTo, "denied", origin);
      if (saved.studio === "store" && saved.storeId && user.storeId !== saved.storeId) return back(returnTo, "denied", origin);
    } else if (!staffFitsStudio(user, studio)) {
      return back(returnTo, "denied", origin);
    }
    const destination = (saved.studio === "signup" || saved.studio === "signin") && user.storeId ? await shopStudio(user.storeId) : returnTo;
    const session = await openStaffSession({
      userId: user.id,
      userAgent: request.headers.get("user-agent") ?? "",
      ip: clientIp(request.headers.get("x-forwarded-for")),
    });
    const redirect = NextResponse.redirect(new URL(destination, origin));
    redirect.cookies.delete(GOOGLE_STATE_COOKIE);
    redirect.cookies.set(shopSignIn ? COMMERCE_COOKIE : STAFF_COOKIE, session.token, staffCookie);
    return redirect;
  } catch {
    console.error("staff google");
    return back(returnTo, "google", origin);
  }
}
