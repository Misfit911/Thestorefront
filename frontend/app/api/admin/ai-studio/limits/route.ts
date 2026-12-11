import { denied, requireOwner } from "@/lib/ai-studio/guard";
import { limitsInputSchema } from "@/lib/ai-studio/validators";
import { planLimitPresets, resetStoreLimits, saveLimits, studioLimits } from "@/lib/db/ai-studio";

export const runtime = "nodejs";

function numbers(limits: NonNullable<Awaited<ReturnType<typeof studioLimits>>>) {
  return {
    maxColours: limits.maxColours,
    maxPhotosPerColour: limits.maxPhotosPerColour,
    maxPhotosPerProduct: limits.maxPhotosPerProduct,
    maxImageBytes: limits.maxImageBytes,
    maxConcurrentUploads: limits.maxConcurrentUploads,
    maxMonthlyUploadBytes: limits.maxMonthlyUploadBytes,
    maxStorageBytes: limits.maxStorageBytes,
    maxGenerationsPerHour: limits.maxGenerationsPerHour,
    maxRegenerationsPerHour: limits.maxRegenerationsPerHour,
  };
}

export async function GET(request: Request) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const storeId = new URL(request.url).searchParams.get("storeId");
  if (!storeId) return Response.json({ presets: await planLimitPresets() });
  const limits = await studioLimits(storeId);
  if (!limits) return denied("Limits are not ready", 404);
  return Response.json({ limits: numbers(limits), own: limits.storeId === storeId });
}

export async function PUT(request: Request) {
  const gate = await requireOwner();
  if (!gate.ok) return gate.response;
  const parsed = limitsInputSchema.safeParse(await request.json().catch(() => null));
  if (!parsed.success) return denied(parsed.error.issues[0]?.message ?? "Check the limits", 400);
  if (parsed.data.reset) {
    if (!parsed.data.storeId) return denied("Choose a store", 400);
    await resetStoreLimits(parsed.data.storeId);
    return Response.json({ ok: true });
  }
  const { storeId, plan, reset: _reset, ...limits } = parsed.data;
  await saveLimits(gate.staff.userId, limits, plan ? null : storeId || null, plan ?? null);
  return Response.json({ ok: true });
}
