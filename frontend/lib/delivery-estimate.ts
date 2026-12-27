import { kenyaPlaceAliases } from "./delivery-geography";

export const WEEKDAY_KEYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type WeekdayKey = (typeof WEEKDAY_KEYS)[number];

export type DeliveryZone = "local" | "major" | "remote";

export type DeliveryDayRange = {
  min: number;
  max: number;
};

export type DeliveryEstimateConfig = {
  dispatchTown: string;
  dispatchCounty: string;
  timezone: string;
  localDays: DeliveryDayRange;
  majorDays: DeliveryDayRange;
  remoteDays: DeliveryDayRange;
  cutoffTime: string;
  dispatchDays: WeekdayKey[];
  holidays: string[];
  majorTowns: string[];
};

export type DeliveryEstimateResult = {
  configured: true;
  zone: DeliveryZone | null;
  destination: string | null;
  dispatchDate: string;
  minDate: string;
  maxDate: string;
  minDays: number;
  maxDays: number;
};

export type UnconfiguredDeliveryEstimate = {
  configured: false;
  zone: null;
  destination: null;
};

export type DeliveryEstimate = DeliveryEstimateResult | UnconfiguredDeliveryEstimate;

const TIME_PATTERN = /^([01]\d|2[0-3]):([0-5]\d)$/;
const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;
const WEEKDAY_SET = new Set<string>(WEEKDAY_KEYS);
const UNCONFIGURED: UnconfiguredDeliveryEstimate = { configured: false, zone: null, destination: null };

export function isValidTimeZone(timeZone: string): boolean {
  const value = timeZone.trim();
  if (!value) return false;
  try {
    new Intl.DateTimeFormat("en-GB", { timeZone: value }).format(new Date(0));
    return true;
  } catch {
    return false;
  }
}

export function isValidDateYmd(value: string): boolean {
  const match = DATE_PATTERN.exec(value.trim());
  if (!match) return false;
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  if (month < 1 || month > 12 || day < 1 || day > 31) return false;
  const date = new Date(Date.UTC(year, month - 1, day));
  return date.getUTCFullYear() === year && date.getUTCMonth() === month - 1 && date.getUTCDate() === day;
}

export function normalizePlace(value: string): string {
  return value.trim().toLowerCase().replace(/\s+/g, " ");
}

function parseList(raw: unknown): string[] {
  if (Array.isArray(raw)) {
    return raw.map((item) => (typeof item === "string" ? item.trim() : "")).filter(Boolean);
  }
  if (typeof raw === "string") {
    return raw
      .split(/[\n,]+/)
      .map((item) => item.trim())
      .filter(Boolean);
  }
  return [];
}

function parseDayRange(raw: unknown): DeliveryDayRange | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as { min?: unknown; max?: unknown };
  const min = Number(record.min);
  const max = Number(record.max);
  if (!Number.isInteger(min) || !Number.isInteger(max)) return null;
  if (min < 0 || max < min || max > 365) return null;
  return { min, max };
}

function parseDispatchDays(raw: unknown): WeekdayKey[] {
  const entries = parseList(raw).map((entry) => entry.toLowerCase());
  const selected = new Set<WeekdayKey>();
  for (const entry of entries) {
    if (WEEKDAY_SET.has(entry)) selected.add(entry as WeekdayKey);
  }
  return WEEKDAY_KEYS.filter((day) => selected.has(day));
}

function uniqueStrings(values: string[], normalize: (value: string) => string = (value) => value.toLowerCase()): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const raw of values) {
    const trimmed = raw.trim();
    if (!trimmed) continue;
    const key = normalize(trimmed);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push(trimmed);
  }
  return out;
}

