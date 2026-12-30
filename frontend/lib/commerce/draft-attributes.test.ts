import assert from "node:assert/strict";
import test from "node:test";
import { effectiveAttributes } from "./draft";
import { variantRules } from "../industries";

test("typing a size first keeps the apparel colour option on", () => {
  const attributes = effectiveAttributes({ colours: [], sizes: ["M"] }, "apparel");
  const rules = variantRules("apparel", attributes);
  assert.equal(rules.colour, true);
  assert.equal(rules.size, true);
});

test("typing a colour first keeps the apparel size option on", () => {
  const attributes = effectiveAttributes({ colours: ["Blue"], sizes: [] }, "apparel");
  const rules = variantRules("apparel", attributes);
  assert.equal(rules.colour, true);
  assert.equal(rules.size, true);
});

test("an explicit uncheck stays off even after a size is filled", () => {
  const attributes = effectiveAttributes({ attributes: { colour: false, size: true }, colours: [], sizes: ["M"] }, "apparel");
  const rules = variantRules("apparel", attributes);
  assert.equal(rules.colour, false);
  assert.equal(rules.size, true);
});
