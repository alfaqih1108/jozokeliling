import fs from "node:fs";
import path from "node:path";
import { PrismaClient } from "@prisma/client";

function ensureServerlessSqliteReady(): string | undefined {
  const envUrl = process.env.DATABASE_URL;
  if (process.env.VERCEL === "1" && (!envUrl || envUrl.startsWith("file:/tmp/"))) {
    const targetPath = "/tmp/jozo-keliling.db";
    if (!fs.existsSync(targetPath)) {
      const candidates = [
        path.join(process.cwd(), "prisma", "seed-template.db"),
        path.join(process.cwd(), "seed-template.db"),
      ];
      for (const src of candidates) {
        if (fs.existsSync(src)) {
          fs.copyFileSync(src, targetPath);
          break;
        }
      }
    }
    return `file:${targetPath}`;
  }
  return envUrl;
}

const globalForPrisma = globalThis as unknown as {
  prisma: PrismaClient | undefined;
};

const resolvedUrl = ensureServerlessSqliteReady();

export const prisma =
  globalForPrisma.prisma ??
  new PrismaClient({
    ...(resolvedUrl ? { datasources: { db: { url: resolvedUrl } } } : {}),
    log: process.env.NODE_ENV === "development" ? ["error", "warn"] : ["error"],
  });

if (process.env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
}