export function readDeliveryEstimateConfig(raw: unknown, fallbackTimezone?: string): DeliveryEstimateConfig | null {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;
  const dispatchTown = typeof record.dispatchTown === "string" ? record.dispatchTown.trim() : "";
  if (!dispatchTown) return null;
  const dispatchCounty = typeof record.dispatchCounty === "string" ? record.dispatchCounty.trim() : "";
  const rawTimezone = typeof record.timezone === "string" ? record.timezone.trim() : "";
  const timezone = rawTimezone || (fallbackTimezone?.trim() ?? "");
  if (!isValidTimeZone(timezone)) return null;
  const localDays = parseDayRange(record.localDays);
  const majorDays = parseDayRange(record.majorDays);
  const remoteDays = parseDayRange(record.remoteDays);
  if (!localDays || !majorDays || !remoteDays) return null;
  const cutoffTime = typeof record.cutoffTime === "string" ? record.cutoffTime.trim() : "";
  if (!TIME_PATTERN.test(cutoffTime)) return null;
  const dispatchDays = parseDispatchDays(record.dispatchDays);
  if (dispatchDays.length === 0) return null;
  const holidays = uniqueStrings(parseList(record.holidays).filter(isValidDateYmd), (value) => value);
  const majorTowns = uniqueStrings(parseList(record.majorTowns), normalizePlace);
  return {
    dispatchTown,
    dispatchCounty,
    timezone,
    localDays,
    majorDays,
    remoteDays,
    cutoffTime,
    dispatchDays,
    holidays,
    majorTowns,
  };
}

function zonedParts(date: Date, timeZone: string): { year: number; month: number; day: number; weekday: WeekdayKey; ymd: string; minutes: number } {
  const parts = new Intl.DateTimeFormat("en-GB", {
    timeZone,
    weekday: "short",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hourCycle: "h23",
  }).formatToParts(date);
  const read = (type: string) => parts.find((part) => part.type === type)?.value ?? "";
  const year = Number(read("year"));
  const month = Number(read("month"));
  const day = Number(read("day"));
  const weekdayToken = read("weekday").slice(0, 3).toLowerCase();
  const weekday = WEEKDAY_KEYS.find((key) => weekdayToken.startsWith(key)) ?? "mon";
  const hour = read("hour") === "24" ? 0 : Number(read("hour"));
  const minute = Number(read("minute") || "0");
  const ymd = `${String(year).padStart(4, "0")}-${String(month).padStart(2, "0")}-${String(day).padStart(2, "0")}`;
  return { year, month, day, weekday, ymd, minutes: hour * 60 + minute };
}

function toYmd(date: Date): string {
  return `${String(date.getUTCFullYear()).padStart(4, "0")}-${String(date.getUTCMonth() + 1).padStart(2, "0")}-${String(date.getUTCDate()).padStart(2, "0")}`;
}

function fromYmd(ymd: string): Date {
  const [year, month, day] = ymd.split("-").map(Number);
  return new Date(Date.UTC(year, month - 1, day));
}

function minutesOf(time: string): number {
  const match = TIME_PATTERN.exec(time);
  if (!match) return 0;
  return Number(match[1]) * 60 + Number(match[2]);
}

function nextDispatchDate(config: DeliveryEstimateConfig, now: Date, holidays: Set<string>): string {
  const local = zonedParts(now, config.timezone);
  const dispatchSet = new Set<WeekdayKey>(config.dispatchDays);
  const cutoffMinutes = minutesOf(config.cutoffTime);

  const cursor = new Date(Date.UTC(local.year, local.month - 1, local.day));
  const canDispatchToday = dispatchSet.has(local.weekday) && !holidays.has(local.ymd) && local.minutes < cutoffMinutes;
  if (canDispatchToday) return local.ymd;

  for (let i = 0; i < 366; i += 1) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const weekday = WEEKDAY_KEYS[cursor.getUTCDay()];
    const ymd = toYmd(cursor);
    if (dispatchSet.has(weekday) && !holidays.has(ymd)) {
      return ymd;
    }
  }
  return local.ymd;
}

/** Counts delivery days forward from startYmd, skipping Sundays and configured holidays. */
export function addDeliveryBusinessDays(startYmd: string, businessDays: number, holidays: Set<string>): string {
  if (businessDays <= 0) return startYmd;
  const cursor = fromYmd(startYmd);
  let remaining = businessDays;
  for (let i = 0; i < 1095 && remaining > 0; i += 1) {
    cursor.setUTCDate(cursor.getUTCDate() + 1);
    const isSunday = cursor.getUTCDay() === 0;
    const ymd = toYmd(cursor);
    if (isSunday || holidays.has(ymd)) continue;
    remaining -= 1;
  }
  return toYmd(cursor);
}

