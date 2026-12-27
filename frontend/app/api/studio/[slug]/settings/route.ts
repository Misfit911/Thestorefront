import { revalidatePath, revalidateTag } from "next/cache";
import { requireCommerce, canPublish } from "@/lib/commerce/access";
import { safeStudioErrorResponse } from "@/lib/commerce/errors";
import { pickupChoices, readLocations, readProviders } from "@/lib/commerce/fulfilment";
import { hasCatalogueProviderConfig } from "@/lib/delivery-providers";
import { withIdempotency } from "@/lib/commerce/idempotency";
import { saveSettings } from "@/lib/db/mutations";
import { shillingsFromCents } from "@/lib/money";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const NO_STORE = { "Cache-Control": "no-store" };

function view(store: { companyName: string; phone: string; email: string; location: string; pickupAddress: string; deliveryFeeCents: number; freeDeliveryThresholdCents: number; deliveryEnabled: boolean; pickupEnabled: boolean; mpesaShortcode: string; deliveryProviders: unknown; pickupLocations: unknown }) {
  return {
    companyName: store.companyName,
    phone: store.phone,
    email: store.email,
    location: store.location,
    pickupAddress: store.pickupAddress,
    deliveryFeeKes: shillingsFromCents(store.deliveryFeeCents),
    freeDeliveryThresholdKes: shillingsFromCents(store.freeDeliveryThresholdCents),
    deliveryEnabled: store.deliveryEnabled,
    pickupEnabled: store.pickupEnabled,
    mpesaShortcode: store.mpesaShortcode,
    deliveryProviders: readProviders(store.deliveryProviders),
    pickupLocations: pickupChoices(store),
  };
}

export async function GET(_request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    slug = (await context.params).slug;
    const access = await requireCommerce(slug);
    if (!access.ok) {
      return Response.json(
        { error: access.error },
        { status: access.status, headers: access.status === 503 ? { ...NO_STORE, "Retry-After": "10" } : NO_STORE },
      );
    }
    return Response.json({ settings: view(access.store) }, { headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.settings.get", { slug });
  }
}

export async function POST(request: Request, context: { params: Promise<{ slug: string }> }) {
  let slug = "";
  try {
    slug = (await context.params).slug;
    const access = await requireCommerce(slug);
    if (!access.ok) {
      return Response.json(
        { error: access.error },
        { status: access.status, headers: access.status === 503 ? { ...NO_STORE, "Retry-After": "10" } : NO_STORE },
      );
    }
    if (!canPublish(access.gate.staff.role)) {
      return Response.json({ error: "Only an owner or administrator can change settings." }, { status: 403, headers: NO_STORE });
    }
    const body = (await request.json().catch(() => null)) as Record<string, unknown> | null;
    if (!body) return Response.json({ error: "Check the settings" }, { status: 400, headers: NO_STORE });
    const key = String(body.idempotencyKey || request.headers.get("idempotency-key") || "");
  const result = await withIdempotency<{ ok?: boolean; error?: string }>({
    key,
    storeId: access.store.id,
    userId: access.gate.staff.userId,
    operation: "settings.save",
    payload: body,
    run: async () => {
      const store = access.store;
      const deliveryFeeKes = Number(body.deliveryFeeKes ?? shillingsFromCents(store.deliveryFeeCents));
      const freeDeliveryThresholdKes = Number(body.freeDeliveryThresholdKes ?? shillingsFromCents(store.freeDeliveryThresholdCents));
      if (!Number.isFinite(deliveryFeeKes) || deliveryFeeKes < 0) {
        return { status: 400, body: { error: "Delivery fee cannot be negative." } };
      }
      if (!Number.isFinite(freeDeliveryThresholdKes) || freeDeliveryThresholdKes < 0) {
        return { status: 400, body: { error: "Free delivery threshold cannot be negative." } };
      }
      const nextProviders =
        Array.isArray(body.deliveryProviders) && body.deliveryProviders.length > 0
          ? hasCatalogueProviderConfig(store.deliveryProviders, store.country)
            ? store.deliveryProviders
            : readProviders(body.deliveryProviders)
          : store.deliveryProviders;
      await saveSettings(store.id, {
        companyName: store.companyName,
        logo: store.logo,
        description: store.description,
        socialUrl: store.socialUrl,
        announcement: store.announcement,
        pickupAddress: store.pickupAddress,
        deliveryFeeKes,
        freeDeliveryThresholdKes,
        phone: store.phone,
        email: store.email,
        location: store.location,
        locationUrl: store.locationUrl,
        hoursDays: store.hoursDays,
        hoursOpen: store.hoursOpen,
        hoursClose: store.hoursClose,
        pickupEnabled: Boolean(body.pickupEnabled),
        deliveryEnabled: Boolean(body.deliveryEnabled),
        mtaaniAccount: store.mtaaniAccount,
        mpesaShortcode: String(body.mpesaShortcode ?? store.mpesaShortcode),
        mpesaPasskey: store.mpesaPasskey,
        mpesaConsumerKey: store.mpesaConsumerKey,
        mpesaConsumerSecret: store.mpesaConsumerSecret,
        stripePublishableKey: store.stripePublishableKey,
        stripeSecretKey: store.stripeSecretKey,
        deliveryProviders: nextProviders as never,
        pickupLocations: readLocations(body.pickupLocations),
      });
      return { status: 200, body: { ok: true } };
    },
  });
  if (result.status < 400) {
    revalidateTag(`storefront:${slug}`, "max");
    revalidatePath(`/${slug}`);
  }
  return Response.json(result.body, { status: result.status, headers: NO_STORE });
  } catch (error) {
    return safeStudioErrorResponse(error, "studio.settings.post", { slug });
  }
}
