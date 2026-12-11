import { createCipheriv, createDecipheriv, createHash, randomBytes, timingSafeEqual } from "node:crypto";

const encoder = new TextEncoder();

export const STAFF_COOKIE = "nn_staff";
export const COMMERCE_COOKIE = "nn_commerce";
export const GOOGLE_STATE_COOKIE = "nn_staff_google";

export function sha256Hex(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function randomToken() {
  return base64url(randomBytes(32));
}

export function base64url(bytes: Uint8Array) {
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/g, "");
}

export function base64urlDecode(value: string) {
  const padded = value.replace(/-/g, "+").replace(/_/g, "/").padEnd(Math.ceil(value.length / 4) * 4, "=");
  const binary = atob(padded);
  const bytes = new Uint8Array(binary.length);
  for (let index = 0; index < binary.length; index += 1) bytes[index] = binary.charCodeAt(index);
  return bytes;
}

export function credentialsKey() {
  const raw = process.env.AI_CREDENTIALS_KEY?.trim();
  if (!raw) throw new Error("AI_CREDENTIALS_KEY is not configured");
  const key = Buffer.from(raw, "base64");
  if (key.length !== 32) throw new Error("AI_CREDENTIALS_KEY must be 32 bytes of base64");
  return key;
}

export function encryptSecret(plaintext: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", credentialsKey(), iv);
  const ciphertext = Buffer.concat([cipher.update(plaintext, "utf8"), cipher.final()]);
  const authTag = cipher.getAuthTag();
  return {
    ciphertext: ciphertext.toString("base64"),
    iv: iv.toString("base64"),
    authTag: authTag.toString("base64"),
    keyVersion: 1,
  };
}

export function decryptSecret(input: { ciphertext: string; iv: string; authTag: string }) {
  const decipher = createDecipheriv("aes-256-gcm", credentialsKey(), Buffer.from(input.iv, "base64"));
  decipher.setAuthTag(Buffer.from(input.authTag, "base64"));
  const plaintext = Buffer.concat([
    decipher.update(Buffer.from(input.ciphertext, "base64")),
    decipher.final(),
  ]);
  return plaintext.toString("utf8");
}

export function secretsMatch(left: string, right: string) {
  const a = Buffer.from(left);
  const b = Buffer.from(right);
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

async function hmac(secret: string, value: string) {
  const key = await crypto.subtle.importKey("raw", encoder.encode(secret), { name: "HMAC", hash: "SHA-256" }, false, ["sign"]);
  const signature = await crypto.subtle.sign("HMAC", key, encoder.encode(value));
  return base64url(new Uint8Array(signature));
}

export async function signStaffState(
  secret: string,
  payload: { state: string; nonce: string; returnTo: string; studio: "platform" | "store" | "signup" | "signin"; storeId: string | null; shopName?: string; industry?: string; country?: string; plan?: string },
) {
  const body = base64url(
    encoder.encode(JSON.stringify({ ...payload, exp: Date.now() + 10 * 60 * 1000 })),
  );
  return `${body}.${await hmac(secret, body)}`;
}

export async function readStaffState(secret: string, token: string | undefined | null) {
  if (!token) return null;
  const [payload, signature] = token.split(".");
  if (!payload || !signature) return null;
  const expected = await hmac(secret, payload);
  if (!secretsMatch(expected, signature)) return null;
  try {
    const json = JSON.parse(new TextDecoder().decode(base64urlDecode(payload))) as {
      state?: string;
      nonce?: string;
      returnTo?: string;
      studio?: string;
      storeId?: string | null;
      shopName?: string;
      industry?: string;
      country?: string;
      plan?: string;
      exp?: number;
    };
    if (!json.state || !json.nonce || !json.returnTo || typeof json.exp !== "number" || json.exp <= Date.now()) return null;
    if (json.studio !== "platform" && json.studio !== "store" && json.studio !== "signup" && json.studio !== "signin") return null;
    if (json.studio === "store" && !json.storeId) return null;
    return {
      state: json.state,
      nonce: json.nonce,
      returnTo: json.returnTo,
      studio: json.studio,
      storeId: json.studio === "store" ? json.storeId ?? null : null,
      shopName: typeof json.shopName === "string" ? json.shopName : "",
      industry: typeof json.industry === "string" ? json.industry : "",
      country: typeof json.country === "string" ? json.country : "",
      plan: typeof json.plan === "string" ? json.plan : "",
    };
  } catch {
    return null;
  }
}

export function safeReturnPath(value: string | null) {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return "/admin?tab=ai-studio";
  return value;
}
