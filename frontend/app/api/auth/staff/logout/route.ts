import { clearStaffCookie } from "@/lib/ai-studio/guard";
import { sha256Hex } from "@/lib/ai-studio/crypto";
import { revokeTokenHash } from "@/lib/db/ai-studio";

export const runtime = "nodejs";

export async function POST() {
  const token = await clearStaffCookie("commerce");
  if (token) await revokeTokenHash(sha256Hex(token));
  return Response.json({ ok: true });
}
