import assert from "node:assert/strict";
import test from "node:test";
import {
  autoMapColumns,
  buildTemplateCsv,
  parseCsvTable,
  validateRateImport,
  validateZoneImport,
} from "./delivery-cards";
import {
  calculateParcelActualWeight,
  calculateVolumetricWeight,
  computeRateBreakdown,
  fastestDeliveryDuration,
  fitsSizeLimits,
  findNearestZone,
  indexCardsByProvider,
  matchDestinationZone,
  quoteDeliveryOptions,
  recalculateParcelOverride,
  resolveItemShipping,
  type ActiveRateCard,
  type ActiveZoneCard,
  type DeliveryQuoteShopContext,
  type PackagingPreset,
  type RateBandRow,
  type ZoneRule,
} from "./delivery-pricing";
import { bagDeliveryDurationNote } from "./policy";
import { checkoutSchema } from "./validators";
import { buildCommerceGenerationRequest, generationSchema } from "./ai-studio/generation";

const SMALL_BOX: PackagingPreset = {
  id: "small",
  name: "Small box",
  lengthCm: 30,
  widthCm: 20,
  heightCm: 15,
  weightKg: 0.2,
  isDefault: true,
};

function makeZoneCard(providerId: string, zones: ZoneRule[], id = "z1", version = 1): ActiveZoneCard {
  return { id, providerId, version, zones };
}

function makeRateCard(providerId: string, rows: RateBandRow[], id = "r1", version = 1, currency = "KES"): ActiveRateCard {
  return { id, providerId, version, currency, rows };
}

function baseShop(overrides: Partial<DeliveryQuoteShopContext> = {}): DeliveryQuoteShopContext {
  return {
    country: "KE",
    currency: "KES",
    timezone: "Africa/Nairobi",
    deliveryEnabled: true,
    deliveryFeeCents: 30_000,
    freeDeliveryThresholdCents: 0,
    handlingFeeCents: 5_000,
    vatRatePct: 16,
    defaultPackagingWeightKg: 0.1,
    packagingPresets: [SMALL_BOX],
    deliveryEstimateConfig: null,
    providers: [
      {
        id: "fargo",
        name: "Fargo Courier",
        logoPath: "/logos/fargo.png",
        enabled: true,
        feeCents: 35_000,
        minDays: 1,
        maxDays: 2,
        zones: [],
        displayOrder: 0,
        instructions: "",
      },
      {
        id: "g4s",
        name: "G4S Courier",
        logoPath: "/logos/g4s.png",
        enabled: true,
        feeCents: 45_000,
        minDays: 2,
        maxDays: 4,
        zones: [],
        displayOrder: 1,
        instructions: "",
      },
    ],
    usesCatalogueProviders: true,
    rateCards: [],
    zoneCards: [],
    ...overrides,
  };
}

test("CSV parser and auto column mapping handle quotes and aliases", () => {
  const csv = [
    "provider,destination_zone,county,town_or_postcode_prefix,country,is_remote",
    'fargo,NAIROBI,Nairobi,"Westlands, Parklands",KE,false',
    "fargo,REMOTE_NORTH,Turkana,Lodwar,KE,yes",
  ].join("\n");
  const table = parseCsvTable(csv);
  assert.equal(table.rows.length, 2);
  assert.equal(table.rows[0].town_or_postcode_prefix, "Westlands, Parklands");
  const map = autoMapColumns(table.headers, "zones");
  assert.equal(map.provider, "provider");
  assert.equal(map.destination_zone, "destination_zone");
});

