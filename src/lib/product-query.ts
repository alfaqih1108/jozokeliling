import { prisma } from "./prisma";

export interface LeanProductRow {
  id: string;
  name: string;
  category: string;
  description: string | null;
  price: number;
  imageUrl: string;
  variantsJson: string;
  isAvailable: boolean;
  sortOrder: number;
}

/**
 * Queries products WITHOUT transferring Base64 image blobs over Supabase Database Egress.
 * Any `data:` URI is projected inside Postgres directly into a versioned CDN-cacheable URL.
 */
export async function listProductsLean(): Promise<LeanProductRow[]> {
  return prisma.$queryRaw<LeanProductRow[]>`
    SELECT
      "id",
      "name",
      "category",
      "description",
      "price",
      CASE
        WHEN "imageUrl" LIKE 'data:%'
          THEN '/api/images/product/' || "id" || '?v=' || FLOOR(EXTRACT(EPOCH FROM "updatedAt") * 1000)::bigint::text
        ELSE "imageUrl"
      END AS "imageUrl",
      "variantsJson",
      "isAvailable",
      "sortOrder"
    FROM "Product"
    WHERE "isArchived" = false
    ORDER BY "sortOrder" ASC, "name" ASC
  `;
}

export function toPublicProductImageUrl(
  id: string,
  imageUrl: string,
  updatedAt: Date
): string {
  if (imageUrl.startsWith("data:")) {
    return `/api/images/product/${id}?v=${updatedAt.getTime()}`;
  }
  return imageUrl;
}
