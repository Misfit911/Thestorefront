export type DeliveryProvider = { id: string; name: string; instructions: string };
export type PickupLocation = { id: string; name: string; address: string; instructions: string; isDefault?: boolean };

function text(value: unknown, max: number) {
  return typeof value === "string" ? value.trim().slice(0, max) : "";
}

export function readProviders(value: unknown): DeliveryProvider[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const record = entry as Record<string, unknown>;
    const name = text(record.name, 80);
    if (!name) return [];
    return [{ id: text(record.id, 80) || crypto.randomUUID(), name, instructions: text(record.instructions, 300) }];
  });
}

export function readLocations(value: unknown): PickupLocation[] {
  if (!Array.isArray(value)) return [];
  return value.slice(0, 20).flatMap((entry) => {
    if (!entry || typeof entry !== "object") return [];
    const record = entry as Record<string, unknown>;
    if (record.id === "store-default" || record.isDefault === true) return [];
    const name = text(record.name, 80);
    const address = text(record.address, 200);
    if (!name || !address) return [];
    return [{ id: text(record.id, 80) || crypto.randomUUID(), name, address, instructions: text(record.instructions, 300) }];
  });
}

export function storePickup(input: { location: string; pickupAddress: string }): PickupLocation | null {
  const address = input.pickupAddress.trim() || input.location.trim();
  if (!address) return null;
  return { id: "store-default", name: "Store location", address, instructions: "", isDefault: true };
}

export function pickupChoices(input: { location: string; pickupAddress: string; pickupLocations: unknown }): PickupLocation[] {
  const fallback = storePickup(input);
  const extra = readLocations(input.pickupLocations);
  return fallback ? [fallback, ...extra] : extra;
}
