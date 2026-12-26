import assert from "node:assert/strict";
import test from "node:test";
import {
  combineDeliveryEstimates,
  estimateDelivery,
  formatEstimateDateRange,
  formatEstimateDays,
  readDeliveryEstimateConfig,
  resolveDeliveryZone,
  type DeliveryEstimateConfig,
} from "./delivery-estimate";

const baseConfig: DeliveryEstimateConfig = {
  dispatchTown: "Harbourtown",
  dispatchCounty: "Northshire",
  timezone: "Europe/London",
  localDays: { min: 1, max: 2 },
  majorDays: { min: 2, max: 4 },
  remoteDays: { min: 4, max: 7 },
  cutoffTime: "14:00",
  dispatchDays: ["mon", "tue", "wed", "thu", "fri"],
  holidays: [],
  majorTowns: ["Midcity", "Portville"],
};

test("unconfigured configs return configured: false", () => {
  assert.deepEqual(estimateDelivery(null, "Harbourtown"), { configured: false, zone: null, destination: null });
  assert.deepEqual(estimateDelivery(undefined, "Midcity"), { configured: false, zone: null, destination: null });
  assert.equal(readDeliveryEstimateConfig({}), null);
  assert.equal(readDeliveryEstimateConfig({ ...baseConfig, dispatchTown: "   " }), null);
  assert.equal(readDeliveryEstimateConfig({ ...baseConfig, timezone: "Not/A_Zone" }), null);
  assert.equal(readDeliveryEstimateConfig({ ...baseConfig, cutoffTime: "25:00" }), null);
  assert.equal(readDeliveryEstimateConfig({ ...baseConfig, dispatchDays: [] }), null);
  assert.equal(readDeliveryEstimateConfig({ ...baseConfig, localDays: { min: 3, max: 1 } }), null);
});

test("no destination shows local-to-remote range with zone null", () => {
  // Wednesday 2026-05-06 09:00 UTC (10:00 BST in Europe/London, before 14:00 cut-off)
  const now = new Date("2026-05-06T09:00:00Z");
  const result = estimateDelivery(baseConfig, "", now);
  assert.equal(result.configured, true);
  if (!result.configured) return;
  assert.equal(result.zone, null);
  assert.equal(result.destination, null);
  assert.equal(result.minDays, 1);
  assert.equal(result.maxDays, 7);
  assert.equal(formatEstimateDays(result.minDays, result.maxDays), "1–7 days");
});

test("zone matching uses exact town names without straight-line distance", () => {
  assert.equal(resolveDeliveryZone("Harbourtown", baseConfig), "local");
  assert.equal(resolveDeliveryZone("River Lane, harbourtown", baseConfig), "local");
  assert.equal(resolveDeliveryZone("Midcity", baseConfig), "major");
  assert.equal(resolveDeliveryZone("Old Quarter, portville, South", baseConfig), "major");
  assert.equal(resolveDeliveryZone("Hilltop Village", baseConfig), "remote");
});

test("before cut-off dispatches same day; at or after cut-off shifts to next dispatch day", () => {
  // In Europe/London during BST (+01:00), 12:30 UTC is 13:30 local (before 14:00).
  const before = estimateDelivery(baseConfig, "Harbourtown", new Date("2026-05-06T12:30:00Z"));
  assert.equal(before.configured, true);
  if (before.configured) {
    assert.equal(before.dispatchDate, "2026-05-06");
    assert.equal(before.minDate, "2026-05-07");
    assert.equal(before.maxDate, "2026-05-08");
  }

  // 13:00 UTC is 14:00 BST (at cut-off -> shifts to Thursday 2026-05-07).
  const atCutoff = estimateDelivery(baseConfig, "Harbourtown", new Date("2026-05-06T13:00:00Z"));
  assert.equal(atCutoff.configured, true);
  if (atCutoff.configured) {
    assert.equal(atCutoff.dispatchDate, "2026-05-07");
    assert.equal(atCutoff.minDate, "2026-05-08");
    // Saturday 2026-05-09 counts (only Sundays and holidays are skipped).
    assert.equal(atCutoff.maxDate, "2026-05-09");
  }
});

