import { and, desc, eq, max } from "drizzle-orm";
import { db } from "@/lib/db/index";
import {
  deliveryRateCards,
  deliveryRateRows,
  deliveryZoneCards,
  deliveryZones,
} from "@/lib/db/schema";
import type { ActiveRateCard, ActiveZoneCard, RateBandRow, ZoneRule } from "@/lib/delivery-pricing";

export type CardVersionSummary = {
  id: string;
  kind: "rates" | "zones";
  providerId: string;
  version: number;
  status: string;
  currency?: string;
  sourceFilename: string;
  rowCount: number;
  createdAt: string;
};

export async function loadActiveRateCards(
  storeId: string,
  reader: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db,
): Promise<ActiveRateCard[]> {
  const cards = await reader
    .select()
    .from(deliveryRateCards)
    .where(and(eq(deliveryRateCards.storeId, storeId), eq(deliveryRateCards.status, "active")));
  if (cards.length === 0) return [];
  const results: ActiveRateCard[] = [];
  for (const card of cards) {
    const rows = await reader
      .select()
      .from(deliveryRateRows)
      .where(eq(deliveryRateRows.rateCardId, card.id));
    results.push({
      id: card.id,
      providerId: card.providerId,
      version: card.version,
      currency: card.currency,
      rows: rows.map((row) => ({
        id: row.id,
        provider: row.provider,
        service: row.service,
        originZone: row.originZone,
        destinationZone: row.destinationZone,
        minWeightKg: row.minWeightKg,
        maxWeightKg: row.maxWeightKg,
        basePriceCents: row.basePriceCents,
        extraPerKgCents: row.extraPerKgCents,
        fuelSurchargePct: row.fuelSurchargePct,
        remoteSurchargeCents: row.remoteSurchargeCents,
        vatIncluded: row.vatIncluded,
        currency: row.currency,
        maxLengthCm: row.maxLengthCm,
        maxLengthGirthCm: row.maxLengthGirthCm,
        volumetricDivisor: row.volumetricDivisor,
        minDays: row.minDays,
        maxDays: row.maxDays,
        effectiveFrom: row.effectiveFrom,
        sourceUrl: row.sourceUrl,
      })),
    });
  }
  return results;
}

export async function loadActiveZoneCards(
  storeId: string,
  reader: typeof db | Parameters<Parameters<typeof db.transaction>[0]>[0] = db,
): Promise<ActiveZoneCard[]> {
  const cards = await reader
    .select()
    .from(deliveryZoneCards)
    .where(and(eq(deliveryZoneCards.storeId, storeId), eq(deliveryZoneCards.status, "active")));
  if (cards.length === 0) return [];
  const results: ActiveZoneCard[] = [];
  for (const card of cards) {
    const zones = await reader
      .select()
      .from(deliveryZones)
      .where(eq(deliveryZones.zoneCardId, card.id));
    results.push({
      id: card.id,
      providerId: card.providerId,
      version: card.version,
      zones: zones.map((zone) => ({
        provider: zone.provider,
        country: zone.country,
        county: zone.county,
        townOrPostcodePrefix: zone.townOrPostcodePrefix,
        destinationZone: zone.destinationZone,
        isRemote: zone.isRemote,
      })),
    });
  }
  return results;
}