test("zone import rejects unknown providers and duplicate rules", () => {
  const csv = [
    "provider,country,county,town_or_postcode_prefix,destination_zone,is_remote",
    "unknown_co,KE,Nairobi,Westlands,NAIROBI,false",
    "fargo,KE,Nairobi,Westlands,NAIROBI,false",
    "fargo,KE,Nairobi,Westlands,NAIROBI,false",
  ].join("\n");
  const table = parseCsvTable(csv);
  const res = validateZoneImport({
    table,
    mapping: autoMapColumns(table.headers, "zones"),
    country: "KE",
    expectedProviderId: "fargo",
  });
  assert.equal(res.ok, false);
  assert.ok(res.errors.some((e) => e.row === 2 && e.field === "provider"));
  assert.ok(res.errors.some((e) => e.row === 4));
});

test("rate import validates required cols, blank != 0, overlaps, currency, negatives, and min_days > max_days", () => {
  const csv = [
    "provider,service,destination_zone,min_weight_kg,max_weight_kg,base_price,extra_per_kg,fuel_surcharge_pct,remote_surcharge,vat_included,currency,min_days,max_days",
    // Valid row with blank extra_per_kg & fuel_surcharge_pct (must be null, not 0)
    "fargo,Standard,NAIROBI,0,2,300,,, ,false,KES,1,2",
    // Overlapping band (1-3 overlaps 0-2)
    "fargo,Standard,NAIROBI,1,3,400,50,0,0,true,KES,1,2",
    // Wrong currency & negative price & min_days > max_days
    "fargo,Express,NAIROBI,0,5,-100,50,0,0,true,USD,5,2",
    // Unknown destination zone
    "fargo,Standard,MARS,0,2,200,50,0,0,true,KES,1,2",
  ].join("\n");
  const table = parseCsvTable(csv);
  const res = validateRateImport({
    table,
    mapping: autoMapColumns(table.headers, "rates"),
    country: "KE",
    currency: "KES",
    expectedProviderId: "fargo",
    knownZones: ["NAIROBI"],
  });
  assert.equal(res.ok, false);
  assert.equal(res.rows[0].extraPerKgCents, null);
  assert.equal(res.rows[0].fuelSurchargePct, null);
  assert.ok(res.errors.some((e) => e.row === 3 && /overlap/i.test(e.message)));
  assert.ok(res.errors.some((e) => e.row === 4 && e.field === "base_price"));
  assert.ok(res.errors.some((e) => e.row === 4 && e.field === "currency"));
  assert.ok(res.errors.some((e) => e.row === 4 && e.field === "min_days"));
  assert.ok(res.errors.some((e) => e.row === 5 && e.field === "destination_zone"));
});

test("template CSV generator includes expected headers", () => {
  const ratesCsv = buildTemplateCsv("rates");
  assert.ok(ratesCsv.includes("destination_zone"));
  assert.ok(ratesCsv.includes("vat_included"));
  const zonesCsv = buildTemplateCsv("zones");
  assert.ok(zonesCsv.includes("town_or_postcode_prefix"));
});

test("variant shipping fields inherit from product and override when non-null", () => {
  const resolved = resolveItemShipping(
    { weightKg: 0.5, lengthCm: 20, widthCm: 15, heightCm: 10, shippingCategory: "apparel" },
    { weightKg: 1.2, lengthCm: null, widthCm: null, heightCm: null, shippingCategory: "bulky" },
  );
  assert.equal(resolved.weightKg, 1.2);
  assert.equal(resolved.lengthCm, 20);
  assert.equal(resolved.shippingCategory, "bulky");
});

test("actual weight and volumetric weight rules", () => {
  const actual = calculateParcelActualWeight(
    [
      { productId: "p1", quantity: 2, product: { weightKg: 0.5 } },
      { productId: "p2", quantity: 1, product: { weightKg: 0.3 } },
    ],
    0.2,
  );
  assert.equal(actual.missingWeight, false);
  assert.equal(actual.actualWeightKg, 1.5);

  const missing = calculateParcelActualWeight(
    [{ productId: "p1", quantity: 1, product: { weightKg: null } }],
    0.2,
  );
  assert.equal(missing.missingWeight, true);
  assert.equal(missing.actualWeightKg, null);

  // 30*20*15 / 5000 = 1.8 kg
  assert.equal(calculateVolumetricWeight({ lengthCm: 30, widthCm: 20, heightCm: 15 }, 5000), 1.8);
  assert.equal(calculateVolumetricWeight(null, 5000), null);
  assert.equal(calculateVolumetricWeight({ lengthCm: 30, widthCm: 20, heightCm: 15 }, null), null);
});

