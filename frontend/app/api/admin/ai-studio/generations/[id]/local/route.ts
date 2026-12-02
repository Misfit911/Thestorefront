import { requireStaff } from "@/lib/ai-studio/guard";
import { acceptLocalResult, generationFailure } from "@/lib/ai-studio/run-generation";

export const runtime = "nodejs";

const LOCAL_ERRORS = ["no_webgpu", "timeout", "unavailable"] as const;

export async function POST(request: Request, context: { params: Promise<{ id: string }> }) {
  const gate = await requireStaff();
  if (!gate.ok) return gate.response;
  const body = (await request.json().catch(() => null)) as { text?: unknown; error?: unknown } | null;
  const text = typeof body?.text === "string" ? body.text.slice(0, 20_000).trim() : "";
  const error = LOCAL_ERRORS.find((item) => item === body?.error) ?? null;
  if ((!text && !error) || (text && error)) return Response.json({ error: "Send the model text or an error" }, { status: 400 });
  try {
    const { id } = await context.params;
    return Response.json({ generation: await acceptLocalResult(gate, id, text ? { text } : { error: error ?? "unavailable" }) });
  } catch (reason) {
    return generationFailure(reason);
  }
}
