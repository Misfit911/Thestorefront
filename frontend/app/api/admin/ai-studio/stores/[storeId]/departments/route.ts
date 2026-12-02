import { requireStaff } from "@/lib/ai-studio/guard";
import { canReadSession } from "@/lib/ai-studio/upload-actions";
import { storeCatalogue } from "@/lib/db/ai-generations";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ storeId: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const { storeId } = await context.params;
  if (!canReadSession(gate, storeId)) return Response.json({ error: "Store was not found" }, { status: 404 });
  return Response.json({ departments: await storeCatalogue(storeId) });
}