test("size and girth limits are enforced", () => {
  // length 30, girth = 2*(20+15) = 70, L+girth = 100
  assert.equal(fitsSizeLimits({ lengthCm: 30, widthCm: 20, heightCm: 15 }, 40, 100), true);
  assert.equal(fitsSizeLimits({ lengthCm: 30, widthCm: 20, heightCm: 15 }, 25, 120), false);
  assert.equal(fitsSizeLimits({ lengthCm: 30, widthCm: 20, heightCm: 15 }, 40, 90), false);
});

test("zone matching picks most specific rule and preserves isRemote flag", () => {
  const zones: ZoneRule[] = [
    { provider: "fargo", country: "KE", county: "", townOrPostcodePrefix: "", destinationZone: "NATIONAL", isRemote: false },
    { provider: "fargo", country: "KE", county: "Turkana", townOrPostcodePrefix: "", destinationZone: "UPCOUNTRY", isRemote: true },
    { provider: "fargo", country: "KE", county: "Turkana", townOrPostcodePrefix: "Lodwar", destinationZone: "LODWAR_TOWN", isRemote: true },
  ];
  const matched = matchDestinationZone(zones, { country: "KE", county: "Turkana", town: "Lodwar" });
  assert.equal(matched?.destinationZone, "LODWAR_TOWN");
  assert.equal(matched?.isRemote, true);
});

test("price breakdown adds extra weight, fuel %, remote surcharge, VAT if excluded, and handling fee", () => {
  const row: RateBandRow = {
    provider: "fargo",
    service: "Standard",
    originZone: null,
    destinationZone: "UPCOUNTRY",
    minWeightKg: 0,
    maxWeightKg: 2,
    basePriceCents: 50_000, // 500
    extraPerKgCents: 10_000, // 100 / started kg
    fuelSurchargePct: 10, // 10% of (500 + 200) = 70
    remoteSurchargeCents: 15_000, // 150
    vatIncluded: false,
    currency: "KES",
    maxLengthCm: null,
    maxLengthGirthCm: null,
    volumetricDivisor: null,
    minDays: 2,
    maxDays: 3,
    effectiveFrom: null,
    sourceUrl: null,
  };
  // base 500 + extra (2kg * 100 = 200) = 700; fuel 10% = 70; remote 150 => pre-VAT 920
  // VAT 16% of 920 = 147.20 => 1067.20; handling 50 => 1117.20 (111720 cents)
  const b = computeRateBreakdown({
    row,
    extraWeightKg: 2,
    isRemote: true,
    vatRatePct: 16,
    handlingFeeCents: 5_000,
  });
  assert.equal(b.baseCents, 50_000);
  assert.equal(b.extraWeightCents, 20_000);
  assert.equal(b.fuelCents, 7_000);
  assert.equal(b.remoteCents, 15_000);
  assert.equal(b.vatCents, 14_720);
  assert.equal(b.handlingCents, 5_000);
  assert.equal(b.totalCents, 111_720);

  // When vatIncluded = true, VAT is not added again
  const incl = computeRateBreakdown({
    row: { ...row, vatIncluded: true },
    extraWeightKg: 0,
    isRemote: false,
    vatRatePct: 16,
    handlingFeeCents: 5_000,
  });
  assert.equal(incl.vatCents, 0);
  assert.equal(incl.totalCents, 50_000 + 5_000 + 5_000); // 500 + 10% fuel (50) + handling (50) = 600
});

