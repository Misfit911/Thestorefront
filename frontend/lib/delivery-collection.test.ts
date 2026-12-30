import assert from "node:assert/strict";
import test from "node:test";
import {
  activeMtaaniPoints,
  coordinatesInCountry,
  enabledShopProviders,
  mtaaniDirectionsHref,
  providerCatalogueForCountry,
  readShopProviders,
  resolveOrderFulfillment,
  type FulfillmentStoreContext,
} from "./delivery-providers";
import { bagDeliveryNote, DEMO_DELIVERY_RETURNS } from "./policy";
import { checkoutSchema, deliveryCollectionSettingsSchema } from "./validators";
import { orderReceiptEmail } from "./email-templates";
import { shopMethods } from "./shop-methods";
import { nextStatuses } from "./order-status";
import type { DeliveryEstimateConfig } from "./delivery-estimate";
import type { OrderReceipt } from "./types";

const KE_ESTIMATE_CONFIG: DeliveryEstimateConfig = {
  dispatchTown: "Kisumu",
  dispatchCounty: "Kisumu",
  timezone: "Africa/Nairobi",
  localDays: { min: 1, max: 2 },
  majorDays: { min: 2, max: 4 },
  remoteDays: { min: 4, max: 6 },
  cutoffTime: "14:00",
  dispatchDays: ["mon", "tue", "wed", "thu", "fri"],
  holidays: [],
  majorTowns: ["Eldoret", "Mombasa"],
};

const GB_ESTIMATE_CONFIG: DeliveryEstimateConfig = {
  dispatchTown: "Bristol",
  dispatchCounty: "Bristol",
  timezone: "Europe/London",
  localDays: { min: 1, max: 1 },
  majorDays: { min: 2, max: 3 },
  remoteDays: { min: 3, max: 5 },
  cutoffTime: "15:00",
  dispatchDays: ["mon", "tue", "wed", "thu", "fri"],
  holidays: [],
  majorTowns: ["Manchester", "Leeds"],
};

function keStore(overrides: Partial<FulfillmentStoreContext> = {}): FulfillmentStoreContext {
  return {
    country: "KE",
    timezone: "Africa/Nairobi",
    location: "Kisumu CBD",
    pickupAddress: "Oginga Odinga Street, Kisumu",
    deliveryEnabled: true,
    pickupEnabled: true,
    mtaaniEnabled: true,
    deliveryFeeCents: 30000,
    freeDeliveryThresholdCents: 500000,
    deliveryProviders: [
      {
        id: "fargo",
        enabled: true,
        feeCents: 35000,
        minDays: 1,
        maxDays: 2,
        zones: ["local", "major"],
        displayOrder: 0,
        instructions: "Weekday dispatch",
      },
      {
        id: "g4s",
        enabled: false,
        feeCents: 25000,
        minDays: 1,
        maxDays: 3,
        zones: [],
        displayOrder: 1,
        instructions: "",
      },
      {
        id: "dhl-express",
        enabled: true,
        feeCents: 80000,
        minDays: 1,
        maxDays: 1,
        zones: [],
        displayOrder: 2,
        instructions: "",
      },
    ],
    pickupLocations: [],
    mtaaniPoints: [
      {
        id: "pt-active",
        name: "CBD Hub",
        town: "Kisumu",
        county: "Kisumu",
        address: "Jomo Kenyatta Hwy",
        landmark: "Near Main Stage",
        lat: -0.0917,
        lng: 34.768,
        contact: "0700111222",
        feeCents: 15000,
        availabilityEstimate: "Ready in 1-2 business days",
        active: true,
        displayOrder: 0,
      },
      {
        id: "pt-inactive",
        name: "Closed Point",
        town: "Eldoret",
        county: "Uasin Gishu",
        address: "Uganda Rd",
        landmark: "",
        lat: null,
        lng: null,
        contact: "",
        feeCents: 12000,
        availabilityEstimate: "",
        active: false,
        displayOrder: 1,
      },
    ],
    deliveryEstimateConfig: KE_ESTIMATE_CONFIG,
    vatInclusiveLabel: false,
    ...overrides,
  };
}

