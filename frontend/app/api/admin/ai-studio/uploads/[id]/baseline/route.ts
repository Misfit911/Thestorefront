import { requireStaff } from "@/lib/ai-studio/guard";
import { assertSession, uploadFailure } from "@/lib/ai-studio/upload-actions";
import { setUploadBaseline } from "@/lib/db/ai-uploads";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const body = (await request.json().catch(() => null)) as { imageId?: string } | null;
  if (!body?.imageId) return Response.json({ error: "Choose a baseline photograph" }, { status: 400 });
  try {
    const { id } = await context.params;
    await assertSession(gate, id);
    const session = await setUploadBaseline(id, body.imageId);
    if (!session) return Response.json({ error: "Photograph was not found" }, { status: 404 });
    return Response.json({ session });
  } catch (error) {
    return uploadFailure(error);
  }
}