/** Loads a specific rate card version scoped to a store (including archived cards) for parcel overrides. */
export async function loadRateCardByIdForStore(
  storeId: string,
  rateCardId: string,
): Promise<ActiveRateCard | null> {
  const [card] = await db
    .select()
    .from(deliveryRateCards)
    .where(and(eq(deliveryRateCards.id, rateCardId), eq(deliveryRateCards.storeId, storeId)))
    .limit(1);
  if (!card) return null;
  const rows = await db
    .select()
    .from(deliveryRateRows)
    .where(eq(deliveryRateRows.rateCardId, card.id));
  return {
    id: card.id,
    providerId: card.providerId,
    version: card.version,
    currency: card.currency,
    rows: rows.map((row) => ({
      id: row.id,
      provider: row.provider,
      service: row.service,
      originZone: row.originZone,
      destinationZone: row.destinationZone,
      minWeightKg: row.minWeightKg,
      maxWeightKg: row.maxWeightKg,
      basePriceCents: row.basePriceCents,
      extraPerKgCents: row.extraPerKgCents,
      fuelSurchargePct: row.fuelSurchargePct,
      remoteSurchargeCents: row.remoteSurchargeCents,
      vatIncluded: row.vatIncluded,
      currency: row.currency,
      maxLengthCm: row.maxLengthCm,
      maxLengthGirthCm: row.maxLengthGirthCm,
      volumetricDivisor: row.volumetricDivisor,
      minDays: row.minDays,
      maxDays: row.maxDays,
      effectiveFrom: row.effectiveFrom,
      sourceUrl: row.sourceUrl,
    })),
  };
}

export async function listActiveZoneNames(storeId: string, providerId: string): Promise<string[]> {
  const [card] = await db
    .select()
    .from(deliveryZoneCards)
    .where(
      and(
        eq(deliveryZoneCards.storeId, storeId),
        eq(deliveryZoneCards.providerId, providerId),
        eq(deliveryZoneCards.status, "active"),
      ),
    )
    .limit(1);
  if (!card) return [];
  const zones = await db
    .select({ destinationZone: deliveryZones.destinationZone })
    .from(deliveryZones)
    .where(eq(deliveryZones.zoneCardId, card.id));
  return [...new Set(zones.map((z) => z.destinationZone.trim()).filter(Boolean))];
}

/** Atomically imports a new zone card version, archiving the previous active card for this store+provider. */
export async function importZoneCardVersion(input: {
  storeId: string;
  providerId: string;
  sourceFilename: string;
  importedBy: string | null;
  zones: ZoneRule[];
}) {
  return db.transaction(async (tx) => {
    const [latest] = await tx
      .select({ maxVersion: max(deliveryZoneCards.version) })
      .from(deliveryZoneCards)
      .where(
        and(
          eq(deliveryZoneCards.storeId, input.storeId),
          eq(deliveryZoneCards.providerId, input.providerId),
        ),
      );
    const nextVersion = (latest?.maxVersion ?? 0) + 1;
    await tx
      .update(deliveryZoneCards)
      .set({ status: "archived" })
      .where(
        and(
          eq(deliveryZoneCards.storeId, input.storeId),
          eq(deliveryZoneCards.providerId, input.providerId),
          eq(deliveryZoneCards.status, "active"),
        ),
      );
    const cardId = crypto.randomUUID();
    await tx.insert(deliveryZoneCards).values({
      id: cardId,
      storeId: input.storeId,
      providerId: input.providerId,
      version: nextVersion,
      status: "active",
      sourceFilename: input.sourceFilename.slice(0, 200),
      importedBy: input.importedBy,
    });
    if (input.zones.length > 0) {
      await tx.insert(deliveryZones).values(
        input.zones.map((zone) => ({
          id: crypto.randomUUID(),
          zoneCardId: cardId,
          provider: zone.provider,
          country: zone.country,
          county: zone.county,
          townOrPostcodePrefix: zone.townOrPostcodePrefix,
          destinationZone: zone.destinationZone,
          isRemote: zone.isRemote,
        })),
      );
    }
    return { id: cardId, version: nextVersion, rowCount: input.zones.length };
  });
}

