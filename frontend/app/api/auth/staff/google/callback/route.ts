import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { inArray } from "drizzle-orm";
import { GOOGLE_STATE_COOKIE, readStaffState } from "@/lib/ai-studio/crypto";
import { setStaffCookie, staffFitsStudio } from "@/lib/ai-studio/guard";
import { verifyGoogleIdToken } from "@/lib/ai-studio/google";
import { linkGoogleAccount, openStaffSession } from "@/lib/db/ai-studio";
import { createTrialShop } from "@/lib/commerce/accounts";
import { getStoreById } from "@/lib/db/queries";
import { db } from "@/lib/db";
import { stores } from "@/lib/db/schema";
import { authOrigin } from "@/lib/site";
import { clientIp } from "@/lib/rate-limit";

export const runtime = "nodejs";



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
  const url = new URL(request.url);
  const shopFlow = saved?.studio === "signup" || saved?.studio === "signin" || saved?.studio === "store";
  const returnTo = saved?.returnTo ?? (shopFlow ? "/studio" : "/admin?tab=ai-studio");
  const origin = authOrigin(request);
  console.info("[staff-google] callback", { host: url.host, origin, shopFlow, hasState: Boolean(saved) });
  if (!secret || !clientId || !clientSecret || !saved) return back(returnTo, "google", origin);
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
    const shopFlow = saved.studio === "signup" || saved.studio === "signin" || saved.studio === "store";
    const linked = await linkGoogleAccount(identity, { shop: shopFlow, storeId: saved.storeId });
    if (linked.decision === "choose") {
      if (shopFlow && linked.choices.length > 1) {
        const shops = await db
          .select({ id: stores.id, name: stores.companyName, slug: stores.slug })
          .from(stores)
          .where(inArray(stores.id, linked.choices.map((c) => c.storeId)));
        const url = new URL("/studio", origin);
        url.searchParams.set("choose", "1");
        url.searchParams.set("email", identity.email);
        // pass shops as base64 payload (no secrets) for UI picker
        url.searchParams.set("shops", Buffer.from(JSON.stringify(shops)).toString("base64url"));
        console.info("[staff-google] multi-shop choose", { count: shops.length });
        const res = NextResponse.redirect(url);
        res.cookies.delete(GOOGLE_STATE_COOKIE);
        return res;
      }
      return back("/studio", "choose", origin);
    }
    let user = linked.user;
    if (!user && linked.decision === "unknown") {
      if (saved.studio === "signin") return back("/studio", "unknown", origin);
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
      if ("error" in created) return back("/studio", "google", origin);
      const session = await openStaffSession({
        userId: created.userId,
        userAgent: request.headers.get("user-agent") ?? "",
        ip: clientIp(request.headers.get("x-forwarded-for")),
      });
      const redirect = NextResponse.redirect(new URL(`/${created.slug}/studio`, origin));
      redirect.cookies.delete(GOOGLE_STATE_COOKIE);
      await setStaffCookie(session.token, false, "commerce", redirect);
      console.info("[staff-google] signup session created", { shopFlow, host: url.host, dest: `/${created.slug}/studio` });
      return redirect;
    }
    if (!user) return back(shopFlow ? "/studio" : returnTo, linked.decision === "unknown" ? "unknown" : "denied", origin);
    if (shopFlow) {
      if (!user.storeId) return back("/studio", "denied", origin);
      if (saved.studio === "store" && saved.storeId && user.storeId !== saved.storeId) return back("/studio", "denied", origin);
    } else if (!staffFitsStudio(user, studio)) {
      return back(returnTo, "denied", origin);
    }
    const destination = (shopFlow || (user.storeId && !staffFitsStudio(user, studio))) && user.storeId ? await shopStudio(user.storeId) : returnTo;
    const session = await openStaffSession({
      userId: user.id,
      userAgent: request.headers.get("user-agent") ?? "",
      ip: clientIp(request.headers.get("x-forwarded-for")),
    });
    const redirect = NextResponse.redirect(new URL(destination, origin));
    redirect.cookies.delete(GOOGLE_STATE_COOKIE);
    await setStaffCookie(session.token, false, user.storeId ? "commerce" : "platform", redirect);
    console.info("[staff-google] session created", { shopFlow, host: url.host, dest: destination, scope: user.storeId ? "commerce" : "platform" });
    return redirect;
  } catch {
    console.error("staff google");
    return back(shopFlow ? "/studio" : returnTo, "google", origin);
  }
}
