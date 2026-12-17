import { normalizeHex } from "@/lib/ai-studio/generation";

export type ColourGroupRef = { id: string; name: string; hex?: string; sort?: number };
export type GroupImageRef = { id: string; colourName: string; isBaseline?: boolean; sort?: number };
export type GroupVariationRef = { id?: string; colour: string; sizes?: { size: string; quantity: number | null }[] };

export type PhotoLimits = { maxColours: number; maxPhotosPerColour: number; maxPhotosPerProduct: number };

export type PhotoStepIssue = { field: "photos" | "primary" | "colours" | "assignment"; message: string };

const PLACEHOLDER = "default";

export function isHumanColourName(name: string, id?: string) {
  const trimmed = name.trim();
  if (!trimmed || trimmed.toLowerCase() === PLACEHOLDER) return false;
  if (id && trimmed === id) return false;
  return true;
}

export function storedColourKey(colour: { id: string; name: string }) {
  return isHumanColourName(colour.name, colour.id) ? colour.name : colour.id;
}

export function merchantGroups<T extends ColourGroupRef>(colours: T[]) {
  return colours.filter((colour) => colour.name.trim().toLowerCase() !== PLACEHOLDER);
}

export function imagesForGroup<T extends GroupImageRef>(images: T[], colour: ColourGroupRef) {
  return images
    .filter((image) => image.colourName === colour.id || (isHumanColourName(colour.name, colour.id) && image.colourName.toLowerCase() === colour.name.toLowerCase()))
    .sort((a, b) => (a.sort ?? 0) - (b.sort ?? 0) || a.id.localeCompare(b.id));
}

export function imageColourId(image: { colourName: string }, colours: ColourGroupRef[]) {
  const name = image.colourName.trim();
  return merchantGroups(colours).find((colour) =>
    name === colour.id || (isHumanColourName(colour.name, colour.id) && name.toLowerCase() === colour.name.trim().toLowerCase()),
  )?.id ?? "";
}

export function representativeImage<T extends GroupImageRef>(images: T[], colour: ColourGroupRef) {
  return imagesForGroup(images, colour)[0] ?? null;
}

export function generationGroups(colours: ColourGroupRef[], images: GroupImageRef[], variations: GroupVariationRef[]) {
  return merchantGroups(colours).map((group) => {
    const variation = variations.find((entry) => entry.id === group.id);
    const typed = variation?.colour.trim() ?? "";
    const name = typed && typed !== group.id ? typed : "";
    return { id: group.id, name, imageIds: imagesForGroup(images, group).map((image) => image.id) };
  });
}

export function mergeGroupSections<T extends GroupVariationRef>(colours: ColourGroupRef[], variations: T[], emptySizes: T["sizes"]): T[] {
  const groups = merchantGroups(colours);
  if (groups.length === 0) return variations;
  const sections = groups.map((group) => {
    const found = variations.find((entry) => entry.id === group.id);
    const typed = found?.colour.trim() && found.colour.trim() !== group.id ? found.colour : "";
    const colour = typed || (isHumanColourName(group.name, group.id) ? group.name : "");
    return { ...(found ?? ({} as T)), id: group.id, colour, sizes: found?.sizes?.length ? found.sizes : emptySizes } as T;
  });
  const extras = variations.filter((entry) => !entry.id || !groups.some((group) => group.id === entry.id));
  return [...sections, ...extras.filter((entry) => !entry.id)];
}

export function photoStepIssue(input: { images: GroupImageRef[]; colours: ColourGroupRef[]; colourLabel?: string }): PhotoStepIssue | null {
  const label = input.colourLabel ?? "Colour";
  if (input.images.length === 0) return { field: "photos", message: "Add a photograph for this product." };
  const primary = input.images.filter((image) => image.isBaseline).length;
  if (primary !== 1) return { field: "primary", message: "Choose one primary photograph." };
  const groups = merchantGroups(input.colours);
  if (groups.length === 0) return { field: "colours", message: `Choose ${label} 1 and assign a photograph to it.` };
  for (const [index, group] of groups.entries()) {
    if (imagesForGroup(input.images, group).length === 0) return { field: "colours", message: `Assign a photograph to ${label} ${index + 1}.` };
  }
  const unassigned = input.images.filter((image) => !imageColourId(image, input.colours)).length;
  if (unassigned > 0) return { field: "assignment", message: unassigned === 1 ? "Assign the remaining photograph to a colour." : "Assign every photograph to a colour." };
  return null;
}

export function resolveCommerceColours(
  variations: GroupVariationRef[],
  modelColours: { id?: string; name: string; hex: string }[],
) {
  const grouped = variations.filter((section) => section.id);
  if (grouped.length === 0) return [];
  const modelHasIds = modelColours.some((colour) => colour.id);
  const used = new Set<string>();
  const resolved: { id?: string; name: string; hex: string }[] = [];
  const claim = (raw: string) => {
    let name = raw;
    let suffix = 2;
    while (used.has(name.toLowerCase())) {
      name = `${raw} ${suffix}`;
      suffix += 1;
    }
    used.add(name.toLowerCase());
    return name;
  };
  grouped.forEach((section, index) => {
    const byId = section.id ? modelColours.find((colour) => colour.id === section.id) : undefined;
    const byOrder = !modelHasIds && modelColours.length === grouped.length ? modelColours[index] : undefined;
    const byName = section.colour.trim()
      ? modelColours.find((colour) => colour.name.trim().toLowerCase() === section.colour.trim().toLowerCase())
      : undefined;
    const match = byId ?? byOrder ?? byName;
    const raw = section.colour.trim() || match?.name.trim() || "";
    if (!raw || raw === section.id) return;
    resolved.push({ id: section.id, name: claim(raw), hex: normalizeHex(match?.hex ?? "") ?? "#111111" });
  });
  for (const section of variations) {
    if (section.id || !section.colour.trim()) continue;
    if (resolved.some((colour) => colour.name.toLowerCase() === section.colour.trim().toLowerCase())) continue;
    const match = modelColours.find((colour) => colour.name.trim().toLowerCase() === section.colour.trim().toLowerCase());
    resolved.push({ name: claim(section.colour.trim()), hex: normalizeHex(match?.hex ?? "") ?? "#111111" });
  }
  return resolved;
}
