import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getOperationalDateWib } from "@/lib/format";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission(PERMISSIONS.POS_ACCESS);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const order = await prisma.order.findUnique({
    where: { id },
    include: { driverProfile: true, items: true },
  });

  if (!order) {
    return NextResponse.json({ error: "Pesanan tidak ditemukan." }, { status: 404 });
  }

  // Driver can only update their own orders
  if (
    auth.session.role.code !== "SUPER_ADMIN" &&
    order.driverProfile.userId !== auth.session.userId
  ) {
    return NextResponse.json(
      { error: "Anda tidak berhak mengubah pesanan driver lain." },
      { status: 403 }
    );
  }

  try {
    const body = await request.json();
    const action = String(body.action ?? "");

    if (action === "CONFIRM_PAID") {
      const updated = await prisma.order.update({
        where: { id },
        data: {
          paymentStatus: "PAID",
          paidAt: new Date(),
        },
        include: { items: true, qrisProfile: true },
      });
      return NextResponse.json({ order: updated });
    }

    if (action === "SWITCH_TO_CASH") {
      const cashReceived = Math.round(Number(body.cashReceived ?? 0));
      if (cashReceived < order.totalAmount) {
        return NextResponse.json(
          { error: "Uang tunai kurang dari total tagihan." },
          { status: 400 }
        );
      }
      const updated = await prisma.order.update({
        where: { id },
        data: {
          paymentMethod: "CASH",
          qrisProfileId: null,
          dynamicQrisPayload: null,
          paymentStatus: "PAID",
          cashReceived,
          cashChange: cashReceived - order.totalAmount,
          paidAt: new Date(),
        },
        include: { items: true },
      });
      return NextResponse.json({ order: updated });
    }

    if (action === "CANCEL") {
      if (order.paymentStatus === "PAID") {
        return NextResponse.json(
          { error: "Pesanan yang sudah lunas tidak dapat dibatalkan oleh driver." },
          { status: 400 }
        );
      }
      if (order.paymentStatus === "CANCELLED") {
        return NextResponse.json({ order });
      }

      const cartId = order.driverProfile.cartId;
      const stockDate = getOperationalDateWib(order.createdAt);

      const updated = await prisma.$transaction(async (tx) => {
        if (cartId) {
          for (const item of order.items) {
            const vk = item.variantNotes?.split("•")[0]?.trim() || "ALL";
            let stockRow = await tx.cartDailyStock.findUnique({
              where: {
                stockDate_cartId_productId_variantKey: {
                  stockDate,
                  cartId,
                  productId: item.productId,
                  variantKey: vk,
                },
              },
            });
            if (!stockRow && vk !== "ALL") {
              stockRow = await tx.cartDailyStock.findUnique({
                where: {
                  stockDate_cartId_productId_variantKey: {
                    stockDate,
                    cartId,
                    productId: item.productId,
                    variantKey: "ALL",
                  },
                },
              });
            }
            if (stockRow) {
              await tx.cartDailyStock.update({
                where: { id: stockRow.id },
                data: {
                  remainingQty: Math.min(
                    stockRow.initialQty,
                    stockRow.remainingQty + item.quantity
                  ),
                },
              });
            }
          }
        }

        return tx.order.update({
          where: { id },
          data: { paymentStatus: "CANCELLED" },
        });
      });

      return NextResponse.json({ order: updated });
    }

    return NextResponse.json({ error: "Aksi pesanan tidak dikenal." }, { status: 400 });
  } catch (err) {
    console.error("Update order error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui status pesanan." },
      { status: 500 }
    );
  }
}
