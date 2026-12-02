import { requireStaff } from "@/lib/ai-studio/guard";
import { assertSession, updateUpload, uploadFailure } from "@/lib/ai-studio/upload-actions";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  try {
    const { id } = await context.params;
    return Response.json({ session: await assertSession(gate, id) });
  } catch (error) {
    return uploadFailure(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  try {
    const { id } = await context.params;
    const session = await updateUpload(gate, id, await request.json().catch(() => null));
    return Response.json({ session });
  } catch (error) {
    return uploadFailure(error);
  }
}