function gbStore(overrides: Partial<FulfillmentStoreContext> = {}): FulfillmentStoreContext {
  return {
    country: "GB",
    timezone: "Europe/London",
    location: "Bristol",
    pickupAddress: "1 High Street, Bristol",
    deliveryEnabled: true,
    pickupEnabled: true,
    mtaaniEnabled: false,
    deliveryFeeCents: 499,
    freeDeliveryThresholdCents: 5000,
    deliveryProviders: [
      {
        id: "royal-mail",
        enabled: true,
        feeCents: 399,
        minDays: 2,
        maxDays: 4,
        zones: [],
        displayOrder: 0,
        instructions: "Tracked 48",
      },
      {
        id: "dpd",
        enabled: true,
        feeCents: 699,
        minDays: 1,
        maxDays: 1,
        zones: ["local", "major"],
        displayOrder: 1,
        instructions: "",
      },
    ],
    pickupLocations: [],
    mtaaniPoints: [],
    deliveryEstimateConfig: GB_ESTIMATE_CONFIG,
    vatInclusiveLabel: true,
    ...overrides,
  };
}

test("country catalogues return exact KE and UK providers with no leakage", () => {
  const ke = providerCatalogueForCountry("KE").map((p) => p.id);
  const gb = providerCatalogueForCountry("GB").map((p) => p.id);
  const uk = providerCatalogueForCountry("UK").map((p) => p.id);

  assert.deepEqual(ke, ["fargo", "g4s", "posta-kenya", "dhl-express", "siginon", "easy-coach", "modern-coast"]);
  assert.deepEqual(gb, ["royal-mail", "evri", "dpd", "inpost", "parcelforce", "ups"]);
  assert.deepEqual(uk, gb);
  assert.deepEqual(providerCatalogueForCountry("US"), []);

  // Cross-country provider entries are ignored when reading shop providers.
  const mixed = readShopProviders(
    [
      { id: "royal-mail", enabled: true, feeCents: 400, minDays: 1, maxDays: 2, zones: [], displayOrder: 0 },
      { id: "fargo", enabled: true, feeCents: 35000, minDays: 1, maxDays: 2, zones: [], displayOrder: 1 },
    ],
    "KE",
  );
  assert.deepEqual(mixed.map((p) => p.id), ["fargo"]);
});

test("unconfigured and disabled providers stay excluded and never invent rates", () => {
  const store = keStore();
  assert.deepEqual(
    enabledShopProviders(store.deliveryProviders, "KE").map((p) => p.id),
    ["fargo", "dhl-express"],
  );
  assert.deepEqual(readShopProviders([], "KE"), []);

  const disabledRes = resolveOrderFulfillment({
    store,
    subtotalCents: 100000,
    request: { fulfillment: "delivery", deliveryProvider: "g4s", area: "Kisumu", street: "Main St" },
    legacyPickupText: store.pickupAddress,
  });
  assert.equal(disabledRes.ok, false);
});

test("client fee/total/estimate tampering is stripped by schema and ignored server-side", () => {
  const parsed = checkoutSchema.safeParse({
    storeSlug: "demo",
    items: [{ productId: "p1", size: null, color: null, quantity: 1 }],
    fullName: "Jane Doe",
    email: "jane@example.com",
    phone: "0712345678",
    fulfillment: "delivery",
    area: "Kisumu",
    street: "Oginga Odinga St",
    deliveryProvider: "fargo",
    // Tampered client fields:
    deliveryFeeCents: 0,
    totalCents: 1,
    estimateLabel: "Tomorrow free",
  });
  assert.equal(parsed.success, true);
  if (parsed.success) {
    assert.equal("deliveryFeeCents" in parsed.data, false);
    assert.equal("totalCents" in parsed.data, false);
    assert.equal("estimateLabel" in parsed.data, false);
  }

  const res = resolveOrderFulfillment({
    store: keStore(),
    subtotalCents: 100000,
    request: {
      fulfillment: "delivery",
      deliveryProvider: "fargo",
      area: "Kisumu",
      street: "Oginga Odinga St",
      building: "Block B",
      instructions: "Call at gate",
    },
    legacyPickupText: "Oginga Odinga Street, Kisumu",
    now: new Date("2026-05-04T08:00:00Z"),
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.value.deliveryFeeCents, 35000);
    assert.equal(res.value.deliveryProviderId, "fargo");
    assert.equal(res.value.deliveryProviderName, "Fargo");
    assert.equal(res.value.building, "Block B");
    assert.equal(res.value.instructions, "Call at gate");
    assert.ok(res.value.estimateLabel);
  }
});

