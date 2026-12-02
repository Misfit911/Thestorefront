import { requireStaff } from "@/lib/ai-studio/guard";
import { acceptUpload, uploadFailure } from "@/lib/ai-studio/upload-actions";

export const runtime = "nodejs";

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  try {
    const { id } = await context.params;
    const form = await request.formData();
    const file = form.get("file");
    const colourName = String(form.get("colourName") ?? "");
    if (!(file instanceof File)) return Response.json({ error: "Choose an image" }, { status: 400 });
    const session = await acceptUpload(gate, id, colourName, file);
    return Response.json({ session });
  } catch (error) {
    return uploadFailure(error);
  }
}