test("quoteDeliveryOptions sorts ascending, applies free threshold, falls back to Estimated, and blocks unavailable", () => {
  const fargoZone = makeZoneCard("fargo", [
    { provider: "fargo", country: "KE", county: "Nairobi", townOrPostcodePrefix: "", destinationZone: "NAIROBI", isRemote: false },
  ]);
  const fargoRates = makeRateCard("fargo", [
    {
      provider: "fargo",
      service: "Economy",
      originZone: null,
      destinationZone: "NAIROBI",
      minWeightKg: 0,
      maxWeightKg: 5,
      basePriceCents: 60_000,
      extraPerKgCents: null,
      fuelSurchargePct: 0,
      remoteSurchargeCents: 0,
      vatIncluded: true,
      currency: "KES",
      maxLengthCm: null,
      maxLengthGirthCm: null,
      volumetricDivisor: 5000,
      minDays: 1,
      maxDays: 2,
      effectiveFrom: null,
      sourceUrl: null,
    },
  ]);

  // Fargo has card (650 incl handling); G4S has no card -> fallback 450 labelled Estimated -> G4S appears FIRST (ascending!)
  const quote = quoteDeliveryOptions({
    shop: baseShop({ zoneCards: [fargoZone], rateCards: [fargoRates] }),
    items: [{ productId: "p1", quantity: 1, product: { weightKg: 1 } }],
    subtotalCents: 200_000,
    destination: { country: "KE", county: "Nairobi", area: "Westlands" },
  });
  assert.equal(quote.unavailable, false);
  assert.equal(quote.options.length, 2);
  assert.equal(quote.options[0].providerId, "g4s");
  assert.equal(quote.options[0].isEstimated, true);
  assert.equal(quote.options[1].providerId, "fargo");
  assert.equal(quote.options[1].isEstimated, false);
  assert.ok(quote.options[0].feeCents <= quote.options[1].feeCents);

  // Free delivery threshold zeroes fee
  const freeQuote = quoteDeliveryOptions({
    shop: baseShop({ zoneCards: [fargoZone], rateCards: [fargoRates], freeDeliveryThresholdCents: 100_000 }),
    items: [{ productId: "p1", quantity: 1, product: { weightKg: 1 } }],
    subtotalCents: 200_000,
    destination: { country: "KE", county: "Nairobi", area: "Westlands" },
  });
  assert.equal(freeQuote.options[0].feeCents, 0);
  assert.equal(freeQuote.options[0].freeThresholdApplied, true);

  // Missing fallback and no card -> Delivery quote unavailable
  const blocked = quoteDeliveryOptions({
    shop: baseShop({
      deliveryFeeCents: 0,
      providers: [
        {
          id: "fargo",
          name: "Fargo",
          logoPath: "",
          enabled: true,
          feeCents: Number.NaN,
          minDays: 1,
          maxDays: 2,
          zones: [],
          displayOrder: 0,
          instructions: "",
        },
      ],
    }),
    items: [{ productId: "p1", quantity: 1, product: { weightKg: null } }],
    subtotalCents: 100_000,
    destination: { country: "KE", county: "Nairobi", area: "CBD" },
  });
  assert.equal(blocked.unavailable, true);
  assert.equal(blocked.message, "Delivery quote unavailable");
});