function placeCandidates(destination: string): string[] {
  const full = normalizePlace(destination);
  if (!full) return [];
  const parts = destination
    .split(",")
    .flatMap((part) => [normalizePlace(part), ...kenyaPlaceAliases(part)])
    .filter(Boolean);
  return [...new Set([full, ...parts])];
}

export function resolveDeliveryZone(destination: string, config: DeliveryEstimateConfig): DeliveryZone | null {
  const candidates = placeCandidates(destination);
  if (candidates.length === 0) return null;
  const shopTown = normalizePlace(config.dispatchTown);
  if (shopTown && candidates.includes(shopTown)) return "local";
  const majorSet = new Set(config.majorTowns.map(normalizePlace).filter(Boolean));
  if (candidates.some((part) => majorSet.has(part))) return "major";
  return "remote";
}

export function estimateDelivery(
  rawConfig: DeliveryEstimateConfig | null | undefined,
  destination?: string | null,
  now: Date = new Date(),
  fallbackTimezone?: string,
): DeliveryEstimate {
  const config = readDeliveryEstimateConfig(rawConfig, fallbackTimezone);
  if (!config) return UNCONFIGURED;
  const trimmedDestination = (destination ?? "").trim();
  const zone = trimmedDestination ? resolveDeliveryZone(trimmedDestination, config) : null;
  const range: DeliveryDayRange =
    zone === "local"
      ? config.localDays
      : zone === "major"
        ? config.majorDays
        : zone === "remote"
          ? config.remoteDays
          : {
              min: Math.min(config.localDays.min, config.majorDays.min, config.remoteDays.min),
              max: Math.max(config.localDays.max, config.majorDays.max, config.remoteDays.max),
            };
  const holidays = new Set(config.holidays);
  const dispatchDate = nextDispatchDate(config, now, holidays);
  const minDate = addDeliveryBusinessDays(dispatchDate, range.min, holidays);
  const maxDate = addDeliveryBusinessDays(dispatchDate, range.max, holidays);
  return {
    configured: true,
    zone,
    destination: trimmedDestination || null,
    dispatchDate,
    minDate,
    maxDate,
    minDays: range.min,
    maxDays: range.max,
  };
}

export function combineDeliveryEstimates(estimates: DeliveryEstimate[]): DeliveryEstimate {
  const configured = estimates.filter((item): item is DeliveryEstimateResult => item.configured);
  if (configured.length === 0) return UNCONFIGURED;
  let dispatchDate = configured[0].dispatchDate;
  let minDate = configured[0].minDate;
  let maxDate = configured[0].maxDate;
  let minDays = configured[0].minDays;
  let maxDays = configured[0].maxDays;
  let zone: DeliveryZone | null = configured[0].zone;
  const rank: Record<DeliveryZone, number> = { local: 0, major: 1, remote: 2 };
  for (const item of configured.slice(1)) {
    if (item.dispatchDate < dispatchDate) dispatchDate = item.dispatchDate;
    if (item.minDate < minDate) minDate = item.minDate;
    if (item.maxDate > maxDate) maxDate = item.maxDate;
    if (item.minDays < minDays) minDays = item.minDays;
    if (item.maxDays > maxDays) maxDays = item.maxDays;
    if (zone == null || item.zone == null) zone = null;
    else if (rank[item.zone] > rank[zone]) zone = item.zone;
  }
  return {
    configured: true,
    zone,
    destination: configured[0].destination,
    dispatchDate,
    minDate,
    maxDate,
    minDays,
    maxDays,
  };
}

export function formatEstimateDays(minDays: number, maxDays: number): string {
  if (minDays === maxDays) {
    return `${minDays} ${minDays === 1 ? "day" : "days"}`;
  }
  return `${minDays}\u2013${maxDays} days`;
}

export function formatEstimateDate(ymd: string): string {
  if (!isValidDateYmd(ymd)) return ymd;
  const date = fromYmd(ymd);
  return new Intl.DateTimeFormat("en-GB", {
    timeZone: "UTC",
    weekday: "short",
    day: "numeric",
    month: "short",
  }).format(date);
}

export function formatEstimateDateRange(minDate: string, maxDate: string): string {
  if (!minDate && !maxDate) return "";
  if (!maxDate || minDate === maxDate) return formatEstimateDate(minDate || maxDate);
  return `${formatEstimateDate(minDate)} \u2013 ${formatEstimateDate(maxDate)}`;
}