test("cross-shop provider, pickup location, and Mtaani point IDs are rejected", () => {
  const store = keStore();

  const foreignProvider = resolveOrderFulfillment({
    store,
    subtotalCents: 100000,
    request: { fulfillment: "delivery", deliveryProvider: "royal-mail", area: "Kisumu", street: "Main St" },
    legacyPickupText: store.pickupAddress,
  });
  assert.equal(foreignProvider.ok, false);

  const foreignMtaani = resolveOrderFulfillment({
    store,
    subtotalCents: 100000,
    request: { fulfillment: "mtaani", pickupPointId: "other-shop-point" },
    legacyPickupText: store.pickupAddress,
  });
  assert.equal(foreignMtaani.ok, false);

  const foreignPickupLoc = resolveOrderFulfillment({
    store,
    subtotalCents: 100000,
    request: { fulfillment: "pickup", pickupLocationId: "other-shop-branch" },
    legacyPickupText: store.pickupAddress,
  });
  assert.equal(foreignPickupLoc.ok, false);
});

test("wrong-country and unpaired coordinates are rejected", () => {
  assert.equal(coordinatesInCountry(-1.2921, 36.8219, "KE"), true);
  assert.equal(coordinatesInCountry(51.5074, -0.1278, "KE"), false);
  assert.equal(coordinatesInCountry(51.5074, -0.1278, "GB"), true);
  assert.equal(coordinatesInCountry(-1.2921, 36.8219, "GB"), false);

  const keLondon = resolveOrderFulfillment({
    store: keStore(),
    subtotalCents: 100000,
    request: {
      fulfillment: "delivery",
      deliveryProvider: "fargo",
      area: "Kisumu",
      street: "Main St",
      lat: 51.5074,
      lng: -0.1278,
    },
    legacyPickupText: "Kisumu",
  });
  assert.equal(keLondon.ok, false);

  const gbNairobi = resolveOrderFulfillment({
    store: gbStore(),
    subtotalCents: 2000,
    request: {
      fulfillment: "delivery",
      deliveryProvider: "royal-mail",
      area: "Bristol",
      street: "High St",
      lat: -1.2921,
      lng: 36.8219,
    },
    legacyPickupText: "Bristol",
  });
  assert.equal(gbNairobi.ok, false);

  const unpaired = resolveOrderFulfillment({
    store: keStore(),
    subtotalCents: 100000,
    request: { fulfillment: "delivery", deliveryProvider: "fargo", area: "Kisumu", street: "Main St", lat: -0.09 },
    legacyPickupText: "Kisumu",
  });
  assert.equal(unpaired.ok, false);
});

test("zone restriction prevents ineligible provider selection", () => {
  const remoteRes = resolveOrderFulfillment({
    store: keStore(),
    subtotalCents: 100000,
    request: { fulfillment: "delivery", deliveryProvider: "fargo", area: "Lodwar", street: "Town Centre" },
    legacyPickupText: "Kisumu",
  });
  assert.equal(remoteRes.ok, false);

  // DHL Express has no zone restriction so it remains eligible for remote areas.
  const dhlRes = resolveOrderFulfillment({
    store: keStore(),
    subtotalCents: 100000,
    request: { fulfillment: "delivery", deliveryProvider: "dhl-express", area: "Lodwar", street: "Town Centre" },
    legacyPickupText: "Kisumu",
  });
  assert.equal(dhlRes.ok, true);
});

