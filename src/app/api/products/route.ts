import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { listProductsLean, toPublicProductImageUrl } from "@/lib/product-query";
import { requireAuth, requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requireAuth();
  if (auth.error) return auth.error;

  const products = await listProductsLean();

  return NextResponse.json({ products });
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.PRODUCTS_MANAGE);
  if (auth.error) return auth.error;

  try {
    const body = await request.json();
    const name = String(body.name ?? "").trim();
    const category = String(body.category ?? "Kopi Susu").trim();
    const description = body.description ? String(body.description).trim() : null;
    const price = Number(body.price);
    const imageUrl = String(body.imageUrl ?? "/menu/kopi-susu-gula-aren.svg").trim();
    const variantsJson = body.variantsJson
      ? String(body.variantsJson)
      : JSON.stringify({ temps: ["Ice", "Hot"], sugars: ["Normal", "Less Sugar"] });
    const isAvailable = body.isAvailable !== undefined ? Boolean(body.isAvailable) : true;

    if (!name || Number.isNaN(price) || price <= 0) {
      return NextResponse.json(
        { error: "Nama produk dan harga jual yang valid wajib diisi." },
        { status: 400 }
      );
    }

    const maxOrder = await prisma.product.aggregate({
      _max: { sortOrder: true },
    });

    const created = await prisma.product.create({
      data: {
        name,
        category,
        description,
        price: Math.round(price),
        imageUrl,
        variantsJson,
        isAvailable,
        sortOrder: (maxOrder._max.sortOrder ?? 0) + 1,
      },
    });

    return NextResponse.json(
      {
        product: {
          ...created,
          imageUrl: toPublicProductImageUrl(
            created.id,
            created.imageUrl,
            created.updatedAt
          ),
        },
      },
      { status: 201 }
    );
  } catch (err) {
    console.error("Create product error:", err);
    return NextResponse.json(
      { error: "Gagal menambahkan menu." },
      { status: 500 }
    );
  }
}
