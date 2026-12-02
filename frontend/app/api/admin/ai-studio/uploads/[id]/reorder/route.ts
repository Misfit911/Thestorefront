import { requireStaff } from "@/lib/ai-studio/guard";
import { assertSession, uploadFailure } from "@/lib/ai-studio/upload-actions";
import { reorderUploadImages } from "@/lib/db/ai-uploads";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const body = (await request.json().catch(() => null)) as { colourName?: string; imageIds?: string[] } | null;
  if (!body?.colourName || !Array.isArray(body.imageIds)) return Response.json({ error: "Choose the photograph order" }, { status: 400 });
  try {
    const { id } = await context.params;
    await assertSession(gate, id);
    const session = await reorderUploadImages(id, body.colourName, body.imageIds);
    return Response.json({ session });
  } catch (error) {
    return uploadFailure(error);
  }
}
