import assert from "node:assert/strict";
import test from "node:test";
import { buildCommerceGenerationRequest } from "../ai-studio/generation";
import { draftFromModel, emptySeller, mergeGeneratedDraft } from "./draft";
import { generationGroups, imageColourId, imagesForGroup, mergeGroupSections, photoStepIssue, resolveCommerceColours, storedColourKey } from "./colour-groups";

const blue = { id: "group-blue", name: "group-blue" };
const red = { id: "group-red", name: "group-red" };

test("uploads stay unassigned until a colour group is chosen", () => {
  const images = [
    { id: "a", colourName: "", isBaseline: false, sort: 0 },
    { id: "b", colourName: "Default", isBaseline: false, sort: 1 },
  ];
  assert.equal(imageColourId(images[0], [blue]), "");
  assert.equal(imageColourId(images[1], [blue, { id: "legacy", name: "Default" }]), "");
  assert.equal(photoStepIssue({ images, colours: [] })?.field, "primary");
  images[0] = { ...images[0], isBaseline: true };
  assert.equal(photoStepIssue({ images, colours: [blue] })?.field, "colours");
  images[0] = { ...images[0], colourName: blue.id };
  assert.equal(photoStepIssue({ images, colours: [blue] })?.field, "assignment");
  images[1] = { ...images[1], colourName: blue.id };
  assert.equal(photoStepIssue({ images, colours: [blue] }), null);
  assert.equal(imagesForGroup(images, blue).length, 2);
  assert.equal(storedColourKey(blue), blue.id);
  assert.equal(storedColourKey({ id: blue.id, name: "Pale blue" }), "Pale blue");
  assert.equal(photoStepIssue({ images: [{ ...images[0], isBaseline: true, colourName: "" }], colours: [] })?.field, "colours");
});

test("colour groups keep their photographs when names are generated", () => {
  const seller = {
    ...emptySeller(),
    variations: [
      { id: blue.id, colour: "", sizes: [{ size: "M", quantity: 2 }] },
      { id: red.id, colour: "Rust", sizes: [{ size: "M", quantity: 1 }] },
    ],
  };
  const draft = draftFromModel(
    { name: "Shirt", subtitle: "Linen shirt", description: "A linen shirt.", colours: [{ id: red.id, name: "Rust", hex: "#884422" }, { id: blue.id, name: "Pale blue", hex: "#A7C7E7" }] },
    seller,
  );
  assert.deepEqual(draft.colours.map((colour) => ({ id: colour.id, name: colour.name, hex: colour.hex })), [
    { id: blue.id, name: "Pale blue", hex: "#a7c7e7" },
    { id: red.id, name: "Rust", hex: "#884422" },
  ]);
  assert.deepEqual(draft.stock.map((row) => ({ colorName: row.colorName, quantity: row.quantity })), [
    { colorName: "Pale blue", quantity: 2 },
    { colorName: "Rust", quantity: 1 },
  ]);
  const request = buildCommerceGenerationRequest({
    systemPrompt: "Write copy.",
    sizes: ["M"],
    colourGroups: generationGroups([blue, red], [{ id: "a", colourName: blue.id, sort: 0 }, { id: "b", colourName: red.id, sort: 0 }], seller.variations),
    photos: [{ id: "a", groupId: blue.id, primary: true }, { id: "b", groupId: red.id, primary: false }],
  });
  assert.match(request.user, /group-blue/);
  assert.match(request.user, /image a/);
  assert.match(request.user, /Copy this colour name exactly: Rust/);
  assert.match(request.user, /Do not infer groups from image order/);
  assert.equal(request.user.includes("Return exactly one colour"), false);
});

test("describe sections follow colour groups and keep typed sizes", () => {
  const sections = mergeGroupSections([blue, red], [{ id: blue.id, colour: "", sizes: [{ size: "L", quantity: 4 }] }], [{ size: "", quantity: 1 }]);
  assert.equal(sections[0]?.id, blue.id);
  assert.equal(sections[0]?.sizes[0]?.size, "L");
  assert.equal(sections[1]?.id, red.id);
  assert.equal(sections[1]?.colour, "");
  const named = resolveCommerceColours(sections, [{ id: blue.id, name: "Blue", hex: "#224488" }, { id: red.id, name: "Blue", hex: "#224488" }]);
  assert.deepEqual(named.map((colour) => colour.name), ["Blue", "Blue 2"]);
});

test("regenerated colours keep their group ids", () => {
  const previous = draftFromModel(
    { colours: [{ id: blue.id, name: "Sky", hex: "#a7c7e7" }] },
    { ...emptySeller(), variations: [{ id: blue.id, colour: "Sky", sizes: [{ size: "M", quantity: 2 }] }] },
  );
  const next = draftFromModel({ colours: [{ name: "Sky", hex: "#a7c7e7" }] }, emptySeller());
  const merged = mergeGeneratedDraft(previous, next, "all", []);
  assert.deepEqual(merged.colours.map((colour) => ({ id: colour.id, name: colour.name })), [{ id: blue.id, name: "Sky" }]);
});