/** Atomically imports a new rate card version, archiving the previous active card for this store+provider. */
export async function importRateCardVersion(input: {
  storeId: string;
  providerId: string;
  currency: string;
  sourceFilename: string;
  importedBy: string | null;
  rows: RateBandRow[];
}) {
  return db.transaction(async (tx) => {
    const [latest] = await tx
      .select({ maxVersion: max(deliveryRateCards.version) })
      .from(deliveryRateCards)
      .where(
        and(
          eq(deliveryRateCards.storeId, input.storeId),
          eq(deliveryRateCards.providerId, input.providerId),
        ),
      );
    const nextVersion = (latest?.maxVersion ?? 0) + 1;
    await tx
      .update(deliveryRateCards)
      .set({ status: "archived" })
      .where(
        and(
          eq(deliveryRateCards.storeId, input.storeId),
          eq(deliveryRateCards.providerId, input.providerId),
          eq(deliveryRateCards.status, "active"),
        ),
      );
    const cardId = crypto.randomUUID();
    const earliestEff = input.rows.map((r) => r.effectiveFrom).filter((v): v is string => Boolean(v)).sort()[0] ?? null;
    await tx.insert(deliveryRateCards).values({
      id: cardId,
      storeId: input.storeId,
      providerId: input.providerId,
      version: nextVersion,
      status: "active",
      currency: input.currency.toUpperCase(),
      sourceFilename: input.sourceFilename.slice(0, 200),
      importedBy: input.importedBy,
      effectiveFrom: earliestEff,
    });
    if (input.rows.length > 0) {
      await tx.insert(deliveryRateRows).values(
        input.rows.map((row) => ({
          id: crypto.randomUUID(),
          rateCardId: cardId,
          provider: row.provider,
          service: row.service,
          originZone: row.originZone,
          destinationZone: row.destinationZone,
          minWeightKg: row.minWeightKg,
          maxWeightKg: row.maxWeightKg,
          basePriceCents: row.basePriceCents,
          extraPerKgCents: row.extraPerKgCents,
          fuelSurchargePct: row.fuelSurchargePct,
          remoteSurchargeCents: row.remoteSurchargeCents,
          vatIncluded: row.vatIncluded,
          currency: row.currency,
          maxLengthCm: row.maxLengthCm,
          maxLengthGirthCm: row.maxLengthGirthCm,
          volumetricDivisor: row.volumetricDivisor,
          minDays: row.minDays,
          maxDays: row.maxDays,
          effectiveFrom: row.effectiveFrom,
          sourceUrl: row.sourceUrl,
        })),
      );
    }
    return { id: cardId, version: nextVersion, rowCount: input.rows.length };
  });
}

export async function listStoreCardVersions(storeId: string): Promise<CardVersionSummary[]> {
  const [rateCards, zoneCards] = await Promise.all([
    db
      .select()
      .from(deliveryRateCards)
      .where(eq(deliveryRateCards.storeId, storeId))
      .orderBy(desc(deliveryRateCards.createdAt)),
    db
      .select()
      .from(deliveryZoneCards)
      .where(eq(deliveryZoneCards.storeId, storeId))
      .orderBy(desc(deliveryZoneCards.createdAt)),
  ]);
  const summaries: CardVersionSummary[] = [];
  for (const card of rateCards) {
    const rows = await db
      .select({ id: deliveryRateRows.id })
      .from(deliveryRateRows)
      .where(eq(deliveryRateRows.rateCardId, card.id));
    summaries.push({
      id: card.id,
      kind: "rates",
      providerId: card.providerId,
      version: card.version,
      status: card.status,
      currency: card.currency,
      sourceFilename: card.sourceFilename,
      rowCount: rows.length,
      createdAt: card.createdAt.toISOString(),
    });
  }
  for (const card of zoneCards) {
    const rows = await db
      .select({ id: deliveryZones.id })
      .from(deliveryZones)
      .where(eq(deliveryZones.zoneCardId, card.id));
    summaries.push({
      id: card.id,
      kind: "zones",
      providerId: card.providerId,
      version: card.version,
      status: card.status,
      sourceFilename: card.sourceFilename,
      rowCount: rows.length,
      createdAt: card.createdAt.toISOString(),
    });
  }
  return summaries.sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
