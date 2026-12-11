import { NextResponse } from "next/server";
import { GOOGLE_STATE_COOKIE, randomToken, safeReturnPath, signStaffState } from "@/lib/ai-studio/crypto";
import { readStudioContext } from "@/lib/ai-studio/guard";
import { authOrigin } from "@/lib/site";

export const runtime = "nodejs";

export async function GET(request: Request) {
  const url = new URL(request.url);
  const intent = url.searchParams.get("intent");
  const signup = intent === "signup";
  const signin = intent === "signin";
  const shopName = url.searchParams.get("shopName")?.trim() ?? "";
  const studio = await readStudioContext();
  if (signup && shopName.length < 2) return NextResponse.redirect(new URL("/studio?staffError=shop", authOrigin(request)));
  if (!studio && !signup && !signin) return NextResponse.redirect(new URL("/admin/login", authOrigin(request)));
  const clientId = process.env.GOOGLE_CLIENT_ID;
  const secret = process.env.SESSION_SECRET;
  if (!clientId || !process.env.GOOGLE_CLIENT_SECRET || !secret) {
    return NextResponse.json({ error: "Google sign-in is not configured" }, { status: 503 });
  }
  const state = randomToken();
  const nonce = randomToken();
  const returnTo = safeReturnPath(url.searchParams.get("return") ?? (signup || signin ? "/studio" : null));
  const response = NextResponse.redirect(googleUrl(clientId, state, nonce, authOrigin(request)));
  response.cookies.set(GOOGLE_STATE_COOKIE, await signStaffState(secret, {
    state,
    nonce,
    returnTo,
    studio: signup ? "signup" : signin ? "signin" : studio?.kind ?? "platform",
    storeId: studio?.kind === "store" ? studio.storeId : null,
    shopName: signup ? shopName : "",
    industry: signup ? url.searchParams.get("industry") ?? "" : "",
    country: signup ? url.searchParams.get("country") ?? "" : "",
    plan: signup ? url.searchParams.get("plan") ?? "" : "",
  }), {
    httpOnly: true,
    sameSite: "lax",
    secure: process.env.NODE_ENV === "production",
    path: "/",
    maxAge: 600,
  });
  return response;
}

function googleUrl(clientId: string, state: string, nonce: string, origin: string) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", clientId);
  url.searchParams.set("redirect_uri", `${origin}/api/auth/staff/google/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  url.searchParams.set("nonce", nonce);
  url.searchParams.set("prompt", "select_account");
  return url;
}