test("non-dispatch weekend days shift dispatch to next dispatch day and delivery skips Sundays", () => {
  // Saturday 2026-05-09 10:00 UTC (11:00 BST) — Saturday is NOT a dispatch day.
  const fromSaturday = estimateDelivery(baseConfig, "Midcity", new Date("2026-05-09T10:00:00Z"));
  assert.equal(fromSaturday.configured, true);
  if (fromSaturday.configured) {
    assert.equal(fromSaturday.dispatchDate, "2026-05-11"); // Monday
    assert.equal(fromSaturday.minDate, "2026-05-13"); // +2: Tue, Wed
    assert.equal(fromSaturday.maxDate, "2026-05-15"); // +4: Tue, Wed, Thu, Fri
  }

  // Friday 2026-05-08 09:00 UTC (10:00 BST) — dispatch Friday, +2 skips Sunday 2026-05-10 -> Sat, Mon.
  const acrossSunday = estimateDelivery(baseConfig, "Harbourtown", new Date("2026-05-08T09:00:00Z"));
  assert.equal(acrossSunday.configured, true);
  if (acrossSunday.configured) {
    assert.equal(acrossSunday.dispatchDate, "2026-05-08");
    assert.equal(acrossSunday.minDate, "2026-05-09"); // Saturday
    assert.equal(acrossSunday.maxDate, "2026-05-11"); // Monday (Sunday skipped)
  }
});

test("holidays delay dispatch day and are skipped while counting delivery days", () => {
  const holidayConfig: DeliveryEstimateConfig = {
    ...baseConfig,
    holidays: ["2026-05-07", "2026-05-11"],
  };
  // Thursday 2026-05-07 is a holiday -> dispatch shifts to Friday 2026-05-08.
  // Counting +2 from Friday skips Sunday (2026-05-10) AND holiday Monday (2026-05-11):
  // day 1 = Saturday 2026-05-09, day 2 = Tuesday 2026-05-12.
  const result = estimateDelivery(holidayConfig, "Harbourtown", new Date("2026-05-07T08:00:00Z"));
  assert.equal(result.configured, true);
  if (result.configured) {
    assert.equal(result.dispatchDate, "2026-05-08");
    assert.equal(result.minDate, "2026-05-09");
    assert.equal(result.maxDate, "2026-05-12");
  }
});

test("respects shop timezone independently for cut-off comparison", () => {
  // 2026-05-06T12:00:00Z is 13:00 BST (before 14:00) in Europe/London,
  // and 15:00 EAT (after 14:00) in Africa/Nairobi.
  const uk = estimateDelivery({ ...baseConfig, timezone: "Europe/London" }, "Harbourtown", new Date("2026-05-06T12:00:00Z"));
  const eat = estimateDelivery({ ...baseConfig, timezone: "Africa/Nairobi" }, "Harbourtown", new Date("2026-05-06T12:00:00Z"));
  assert.equal(uk.configured, true);
  assert.equal(eat.configured, true);
  if (uk.configured && eat.configured) {
    assert.equal(uk.dispatchDate, "2026-05-06");
    assert.equal(eat.dispatchDate, "2026-05-07");
  }
});

test("combineDeliveryEstimates merges multi-shop ranges conservatively", () => {
  const now = new Date("2026-05-06T09:00:00Z");
  const local = estimateDelivery(baseConfig, "Harbourtown", now);
  const remote = estimateDelivery(baseConfig, "Hilltop Village", now);
  const combined = combineDeliveryEstimates([local, remote, estimateDelivery(null, "Harbourtown", now)]);
  assert.equal(combined.configured, true);
  if (combined.configured && local.configured && remote.configured) {
    assert.equal(combined.zone, "remote");
    assert.equal(combined.minDays, local.minDays);
    assert.equal(combined.maxDays, remote.maxDays);
    assert.equal(combined.minDate, local.minDate);
    assert.equal(combined.maxDate, remote.maxDate);
  }
  assert.equal(formatEstimateDateRange("2026-05-07", "2026-05-07"), "Thu 7 May");
});
