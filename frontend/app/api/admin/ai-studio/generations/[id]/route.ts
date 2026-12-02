import { requireStaff } from "@/lib/ai-studio/guard";
import { generationSchema } from "@/lib/ai-studio/generation";
import { editGeneration, generationFailure, generationForStaff } from "@/lib/ai-studio/run-generation";

export const runtime = "nodejs";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  try {
    const { id } = await context.params;
    return Response.json({ generation: await generationForStaff(gate, id) });
  } catch (error) {
    return generationFailure(error);
  }
}

export async function PATCH(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const parsed = generationSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the generated copy" }, { status: 400 });
  try {
    const { id } = await context.params;
    return Response.json({ generation: await editGeneration(gate, id, parsed.data) });
  } catch (error) {
    return generationFailure(error);
  }
}