import { requireCommerce } from "@/lib/commerce/access";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";
import { clearStaffCookie } from "@/lib/ai-studio/guard";
import { sha256Hex } from "@/lib/ai-studio/crypto";
import { revokeTokenHash } from "@/lib/db/ai-studio";
import { deleteStore } from "@/lib/db/mutations";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

export async function DELETE(_request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    slug = (await context.params).slug;
    const access = await requireCommerce(slug);
    if (!access.ok) {
      return Response.json({ error: access.error }, { status: access.status, headers: NO_STORE });
    }
    if (access.gate.staff.role !== "owner") {
      return Response.json({ error: "Only the shop owner can delete this account." }, { status: 403, headers: NO_STORE });
    }
    await deleteStore(access.store.id);
    const token = await clearStaffCookie("commerce");
    if (token) await revokeTokenHash(sha256Hex(token));
    return Response.json({ ok: true }, { headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.account.delete", { slug });
  }
}