test("recalculateParcelOverride uses archived snapshotted rate card without mutating charged fee", () => {
  const archivedCard = makeRateCard(
    "fargo",
    [
      {
        provider: "fargo",
        service: "Standard",
        originZone: null,
        destinationZone: "NAIROBI",
        minWeightKg: 0,
        maxWeightKg: 2,
        basePriceCents: 30_000,
        extraPerKgCents: 10_000,
        fuelSurchargePct: 0,
        remoteSurchargeCents: 0,
        vatIncluded: true,
        currency: "KES",
        maxLengthCm: null,
        maxLengthGirthCm: null,
        volumetricDivisor: 5000,
        minDays: 1,
        maxDays: 2,
        effectiveFrom: null,
        sourceUrl: null,
      },
    ],
    "card-v1",
    1,
  );
  // Customer charged 350 (300 + 50 handling). Actual parcel is 4 kg -> extra 2 kg * 100 = +200 => 550 (+200 diff)
  const recalc = recalculateParcelOverride({
    rateCard: archivedCard,
    service: "Standard",
    destinationZone: "NAIROBI",
    isRemote: false,
    actualWeightKg: 4,
    dimensions: null,
    vatRatePct: 16,
    handlingFeeCents: 5_000,
    chargedFeeCents: 35_000,
  });
  assert.equal(recalc.ok, true);
  if (recalc.ok) {
    assert.equal(recalc.recalculatedFeeCents, 55_000);
    assert.equal(recalc.diffCents, 20_000);
  }
});

