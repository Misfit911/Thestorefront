import { requireStaff } from "@/lib/ai-studio/guard";
import { completeUpload, uploadFailure } from "@/lib/ai-studio/upload-actions";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const body = (await request.json().catch(() => null)) as { sessionId?: string } | null;
  if (!body?.sessionId) return Response.json({ error: "Choose a draft" }, { status: 400 });
  try {
    const session = await completeUpload(gate, body.sessionId);
    return Response.json({ session });
  } catch (error) {
    return uploadFailure(error);
  }
}
