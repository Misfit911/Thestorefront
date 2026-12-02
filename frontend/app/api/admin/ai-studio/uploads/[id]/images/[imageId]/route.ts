import { requireStaff } from "@/lib/ai-studio/guard";
import { assertSession, uploadFailure } from "@/lib/ai-studio/upload-actions";
import { removeUploadImage } from "@/lib/db/ai-uploads";

export const runtime = "nodejs";

export async function DELETE(_request: Request, context: { params: Promise<{ id: string; imageId: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  try {
    const { id, imageId } = await context.params;
    await assertSession(gate, id);
    const session = await removeUploadImage(id, imageId);
    if (!session) return Response.json({ error: "Photograph was not found" }, { status: 404 });
    return Response.json({ session });
  } catch (error) {
    return uploadFailure(error);
  }
}
