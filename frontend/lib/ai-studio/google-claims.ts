export type GoogleIdentity = { sub: string; email: string };

export function acceptGoogleIdentity(
  claims: {
    aud?: string | string[];
    iss?: string;
    exp?: number;
    email?: string;
    email_verified?: boolean | string;
    sub?: string;
    nonce?: string;
  },
  clientId: string,
  nonce: string,
  now = Date.now(),
): GoogleIdentity | null {
  const audiences = Array.isArray(claims.aud) ? claims.aud : [claims.aud];
  const verified = claims.email_verified === true || claims.email_verified === "true";
  if (!claims.sub || !claims.email || !verified) return null;
  if (!audiences.includes(clientId)) return null;
  if (claims.iss !== "https://accounts.google.com" && claims.iss !== "accounts.google.com") return null;
  if (typeof claims.exp !== "number" || claims.exp * 1000 <= now) return null;
  if (!claims.nonce || claims.nonce !== nonce) return null;
  return { sub: claims.sub, email: claims.email.trim().toLowerCase() };
}

export type GoogleLink = "match-sub" | "link-email" | "unknown" | "disabled" | "conflict";

export function googleLinkDecision(
  users: { email: string; googleSub: string | null; disabledAt: Date | string | null }[],
  identity: GoogleIdentity,
): GoogleLink {
  const bySub = users.find((user) => user.googleSub === identity.sub);
  if (bySub) return bySub.disabledAt ? "disabled" : "match-sub";
  const byEmail = users.find((user) => user.email.trim().toLowerCase() === identity.email);
  if (!byEmail) return "unknown";
  if (byEmail.disabledAt) return "disabled";
  if (byEmail.googleSub && byEmail.googleSub !== identity.sub) return "conflict";
  return "link-email";
}