test("checkoutSchema strips client-supplied price fields", () => {
  const parsed = checkoutSchema.safeParse({
    storeSlug: "demo-shop",
    items: [{ productId: "p1", size: "M", color: "Black", quantity: 1 }],
    fullName: "Jane Doe",
    email: "jane@example.com",
    phone: "0712345678",
    fulfillment: "delivery",
    area: "Westlands",
    street: "Waiyaki Way",
    deliveryFeeCents: 1,
    totalCents: 1,
    rateCardVersion: 99,
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal("deliveryFeeCents" in parsed.data, false);
    assert.equal("totalCents" in parsed.data, false);
    assert.equal("rateCardVersion" in parsed.data, false);
  }
});

test("AI generation schema and prompt support optional weightKg and shippingCategory suggestions", () => {
  const req = buildCommerceGenerationRequest({
    systemPrompt: "Test",
    industry: "apparel",
    sizes: ["M"],
    colours: ["Black"],
  });
  assert.ok(req.user.includes("weightKg"));
  assert.ok(req.user.includes("shippingCategory"));
  const parsed = generationSchema.safeParse({
    name: "Canvas Tote",
    subtitle: "Durable carryall",
    description: "Heavy cotton canvas bag.",
    category: "Bags",
    gender: "unisex",
    kids: false,
    departments: ["Accessories"],
    tags: ["tote"],
    weightKg: 0.45,
    shippingCategory: "standard",
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal(parsed.data.weightKg, 0.45);
    assert.equal(parsed.data.shippingCategory, "standard");
  }
});

test("quoteDeliveryOptions auto-discovers active DB rate cards when delivery_providers is empty and respects disabledProviderIds", () => {
  const g4sRateCard = makeRateCard("g4s", [
    {
      provider: "G4S",
      service: "Parcel",
      originZone: null,
      destinationZone: "Eldoret",
      minWeightKg: 0,
      maxWeightKg: 5,
      basePriceCents: 45_600,
      extraPerKgCents: 6_500,
      fuelSurchargePct: null,
      remoteSurchargeCents: null,
      vatIncluded: true,
      currency: "KES",
      maxLengthCm: null,
      maxLengthGirthCm: null,
      volumetricDivisor: null,
      minDays: 2,
      maxDays: 4,
      effectiveFrom: null,
      sourceUrl: null,
    },
  ]);
  const g4sZoneCard = makeZoneCard("g4s", [
    {
      provider: "G4S",
      country: "KE",
      county: "",
      townOrPostcodePrefix: "Eldoret",
      destinationZone: "Eldoret",
      isRemote: false,
    },
  ]);
  const shop = baseShop({
    usesCatalogueProviders: false,
    providers: [],
    deliveryFeeCents: 0,
    handlingFeeCents: 0,
    rateCards: [g4sRateCard],
    zoneCards: [g4sZoneCard],
  });
  const quote = quoteDeliveryOptions({
    shop,
    items: [{ productId: "p1", quantity: 1, product: { weightKg: 0.5 } }],
    subtotalCents: 200_000,
    destination: { country: "KE", area: "Eldoret" },
  });
  assert.equal(quote.unavailable, false);
  assert.equal(quote.options.length, 1);
  assert.equal(quote.options[0].providerId, "g4s");
  assert.equal(quote.options[0].feeCents, 45_600);
  assert.equal(quote.options[0].isEstimated, false);

  // Explicit Admin disable overrides auto-discovery
  const disabledQuote = quoteDeliveryOptions({
    shop: { ...shop, disabledProviderIds: ["g4s"] },
    items: [{ productId: "p1", quantity: 1, product: { weightKg: 0.5 } }],
    subtotalCents: 200_000,
    destination: { country: "KE", area: "Eldoret" },
  });
  assert.equal(disabledQuote.options[0]?.providerId, "");
  assert.equal(disabledQuote.options[0]?.isEstimated, true);
  assert.equal(disabledQuote.options[0]?.estimateReason, "Flat shop fee");
});

test("indexCardsByProvider prefers exact lowercase slug over stale mixed-case duplicates", () => {
  const stale = makeRateCard("G4S", [], "stale-id", 1);
  const canonical = makeRateCard("g4s", [], "canonical-id", 1);
  const indexed = indexCardsByProvider([canonical, stale]);
  assert.equal(indexed.get("g4s")?.id, "canonical-id");
  const indexedReversed = indexCardsByProvider([stale, canonical]);
  assert.equal(indexedReversed.get("g4s")?.id, "canonical-id");
});

test("legacy Wells Fargo cards resolve to the Fargo catalogue provider", () => {
  const legacy = makeZoneCard("Wells Fargo", [], "legacy-id", 1);
  assert.equal(indexCardsByProvider([legacy]).get("fargo")?.id, "legacy-id");
  const res = validateZoneImport({
    table: parseCsvTable(
      "provider,country,county,town_or_postcode_prefix,destination_zone,is_remote\nWells Fargo,KE,,Nakuru,Nakuru,false",
    ),
    mapping: autoMapColumns(
      ["provider", "country", "county", "town_or_postcode_prefix", "destination_zone", "is_remote"],
      "zones",
    ),
    country: "KE",
    expectedProviderId: "fargo",
  });
  assert.equal(res.ok, true);
  assert.equal(res.rows[0].provider, "fargo");
});

test("fastestDeliveryDuration and bagDeliveryDurationNote show only fastest duration without any fees", () => {
  const dpdCard = makeRateCard("dpd", [
    {
      provider: "DPD",
      service: "2-Day",
      originZone: null,
      destinationZone: "UK",
      minWeightKg: 0,
      maxWeightKg: 2,
      basePriceCents: 799,
      extraPerKgCents: null,
      fuelSurchargePct: null,
      remoteSurchargeCents: null,
      vatIncluded: true,
      currency: "GBP",
      maxLengthCm: null,
      maxLengthGirthCm: null,
      volumetricDivisor: null,
      minDays: 2,
      maxDays: 2,
      effectiveFrom: null,
      sourceUrl: null,
    },
    {
      provider: "DPD",
      service: "Next Day",
      originZone: null,
      destinationZone: "UK",
      minWeightKg: 0,
      maxWeightKg: 2,
      basePriceCents: 949,
      extraPerKgCents: null,
      fuelSurchargePct: null,
      remoteSurchargeCents: null,
      vatIncluded: true,
      currency: "GBP",
      maxLengthCm: null,
      maxLengthGirthCm: null,
      volumetricDivisor: null,
      minDays: 1,
      maxDays: 1,
      effectiveFrom: null,
      sourceUrl: null,
    },
  ]);
  const fastest = fastestDeliveryDuration({ rateCards: [dpdCard] });
  assert.deepEqual(fastest, { minDays: 1, maxDays: 1 });

  const note = bagDeliveryDurationNote({
    deliveryEnabled: true,
    fastestDeliveryDays: fastest,
  });
  assert.equal(note, "Fastest delivery: 1 day.");
  assert.doesNotMatch(note, /£|KES|GBP|Free|fee/i);

  const emptyNote = bagDeliveryDurationNote({ deliveryEnabled: true, fastestDeliveryDays: null });
  assert.equal(emptyNote, "Delivery options are shown at checkout.");
});

test("findNearestZone maps an unlisted Kenyan location to the closest covered zone", () => {
  const zones: ZoneRule[] = [
    { provider: "g4s", country: "KE", county: "", townOrPostcodePrefix: "Athi River", destinationZone: "Athi River", isRemote: false },
    { provider: "g4s", country: "KE", county: "", townOrPostcodePrefix: "Eldoret", destinationZone: "Eldoret", isRemote: false },
  ];
  const fromText = findNearestZone(zones, { country: "KE", area: "Westlands, Nairobi" });
  assert.equal(fromText?.rule.destinationZone, "Athi River");
  assert.equal(fromText?.matchedBy, "distance");
  assert.ok(typeof fromText?.distanceKm === "number" && fromText.distanceKm < 40);

  // A pin overrides the text place name and picks the zone nearest the pin.
  const fromPin = findNearestZone(zones, {
    country: "KE",
    area: "Westlands, Nairobi",
    lat: 0.5143,
    lng: 35.2698,
  });
  assert.equal(fromPin?.rule.destinationZone, "Eldoret");

  // Restricting to zones that actually have rates prevents dead-end matches.
  const restricted = findNearestZone(zones, { country: "KE", area: "Westlands, Nairobi" }, {
    allowedDestinationZones: new Set(["eldoret"]),
  });
  assert.equal(restricted?.rule.destinationZone, "Eldoret");
});

test("quoteDeliveryOptions prices an unlisted area using the nearest rate-card zone instead of an estimated fee", () => {
  const zoneCard = makeZoneCard("g4s", [
    { provider: "g4s", country: "KE", county: "", townOrPostcodePrefix: "Athi River", destinationZone: "Athi River", isRemote: false },
  ]);
  const rateCard = makeRateCard("g4s", [
    {
      provider: "g4s",
      service: "Parcel",
      originZone: null,
      destinationZone: "Athi River",
      minWeightKg: 0,
      maxWeightKg: 5,
      basePriceCents: 45_600,
      extraPerKgCents: null,
      fuelSurchargePct: null,
      remoteSurchargeCents: null,
      vatIncluded: true,
      currency: "KES",
      maxLengthCm: null,
      maxLengthGirthCm: null,
      volumetricDivisor: null,
      minDays: 1,
      maxDays: 2,
      effectiveFrom: null,
      sourceUrl: null,
    },
  ]);
  const shop = baseShop({
    providers: [
      {
        id: "g4s",
        name: "G4S Courier",
        logoPath: "",
        enabled: true,
        feeCents: 45_000,
        minDays: 2,
        maxDays: 4,
        zones: [],
        displayOrder: 0,
        instructions: "",
      },
    ],
    rateCards: [rateCard],
    zoneCards: [zoneCard],
  });
  const quote = quoteDeliveryOptions({
    shop,
    items: [{ productId: "p1", quantity: 1, product: { weightKg: 0.5 } }],
    subtotalCents: 100_000,
    destination: { country: "KE", area: "Westlands, Nairobi" },
  });
  assert.equal(quote.unavailable, false);
  assert.equal(quote.options.length, 1);
  assert.equal(quote.options[0].isEstimated, false);
  assert.equal(quote.options[0].estimateReason, null);
  assert.equal(quote.options[0].zoneMatch, "nearest");
  assert.equal(quote.options[0].zone, "Athi River");
  assert.equal(quote.options[0].feeCents, 50_600); // 45,600 + 5,000 handling
  assert.ok(quote.options[0].breakdown !== null);
});

test("multi-item basket keeps rate-card pricing even when an item has no recorded weight", () => {
  const zoneCard = makeZoneCard("g4s", [
    { provider: "g4s", country: "KE", county: "", townOrPostcodePrefix: "Eldoret", destinationZone: "Eldoret", isRemote: false },
  ]);
  const rateCard = makeRateCard("g4s", [
    {
      provider: "g4s",
      service: "Parcel",
      originZone: null,
      destinationZone: "Eldoret",
      minWeightKg: 0,
      maxWeightKg: 5,
      basePriceCents: 45_600,
      extraPerKgCents: 6_500,
      fuelSurchargePct: null,
      remoteSurchargeCents: null,
      vatIncluded: true,
      currency: "KES",
      maxLengthCm: null,
      maxLengthGirthCm: null,
      volumetricDivisor: null,
      minDays: 1,
      maxDays: 2,
      effectiveFrom: null,
      sourceUrl: null,
    },
  ]);
  const shop = baseShop({
    providers: [
      {
        id: "g4s",
        name: "G4S Courier",
        logoPath: "",
        enabled: true,
        feeCents: 45_000,
        minDays: 2,
        maxDays: 4,
        zones: [],
        displayOrder: 0,
        instructions: "",
      },
    ],
    rateCards: [rateCard],
    zoneCards: [zoneCard],
  });
  const quote = quoteDeliveryOptions({
    shop,
    items: [
      { productId: "p1", quantity: 1, product: { weightKg: 0.5 } },
      { productId: "p2", quantity: 1, product: { weightKg: null } },
    ],
    subtotalCents: 100_000,
    destination: { country: "KE", area: "Eldoret" },
  });
  assert.equal(quote.unavailable, false);
  assert.equal(quote.options.length, 1);
  assert.equal(quote.options[0].isEstimated, false);
  assert.equal(quote.options[0].weightAssumed, true);
  assert.equal(quote.options[0].actualWeightKg, 1.7); // 0.5 + 1 assumed + 0.2 packaging
  assert.equal(quote.options[0].feeCents, 50_600);
});

test("multi-item basket above the top weight band stays on the rate card instead of default fee", () => {
  const zoneCard = makeZoneCard("fargo", [
    { provider: "fargo", country: "KE", county: "", townOrPostcodePrefix: "Nakuru", destinationZone: "Nakuru", isRemote: false },
  ]);
  const rateCard = makeRateCard("fargo", [
    {
      provider: "fargo",
      service: "Parcel",
      originZone: null,
      destinationZone: "Nakuru",
      minWeightKg: 0,
      maxWeightKg: 5,
      basePriceCents: 36_000,
      extraPerKgCents: null,
      fuelSurchargePct: null,
      remoteSurchargeCents: null,
      vatIncluded: true,
      currency: "KES",
      maxLengthCm: null,
      maxLengthGirthCm: null,
      volumetricDivisor: null,
      minDays: 1,
      maxDays: 2,
      effectiveFrom: null,
      sourceUrl: null,
    },
  ]);
  const shop = baseShop({
    providers: [
      {
        id: "fargo",
        name: "Fargo",
        logoPath: "",
        enabled: true,
        feeCents: 45_000,
        minDays: 1,
        maxDays: 2,
        zones: [],
        displayOrder: 0,
        instructions: "",
      },
    ],
    rateCards: [rateCard],
    zoneCards: [zoneCard],
  });
  const quote = quoteDeliveryOptions({
    shop,
    items: [
      { productId: "p1", quantity: 3, product: { weightKg: 2 } },
      { productId: "p2", quantity: 1, product: { weightKg: 1 } },
    ],
    subtotalCents: 100_000,
    destination: { country: "KE", area: "Nakuru" },
  });
  assert.equal(quote.unavailable, false);
  assert.equal(quote.options.length, 1);
  assert.equal(quote.options[0].isEstimated, false);
  assert.equal(quote.options[0].topBandApplied, true);
  assert.equal(quote.options[0].feeCents, 41_000); // 36,000 + 5,000 handling
});

