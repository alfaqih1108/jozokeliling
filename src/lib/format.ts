export const WIB_TIMEZONE = "Asia/Jakarta";
const WIB_OFFSET_MS = 7 * 60 * 60 * 1000; // UTC+7 (Indonesia does not observe DST)
const DAY_MS = 24 * 60 * 60 * 1000;

export function formatRupiah(amount: number): string {
  return new Intl.NumberFormat("id-ID", {
    style: "currency",
    currency: "IDR",
    maximumFractionDigits: 0,
  }).format(Math.round(amount));
}

export function formatDateTimeId(value: Date | string | null | undefined): string {
  if (!value) return "-";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIMEZONE,
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatTimeId(value: Date | string | null | undefined): string {
  if (!value) return "-";
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIMEZONE,
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function formatShortDateWib(value: Date | string): string {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Intl.DateTimeFormat("id-ID", {
    timeZone: WIB_TIMEZONE,
    day: "2-digit",
    month: "short",
  }).format(d);
}

export function getOperationalDateWib(date: Date | string = new Date()): string {
  const d = typeof date === "string" ? new Date(date) : date;
  const wib = new Date(d.getTime() + WIB_OFFSET_MS);
  const y = wib.getUTCFullYear();
  const m = String(wib.getUTCMonth() + 1).padStart(2, "0");
  const day = String(wib.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${day}`;
}

/**
 * Returns exact UTC Date boundaries for a WIB calendar date (00:00:00.000+07:00 to 23:59:59.999+07:00).
 */
export function getWibDayBounds(dateInput?: string | Date): {
  dateStr: string;
  startUtc: Date;
  endUtc: Date;
} {
  const isValidDateStr =
    typeof dateInput === "string" && /^\d{4}-\d{2}-\d{2}$/.test(dateInput.trim());
  const dateStr = isValidDateStr
    ? dateInput.trim()
    : getOperationalDateWib(dateInput instanceof Date ? dateInput : new Date());

  const startUtc = new Date(`${dateStr}T00:00:00.000+07:00`);
  const endUtc = new Date(`${dateStr}T23:59:59.999+07:00`);
  return { dateStr, startUtc, endUtc };
}

/**
 * Returns exact UTC start timestamp for N days back from today's 00:00 WIB
 * along with the ordered list of WIB YYYY-MM-DD dates in the window.
 */
export function getWibDateWindow(days: number, now = new Date()): {
  startUtc: Date;
  endUtc: Date;
  todayStartUtc: Date;
  dateKeys: string[];
} {
  const safeDays = Math.max(1, Math.round(days));
  const { startUtc: todayStartUtc, endUtc } = getWibDayBounds(now);
  const startUtc = new Date(todayStartUtc.getTime() - (safeDays - 1) * DAY_MS);

  const dateKeys: string[] = [];
  for (let i = 0; i < safeDays; i++) {
    const dayInstant = new Date(startUtc.getTime() + i * DAY_MS + 12 * 60 * 60 * 1000);
    dateKeys.push(getOperationalDateWib(dayInstant));
  }

  return { startUtc, endUtc, todayStartUtc, dateKeys };
}

/**
 * Deterministic hour (0-23) in Asia/Jakarta (WIB, UTC+7), independent of server OS timezone.
 */
export function getWibHour(value: Date | string): number {
  const d = typeof value === "string" ? new Date(value) : value;
  return new Date(d.getTime() + WIB_OFFSET_MS).getUTCHours();
}

export function parseVariants(variantsJson: string | null | undefined): {
  temps: string[];
  sugars: string[];
} {
  if (!variantsJson) {
    return { temps: ["Ice", "Hot"], sugars: ["Normal", "Less Sugar"] };
  }
  try {
    const parsed = JSON.parse(variantsJson);
    return {
      temps: Array.isArray(parsed.temps) ? parsed.temps.map(String) : [],
      sugars: Array.isArray(parsed.sugars) ? parsed.sugars.map(String) : [],
    };
  } catch {
    return { temps: ["Ice", "Hot"], sugars: ["Normal", "Less Sugar"] };
  }
}
