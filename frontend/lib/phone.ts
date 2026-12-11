export function normalizeKePhone(input: string) {
  const digits = input.replace(/\D/g, "");
  let normalized = digits;
  if (normalized.startsWith("0")) normalized = `254${normalized.slice(1)}`;
  else if ((normalized.startsWith("7") || normalized.startsWith("1")) && normalized.length === 9) {
    normalized = `254${normalized}`;
  }
  if (!/^254(?:7\d{8}|1\d{8})$/.test(normalized)) return null;
  return normalized;
}

export function normalizeGbPhone(input: string) {
  const digits = input.replace(/\D/g, "");
  let normalized = digits;
  if (normalized.startsWith("00")) normalized = normalized.slice(2);
  if (normalized.startsWith("0")) normalized = `44${normalized.slice(1)}`;
  if (!/^44(?:7\d{9}|[12]\d{9,10})$/.test(normalized)) return null;
  return normalized;
}

export function normalizeShopPhone(input: string, country: string) {
  return country === "GB" ? normalizeGbPhone(input) : normalizeKePhone(input);
}
