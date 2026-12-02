import { requireStaff } from "@/lib/ai-studio/guard";
import { initiateUpload, uploadFailure } from "@/lib/ai-studio/upload-actions";

export const runtime = "nodejs";

export async function POST(request: Request) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  try {
    const session = await initiateUpload(gate, await request.json().catch(() => null));
    return Response.json({ session });
  } catch (error) {
    return uploadFailure(error);
  }
}