test("store pickup is free while Pickup Mtaani charges point fee and ignores free delivery threshold", () => {
  const store = keStore({ freeDeliveryThresholdCents: 50000 });

  // Store pickup is free.
  const storePickup = resolveOrderFulfillment({
    store,
    subtotalCents: 20000,
    request: { fulfillment: "pickup", pickupLocationId: "store-default" },
    legacyPickupText: store.pickupAddress,
  });
  assert.equal(storePickup.ok, true);
  if (storePickup.ok) {
    assert.equal(storePickup.value.method, "pickup");
    assert.equal(storePickup.value.deliveryFeeCents, 0);
  }

  // Mtaani requires no street address and charges point fee EVEN when subtotal exceeds free delivery threshold.
  const mtaaniSchema = checkoutSchema.safeParse({
    storeSlug: "demo",
    items: [{ productId: "p1", size: null, color: null, quantity: 1 }],
    fullName: "Jane Doe",
    email: "jane@example.com",
    phone: "0712345678",
    fulfillment: "mtaani",
    pickupPointId: "pt-active",
  });
  assert.equal(mtaaniSchema.success, true);

  const mtaaniRes = resolveOrderFulfillment({
    store,
    subtotalCents: 100000, // exceeds 50000 freeDeliveryThresholdCents
    request: { fulfillment: "mtaani", pickupPointId: "pt-active" },
    legacyPickupText: store.pickupAddress,
  });
  assert.equal(mtaaniRes.ok, true);
  if (mtaaniRes.ok) {
    assert.equal(mtaaniRes.value.method, "mtaani");
    assert.equal(mtaaniRes.value.deliveryFeeCents, 15000);
    assert.equal(mtaaniRes.value.pickupPointId, "pt-active");
    assert.equal(mtaaniRes.value.pickupPointName, "CBD Hub");
    assert.equal(mtaaniRes.value.estimateLabel, "Ready in 1-2 business days");
  }

  // Inactive Mtaani point is rejected.
  const inactiveRes = resolveOrderFulfillment({
    store,
    subtotalCents: 100000,
    request: { fulfillment: "mtaani", pickupPointId: "pt-inactive" },
    legacyPickupText: store.pickupAddress,
  });
  assert.equal(inactiveRes.ok, false);

  // Mtaani rejected on UK shops.
  const ukMtaani = resolveOrderFulfillment({
    store: gbStore({ mtaaniEnabled: true }),
    subtotalCents: 10000,
    request: { fulfillment: "mtaani", pickupPointId: "pt-active" },
    legacyPickupText: "Bristol",
  });
  assert.equal(ukMtaani.ok, false);

  // Directions link uses coordinates when present.
  const active = activeMtaaniPoints(store.mtaaniPoints, "KE", true);
  assert.equal(active.length, 1);
  assert.match(mtaaniDirectionsHref(active[0]), /openstreetmap\.org\/\?mlat=/);

  // shopMethods disables Mtaani when no active points exist.
  const methodsWithPoints = shopMethods({
    pickupEnabled: true,
    deliveryEnabled: true,
    country: "KE",
    mtaaniEnabled: true,
    mtaaniAccount: "",
    mtaaniPoints: store.mtaaniPoints,
    mpesaShortcode: "",
    mpesaPasskey: "",
    mpesaConsumerKey: "",
    mpesaConsumerSecret: "",
    stripePublishableKey: "",
    stripeSecretKey: "",
  });
  assert.equal(methodsWithPoints.mtaani, true);

  const methodsNoActive = shopMethods({
    pickupEnabled: true,
    deliveryEnabled: true,
    country: "KE",
    mtaaniEnabled: true,
    mtaaniAccount: "",
    mtaaniPoints: [{ id: "closed", name: "Closed", town: "Kisumu", address: "Rd", feeCents: 10000, active: false }],
    mpesaShortcode: "",
    mpesaPasskey: "",
    mpesaConsumerKey: "",
    mpesaConsumerSecret: "",
    stripePublishableKey: "",
    stripeSecretKey: "",
  });
  assert.equal(methodsNoActive.mtaani, false);

  // DEMO_DELIVERY_RETURNS refers to free store pickup, not Pickup Mtaani.
  assert.match(DEMO_DELIVERY_RETURNS, /Store pickup is free/i);
  assert.match(DEMO_DELIVERY_RETURNS, /Pickup Mtaani/i);
});

