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
    hour: "2-digit",
    minute: "2-digit",
  }).format(d);
}

export function getOperationalDateWib(date = new Date()): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone: "Asia/Jakarta",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(date);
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
