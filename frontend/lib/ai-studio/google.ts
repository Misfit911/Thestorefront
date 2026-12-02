import { createPublicKey, verify } from "node:crypto";
import { base64urlDecode } from "@/lib/ai-studio/crypto";
import { acceptGoogleIdentity, type GoogleIdentity } from "@/lib/ai-studio/google-claims";

type Cert = JsonWebKey & { kid?: string };

let certCache: { keys: Cert[]; expires: number } | null = null;

async function googleCerts() {
  if (certCache && certCache.expires > Date.now()) return certCache.keys;
  const response = await fetch("https://www.googleapis.com/oauth2/v3/certs");
  if (!response.ok) throw new Error("GOOGLE_CERTS");
  const json = (await response.json()) as { keys?: Cert[] };
  certCache = { keys: json.keys ?? [], expires: Date.now() + 60 * 60 * 1000 };
  return certCache.keys;
}

export async function verifyGoogleIdToken(idToken: string, clientId: string, nonce: string): Promise<GoogleIdentity | null> {
  const [headerPart, payloadPart, signaturePart] = idToken.split(".");
  if (!headerPart || !payloadPart || !signaturePart) return null;
  let header: { alg?: string; kid?: string };
  let claims: Parameters<typeof acceptGoogleIdentity>[0];
  try {
    header = JSON.parse(new TextDecoder().decode(base64urlDecode(headerPart))) as { alg?: string; kid?: string };
    claims = JSON.parse(new TextDecoder().decode(base64urlDecode(payloadPart))) as Parameters<typeof acceptGoogleIdentity>[0];
  } catch {
    return null;
  }
  if (header.alg !== "RS256" || !header.kid) return null;
  const cert = (await googleCerts()).find((key) => key.kid === header.kid);
  if (!cert) return null;
  const publicKey = createPublicKey({ key: cert, format: "jwk" });
  const valid = verify(
    "RSA-SHA256",
    Buffer.from(`${headerPart}.${payloadPart}`),
    publicKey,
    Buffer.from(base64urlDecode(signaturePart)),
  );
  if (!valid) return null;
  return acceptGoogleIdentity(claims, clientId, nonce);
}