test("legacy shops and old orders remain compatible", () => {
  const legacyStore = keStore({
    deliveryProviders: [],
    deliveryFeeCents: 30000,
    freeDeliveryThresholdCents: 500000,
    mtaaniEnabled: false,
    mtaaniPoints: [],
  });
  const res = resolveOrderFulfillment({
    store: legacyStore,
    subtotalCents: 100000,
    request: { fulfillment: "delivery", area: "Kisumu", street: "Main St" },
    legacyPickupText: legacyStore.pickupAddress,
  });
  assert.equal(res.ok, true);
  if (res.ok) {
    assert.equal(res.value.deliveryFeeCents, 30000);
    assert.equal(res.value.deliveryProviderId, null);
  }

  // Legacy OrderReceipt without new snapshot fields still renders receipt email and status transitions.
  const oldOrder: OrderReceipt = {
    orderId: "ord-old",
    orderNumber: "CK-0001",
    status: "placed",
    statusDetail: null,
    email: "buyer@example.com",
    fullName: "Old Buyer",
    phone: "+254712345678",
    fulfillment: "delivery",
    area: "Westlands",
    street: "Ring Rd",
    note: null,
    pickupAddress: null,
    subtotalCents: 100000,
    deliveryFeeCents: 30000,
    totalCents: 130000,
    paymentMethod: "unpaid",
    mpesaReceipt: null,
    currency: "KES",
    createdAt: "2026-01-01T10:00:00.000Z",
    items: [{ name: "Cap", subtitle: "", size: null, color: null, quantity: 1, unitPriceCents: 100000, image: "" }],
  };
  const email = orderReceiptEmail(oldOrder);
  assert.doesNotMatch(email.text, /VAT inclusive/);
  assert.ok(nextStatuses("placed", "delivery").length > 0);
});

test("bagDeliveryNote builds dynamic copy with no hardcoded Nairobi timings", () => {
  // Nothing configured
  const none = bagDeliveryNote({
    country: "KE",
    currency: "KES",
    deliveryEnabled: false,
    pickupEnabled: false,
    mtaaniEnabled: false,
    deliveryProviders: [],
    mtaaniPoints: [],
    deliveryEstimateConfig: null,
  });
  assert.equal(none, "Delivery options are shown at checkout.");

  // Before selection: lowest enabled fee + threshold (doorstep only) + dispatch town timing (Kisumu, NOT Nairobi)
  const store = keStore();
  const before = bagDeliveryNote({
    country: "KE",
    currency: "KES",
    timezone: "Africa/Nairobi",
    deliveryEnabled: true,
    pickupEnabled: true,
    mtaaniEnabled: true,
    deliveryFeeCents: 0,
    freeDeliveryThresholdCents: 500000,
    deliveryProviders: store.deliveryProviders,
    mtaaniPoints: store.mtaaniPoints,
    deliveryEstimateConfig: KE_ESTIMATE_CONFIG,
    subtotalCents: 100000,
  });
  assert.match(before, /Tracked delivery from KES 350/);
  assert.match(before, /Free doorstep delivery on orders of KES 5,000 or more/);
  assert.match(before, /Kisumu delivery takes/);
  assert.doesNotMatch(before, /Nairobi/);

  // After selection: shows selected fee
  const after = bagDeliveryNote({
    country: "KE",
    currency: "KES",
    timezone: "Africa/Nairobi",
    deliveryEnabled: true,
    pickupEnabled: true,
    mtaaniEnabled: true,
    deliveryFeeCents: 0,
    freeDeliveryThresholdCents: 0, // no threshold
    deliveryProviders: store.deliveryProviders,
    mtaaniPoints: store.mtaaniPoints,
    deliveryEstimateConfig: KE_ESTIMATE_CONFIG,
    selectedMethod: "delivery",
    selectedFeeCents: 80000,
  });
  assert.match(after, /Selected delivery fee is KES 800/);
  assert.doesNotMatch(after, /Free doorstep delivery/);

  // Store pickup selected
  const pickupNote = bagDeliveryNote({
    country: "KE",
    currency: "KES",
    deliveryEnabled: true,
    pickupEnabled: true,
    selectedMethod: "pickup",
    deliveryProviders: store.deliveryProviders,
  });
  assert.equal(pickupNote, "Store pickup is free.");
});

