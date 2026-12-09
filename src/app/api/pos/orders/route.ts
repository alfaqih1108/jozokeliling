import { NextResponse } from "next/server";
import QRCode from "qrcode";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { injectQrisAmount } from "@/lib/qris";
import { getOperationalDateWib, getWibDayBounds } from "@/lib/format";
import { generateDokuDynamicQris, isDokuSnapConfigured } from "@/lib/doku-snap";

export const dynamic = "force-dynamic";

export async function GET() {
  const auth = await requirePermission(PERMISSIONS.POS_ACCESS);
  if (auth.error) return auth.error;

  const driverProfile = auth.session.driverProfile;
  if (!driverProfile) {
    return NextResponse.json({ orders: [] });
  }

  const { startUtc: startOfDay, endUtc: endOfDay } = getWibDayBounds();

  const orders = await prisma.order.findMany({
    where: {
      driverProfileId: driverProfile.id,
      createdAt: { gte: startOfDay, lte: endOfDay },
    },
    include: {
      items: true,
      qrisProfile: { select: { label: true, merchantName: true } },
    },
    orderBy: { createdAt: "desc" },
  });

  return NextResponse.json({ orders });
}

export async function POST(request: Request) {
  const auth = await requirePermission(PERMISSIONS.POS_ACCESS);
  if (auth.error) return auth.error;

  const driverProfile = auth.session.driverProfile;
  if (!driverProfile) {
    return NextResponse.json(
      { error: "Akun Anda belum memiliki profil driver. Hubungi HRD." },
      { status: 400 }
    );
  }

  const openShift = await prisma.shift.findFirst({
    where: { driverUserId: auth.session.userId, status: "OPEN" },
  });

  if (!openShift) {
    return NextResponse.json(
      { error: "Silakan Buka Shift terlebih dahulu sebelum membuat pesanan." },
      { status: 400 }
    );
  }

  try {
    const body = await request.json();
    const rawItems: {
      productId: string;
      quantity: number;
      variantKey?: string;
      variantNotes?: string;
    }[] = Array.isArray(body.items) ? body.items : [];
    const paymentMethod = String(body.paymentMethod ?? "QRIS").toUpperCase();
    const cashReceived =
      body.cashReceived !== undefined ? Math.round(Number(body.cashReceived)) : null;
    const orderLat = typeof body.lat === "number" ? body.lat : null;
    const orderLng = typeof body.lng === "number" ? body.lng : null;

    if (rawItems.length === 0) {
      return NextResponse.json(
        { error: "Keranjang pesanan masih kosong." },
        { status: 400 }
      );
    }

    if (!["QRIS", "CASH"].includes(paymentMethod)) {
      return NextResponse.json(
        { error: "Metode pembayaran harus QRIS atau CASH." },
        { status: 400 }
      );
    }

    const productIds = [...new Set(rawItems.map((i) => i.productId))];
    const dbProducts = await prisma.product.findMany({
      where: { id: { in: productIds } },
      select: { id: true, name: true, price: true, totalHpp: true, isAvailable: true },
    });
    const productMap = new Map(dbProducts.map((p) => [p.id, p]));

    let subtotal = 0;
    const stockDeductions: {
      productId: string;
      productName: string;
      variantKey: string;
      qty: number;
    }[] = [];

    const orderItemsData = rawItems.map((item) => {
      const prod = productMap.get(item.productId);
      if (!prod) {
        throw new Error(`PRODUCT_NOT_FOUND:${item.productId}`);
      }
      if (!prod.isAvailable) {
        throw new Error(`PRODUCT_UNAVAILABLE:${prod.name}`);
      }
      const qty = Math.max(1, Math.round(Number(item.quantity)));
      const lineTotal = prod.price * qty;
      const unitHpp = prod.totalHpp ?? 0;
      const lineHpp = unitHpp * qty;
      subtotal += lineTotal;

      const parsedVariantKey =
        item.variantKey?.trim() ||
        item.variantNotes?.split("•")[0]?.trim() ||
        "ALL";

      stockDeductions.push({
        productId: prod.id,
        productName: prod.name,
        variantKey: parsedVariantKey,
        qty,
      });

      return {
        productId: prod.id,
        productNameSnapshot: prod.name,
        variantNotes: item.variantNotes ? String(item.variantNotes).trim() : null,
        quantity: qty,
        unitPrice: prod.price,
        lineTotal,
        unitHppSnapshot: unitHpp,
        lineHppSnapshot: lineHpp,
      };
    });

    const now = new Date();
    const randomSuffix = Math.floor(1000 + Math.random() * 9000);
    const wibCompactDate = getOperationalDateWib(now).slice(2).replace(/-/g, "");
    const orderNumber = `JLG-${wibCompactDate}-${randomSuffix}`;

    const totalAmount = subtotal;
    let dynamicQrisPayload: string | null = null;
    let qrisImageDataUrl: string | null = null;
    let qrisProfileId: string | null = null;
    let qrisProvider: "DOKU_SNAP" | "STATIC_LOCAL" = "STATIC_LOCAL";
    let dokuReferenceNo: string | null = null;
    let dokuPartnerRefNo: string | null = null;
    let dokuExpiresAt: Date | null = null;
    let paymentGatewayRaw: string | null = null;

    if (paymentMethod === "QRIS") {
      const qris = driverProfile.qrisProfile;
      qrisProfileId = qris?.id ?? null;

      if (isDokuSnapConfigured()) {
        const dokuQr = await generateDokuDynamicQris({
          partnerReferenceNo: orderNumber,
          amountIdr: totalAmount,
          terminalId: driverProfile.cart?.cartCode || driverProfile.driverCode,
          validityMinutes: 15,
        });
        qrisProvider = "DOKU_SNAP";
        dynamicQrisPayload = dokuQr.qrContent;
        dokuReferenceNo = dokuQr.referenceNo || null;
        dokuPartnerRefNo = dokuQr.partnerReferenceNo;
        dokuExpiresAt = dokuQr.expiryTime ? new Date(dokuQr.expiryTime) : null;
        paymentGatewayRaw = JSON.stringify(dokuQr.raw);
        qrisImageDataUrl = await QRCode.toDataURL(dynamicQrisPayload, {
          width: 640,
          margin: 1,
          color: { dark: "#000000", light: "#FFFFFF" },
        });
      } else {
        if (!qris || !qris.isActive) {
          return NextResponse.json(
            {
              error:
                "Driver belum memiliki QRIS aktif yang tertaut. Hubungi Finance/Admin untuk pairing 1 Driver = 1 QRIS.",
            },
            { status: 400 }
          );
        }

        if (qris.mode === "EMVCO_PAYLOAD" && qris.qrisStaticPayload) {
          dynamicQrisPayload = injectQrisAmount(qris.qrisStaticPayload, totalAmount);
          qrisImageDataUrl = await QRCode.toDataURL(dynamicQrisPayload, {
            width: 640,
            margin: 1,
            color: { dark: "#000000", light: "#FFFFFF" },
          });
        } else if (qris.qrisImageUrl) {
          qrisImageDataUrl = qris.qrisImageUrl;
        }
      }
    } else if (paymentMethod === "CASH") {
      if (cashReceived === null || cashReceived < totalAmount) {
        return NextResponse.json(
          { error: "Nominal uang tunai kurang dari total tagihan." },
          { status: 400 }
        );
      }
    }

    const isCash = paymentMethod === "CASH";
    const cartId = driverProfile.cart?.id || openShift.cartId;
    const stockDate = getOperationalDateWib();

    const createdOrder = await prisma.$transaction(async (tx) => {
      if (cartId) {
        for (const ded of stockDeductions) {
          let stockRow = await tx.cartDailyStock.findUnique({
            where: {
              stockDate_cartId_productId_variantKey: {
                stockDate,
                cartId,
                productId: ded.productId,
                variantKey: ded.variantKey,
              },
            },
          });

          if (!stockRow && ded.variantKey !== "ALL") {
            stockRow = await tx.cartDailyStock.findUnique({
              where: {
                stockDate_cartId_productId_variantKey: {
                  stockDate,
                  cartId,
                  productId: ded.productId,
                  variantKey: "ALL",
                },
              },
            });
          }

          if (!stockRow || stockRow.remainingQty < ded.qty) {
            const avail = stockRow ? stockRow.remainingQty : 0;
            throw new Error(
              `INSUFFICIENT_STOCK:${ded.productName} (${ded.variantKey}) — sisa stok hanya ${avail}`
            );
          }

          const updatedCount = await tx.cartDailyStock.updateMany({
            where: {
              id: stockRow.id,
              remainingQty: { gte: ded.qty },
            },
            data: {
              remainingQty: { decrement: ded.qty },
            },
          });

          if (updatedCount.count === 0) {
            throw new Error(
              `INSUFFICIENT_STOCK:${ded.productName} (${ded.variantKey})`
            );
          }
        }
      }

      return tx.order.create({
        data: {
          orderNumber,
          shiftId: openShift.id,
          driverProfileId: driverProfile.id,
          qrisProfileId,
          subtotal,
          discount: 0,
          totalAmount,
          paymentMethod,
          paymentStatus: isCash ? "PAID" : "PENDING",
          dynamicQrisPayload,
          qrisProvider,
          dokuReferenceNo,
          dokuPartnerRefNo,
          dokuExpiresAt,
          paymentGatewayRaw,
          cashReceived: isCash ? cashReceived : null,
          cashChange: isCash && cashReceived !== null ? cashReceived - totalAmount : null,
          orderLat,
          orderLng,
          paidAt: isCash ? now : null,
          items: {
            create: orderItemsData,
          },
        },
        include: {
          items: true,
          qrisProfile: true,
        },
      });
    });

    return NextResponse.json(
      {
        order: createdOrder,
        qrisDisplay:
          paymentMethod === "QRIS"
            ? {
                label:
                  driverProfile.qrisProfile?.label ||
                  driverProfile.cart?.cartCode ||
                  "DOKU QRIS",
                merchantName:
                  driverProfile.qrisProfile?.merchantName ||
                  "JOZO Coffee Roaster",
                nmid: driverProfile.qrisProfile?.nmid || null,
                qrDataUrl: qrisImageDataUrl,
                payload: dynamicQrisPayload,
                qrisProvider,
                expiresAt: dokuExpiresAt ? dokuExpiresAt.toISOString() : null,
              }
            : null,
      },
      { status: 201 }
    );
  } catch (err) {
    if (err instanceof Error && err.message.startsWith("PRODUCT_NOT_FOUND:")) {
      return NextResponse.json({ error: "Menu tidak ditemukan." }, { status: 404 });
    }
    if (err instanceof Error && err.message.startsWith("PRODUCT_UNAVAILABLE:")) {
      return NextResponse.json(
        { error: `Menu sedang habis: ${err.message.split(":")[1]}` },
        { status: 400 }
      );
    }
    if (err instanceof Error && err.message.startsWith("INSUFFICIENT_STOCK:")) {
      return NextResponse.json(
        { error: `Stok gerobak tidak mencukupi: ${err.message.slice("INSUFFICIENT_STOCK:".length)}` },
        { status: 400 }
      );
    }
    console.error("Create order error:", err);
    return NextResponse.json(
      { error: "Gagal membuat pesanan." },
      { status: 500 }
    );
  }
}
