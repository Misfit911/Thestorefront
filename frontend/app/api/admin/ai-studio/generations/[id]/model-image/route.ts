import { requireStaff } from "@/lib/ai-studio/guard";
import { generationFailure, localModelImage } from "@/lib/ai-studio/run-generation";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  try {
    const { id } = await context.params;
    const bytes = await localModelImage(gate, id);
    return new Response(bytes, {
      headers: {
        "content-type": "image/webp",
        "cache-control": "private, no-store",
      },
    });
  } catch (reason) {
    return generationFailure(reason);
  }
}
