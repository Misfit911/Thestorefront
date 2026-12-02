import { denied, requireOwner } from "@/lib/ai-studio/guard";
import { limitsInputSchema } from "@/lib/ai-studio/validators";
import { saveLimits, studioLimits } from "@/lib/db/ai-studio";

export const runtime = "nodejs";

export async function GET() {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const limits = await studioLimits();
  if (!limits) return denied("Limits are not ready", 404);
  return Response.json({
    limits: {
      maxColours: limits.maxColours,
      maxPhotosPerColour: limits.maxPhotosPerColour,
      maxPhotosPerProduct: limits.maxPhotosPerProduct,
      maxImageBytes: limits.maxImageBytes,
      maxConcurrentUploads: limits.maxConcurrentUploads,
      maxMonthlyUploadBytes: limits.maxMonthlyUploadBytes,
      maxStorageBytes: limits.maxStorageBytes,
      maxGenerationsPerHour: limits.maxGenerationsPerHour,
      maxRegenerationsPerHour: limits.maxRegenerationsPerHour,
    },
  });
}

export async function PUT(request: Request) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const parsed = limitsInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return denied(parsed.error.issues[0]?.message ?? "Check the limits", 400);
  await saveLimits(gate.staff.userId, parsed.data);
  return Response.json({ ok: true });
}
