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
  const qris = await prisma.qrisProfile.findUnique({
    where: { id },
    select: { qrisImageUrl: true },
  });

  if (!qris || !qris.qrisImageUrl) {
    return new NextResponse("Not Found", { status: 404 });
  }

  if (qris.qrisImageUrl.startsWith("data:")) {
    const decoded = decodeDataUrl(qris.qrisImageUrl);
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

  return NextResponse.redirect(new URL(qris.qrisImageUrl, request.url), 302);
}
