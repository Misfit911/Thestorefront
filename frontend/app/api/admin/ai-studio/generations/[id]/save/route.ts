import { requireStaff } from "@/lib/ai-studio/guard";
import { generationSchema } from "@/lib/ai-studio/generation";
import { generationFailure } from "@/lib/ai-studio/run-generation";
import { saveGeneratedCatalogue } from "@/lib/ai-studio/save-generation";
import { z } from "zod";

export const runtime = "nodejs";

const saveSchema = z.object({
  copy: generationSchema,
  departments: z
    .array(
      z.object({
        department: z.string().trim().min(1).max(40),
        category: z.string().trim().min(1).max(80),
      }),
    )
    .min(1)
    .max(5),
  publish: z.boolean().optional(),
});

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const parsed = saveSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? "Check the product details" }, { status: 400 });
  try {
    const { id } = await context.params;
    const saved = await saveGeneratedCatalogue(gate, id, parsed.data);
    return Response.json(saved);
  } catch (error) {
    return generationFailure(error);
  }
}