test("VAT inclusive label is label-only and appears only when enabled", () => {
  const baseReceipt: OrderReceipt = {
    orderId: "ord-vat",
    orderNumber: "CK-0002",
    status: "placed",
    statusDetail: null,
    email: "buyer@example.com",
    fullName: "VAT Buyer",
    phone: "+447700900123",
    fulfillment: "delivery",
    area: "Bristol",
    street: "1 High St",
    note: null,
    pickupAddress: null,
    deliveryProvider: "royal-mail",
    deliveryProviderName: "Royal Mail",
    deliveryEstimateLabel: "2–4 business days",
    subtotalCents: 1000,
    deliveryFeeCents: 399,
    totalCents: 1399,
    paymentMethod: "unpaid",
    mpesaReceipt: null,
    currency: "GBP",
    createdAt: "2026-05-01T10:00:00.000Z",
    vatInclusiveLabel: true,
    items: [{ name: "Tee", subtitle: "", size: "M", color: "Black", quantity: 1, unitPriceCents: 1000, image: "" }],
  };

  const withVat = orderReceiptEmail(baseReceipt);
  assert.match(withVat.text, /VAT inclusive/);
  assert.match(withVat.text, /GBP 13\.99|£13\.99/); // Total unchanged

  const withoutVat = orderReceiptEmail({ ...baseReceipt, vatInclusiveLabel: false });
  assert.doesNotMatch(withoutVat.text, /VAT inclusive/);
  assert.match(withoutVat.text, /GBP 13\.99|£13\.99/);
});

test("admin delivery collection validator rejects negative fees, min > max days, and unpaired coordinates", () => {
  const negFee = deliveryCollectionSettingsSchema.safeParse({
    storeId: "s1",
    deliveryEnabled: true,
    pickupEnabled: false,
    vatInclusiveLabel: false,
    mtaaniEnabled: false,
    providers: [{ id: "fargo", enabled: true, fee: -10, minDays: 1, maxDays: 2, zones: [], displayOrder: 0 }],
    mtaaniPoints: [],
  });
  assert.equal(negFee.success, false);

  const badDays = deliveryCollectionSettingsSchema.safeParse({
    storeId: "s1",
    deliveryEnabled: true,
    pickupEnabled: false,
    vatInclusiveLabel: false,
    mtaaniEnabled: false,
    providers: [{ id: "fargo", enabled: true, fee: 300, minDays: 5, maxDays: 2, zones: [], displayOrder: 0 }],
    mtaaniPoints: [],
  });
  assert.equal(badDays.success, false);

  const badCoords = deliveryCollectionSettingsSchema.safeParse({
    storeId: "s1",
    deliveryEnabled: true,
    pickupEnabled: false,
    vatInclusiveLabel: false,
    mtaaniEnabled: true,
    providers: [],
    mtaaniPoints: [
      { id: "p1", name: "Hub", town: "Kisumu", address: "Rd", fee: 100, lat: -0.09, active: true, displayOrder: 0 },
    ],
  });
  assert.equal(badCoords.success, false);

  const valid = deliveryCollectionSettingsSchema.safeParse({
    storeId: "s1",
    deliveryEnabled: true,
    pickupEnabled: true,
    pickupAddress: "Main St",
    freeDeliveryThreshold: 5000,
    vatInclusiveLabel: true,
    mtaaniEnabled: true,
    providers: [{ id: "fargo", enabled: true, fee: 350, minDays: 1, maxDays: 2, zones: ["local"], displayOrder: 0 }],
    mtaaniPoints: [
      {
        id: "p1",
        name: "Hub",
        town: "Kisumu",
        address: "Rd",
        fee: 150,
        lat: -0.0917,
        lng: 34.768,
        active: true,
        displayOrder: 0,
      },
    ],
  });
  assert.equal(valid.success, true);
});
