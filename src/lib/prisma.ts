import { PrismaClient } from "@prisma/client";

function resolveDatabaseUrl(): string | undefined {
  const raw = process.env.DATABASE_URL;
  if (!raw) return undefined;
  // Ensure pgbouncer=true when using Supabase Transaction Pooler (port 6543)
  if (raw.includes(":6543/") && !raw.includes("pgbouncer=true")) {
    const separator = raw.includes("?") ? "&" : "?";
    return `${raw}${separator}pgbouncer=true`;
  }
  return raw;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const resolvedUrl = resolveDatabaseUrl();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(resolvedUrl ? { datasources: { db: { url: resolvedUrl } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
