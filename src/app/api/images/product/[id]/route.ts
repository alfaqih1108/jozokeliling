import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";

function decodeDataUrl(dataUrl: string): { buffer: Buffer; contentType: string } | null {
  const match = /^data:([^;,]+)(?:;charset=[^;,]+)?(;base64)?,(.*)$/s.exec(dataUrl);
  if (!match) return null;
  const contentType = match[1] || "image/webp";
  const isBase64 = Boolean(match[2]);
  const rawData = match[3] || "";
  const buffer = isBase64
    ? Buffer.from(rawData, "base64")
    : Buffer.from(decodeURIComponent(rawData), "utf-8");
  return { buffer, contentType };
}

export async function GET(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const product = await prisma.product.findUnique({
    where: { id },
    select: { imageUrl: true },
  });

  if (!product || !product.imageUrl) {
    return new NextResponse("Not Found", { status: 404 });
  }

  if (product.imageUrl.startsWith("data:")) {
    const decoded = decodeDataUrl(product.imageUrl);
    if (!decoded) {
      return new NextResponse("Invalid image data", { status: 400 });
    }
    return new NextResponse(new Uint8Array(decoded.buffer), {
      status: 200,
      headers: {
        "Content-Type": decoded.contentType,
        "Cache-Control": "public, max-age=31536000, s-maxage=31536000, immutable",
      },
    });
  }

  return NextResponse.redirect(new URL(product.imageUrl, request.url), 302);
}
