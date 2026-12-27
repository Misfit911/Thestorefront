import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { readMemberSession } from "@/lib/auth";
import { computeStoreCheckoutQuote } from "@/lib/delivery-quote-server";
import { bagLineSchema } from "@/lib/validators";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const quoteRequestSchema = z.object({
  storeSlug: z.string().trim().min(2).max(40),
  items: z.array(bagLineSchema).min(1).max(30),
  area: z.string().trim().max(200).optional().default(""),
  county: z.string().trim().max(120).optional().default(""),
  town: z.string().trim().max(120).optional().default(""),
  postcode: z.string().trim().max(32).optional().default(""),
  lat: z.number().finite().min(-90).max(90).nullable().optional(),
  lng: z.number().finite().min(-180).max(180).nullable().optional(),
});

export async function POST(request: NextRequest) {
  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return NextResponse.json({ error: "Invalid request body" }, { status: 400 });
  }
  const parsed = quoteRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json(
      { error: parsed.error.issues[0]?.message ?? "Check the delivery quote request" },
      { status: 400 },
    );
  }
  const hasTextDestination = Boolean(
    parsed.data.area || parsed.data.county || parsed.data.town || parsed.data.postcode,
  );
  const hasPin =
    typeof parsed.data.lat === "number" &&
    Number.isFinite(parsed.data.lat) &&
    typeof parsed.data.lng === "number" &&
    Number.isFinite(parsed.data.lng);
  if (!hasTextDestination && !hasPin) {
    return NextResponse.json({
      awaitingDestination: true,
      options: [],
      unavailable: false,
      message: "Enter your delivery area or pin your location to view available delivery providers and prices.",
    });
  }
  const memberSession = await readMemberSession(request.cookies.get("ck_member")?.value).catch(() => null);
  const result = await computeStoreCheckoutQuote({
    storeSlug: parsed.data.storeSlug,
    items: parsed.data.items,
    destination: {
      area: parsed.data.area,
      county: parsed.data.county,
      town: parsed.data.town,
      postcode: parsed.data.postcode,
      lat: parsed.data.lat,
      lng: parsed.data.lng,
    },
    member: Boolean(memberSession),
  });
  if (!result.ok) {
    return NextResponse.json({ error: result.error }, { status: result.status });
  }
  return NextResponse.json({
    awaitingDestination: false,
    currency: result.currency,
    subtotalCents: result.subtotalCents,
    options: result.quote.options,
    unavailable: result.quote.unavailable,
    message: result.quote.message,
  });
}
