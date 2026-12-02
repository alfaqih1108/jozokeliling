import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const auth = await requirePermission([
    PERMISSIONS.TRACKING_VIEW,
    PERMISSIONS.DASHBOARD_VIEW,
    PERMISSIONS.HRD_MANAGE,
  ]);
  if (auth.error) return auth.error;

  const { searchParams } = new URL(request.url);
  const selectedCartId = searchParams.get("cartId") || "";
  const dateParam = searchParams.get("date");

  const startOfDay = dateParam ? new Date(dateParam) : new Date();
  startOfDay.setHours(0, 0, 0, 0);
  const endOfDay = new Date(startOfDay);
  endOfDay.setHours(23, 59, 59, 999);

  const [carts, openShifts, todaysPaidOrders] = await Promise.all([
    prisma.cart.findMany({
      orderBy: { cartCode: "asc" },
      include: {
        driverProfile: {
          include: {
            user: { select: { id: true, username: true, fullName: true, phone: true } },
            qrisProfile: { select: { label: true, merchantName: true } },
          },
        },
        locationLogs: {
          orderBy: { recordedAt: "desc" },
          take: 1,
        },
      },
    }),
    prisma.shift.findMany({
      where: { status: "OPEN" },
      select: { driverUserId: true, cartId: true, startedAt: true },
    }),
    prisma.order.findMany({
      where: {
        paymentStatus: "PAID",
        createdAt: { gte: startOfDay, lte: endOfDay },
      },
      include: {
        driverProfile: {
          include: {
            user: { select: { fullName: true } },
            cart: { select: { id: true, cartCode: true } },
          },
        },
      },
    }),
  ]);

  const activeUserIds = new Set(openShifts.map((s) => s.driverUserId));

  const cartMarkers = carts.map((cart) => {
    const latest = cart.locationLogs[0] ?? null;
    const driver = cart.driverProfile;
    const isShiftOpen = driver ? activeUserIds.has(driver.userId) : false;

    const cartRevenueToday = todaysPaidOrders
      .filter((o) => o.driverProfileId === driver?.id)
      .reduce((s, o) => s + o.totalAmount, 0);

    let trackingStatus: "MOVING" | "IDLE" | "OFFLINE" = "OFFLINE";
    if (latest) {
      const ageMinutes = (Date.now() - latest.recordedAt.getTime()) / 60000;
      if (isShiftOpen || ageMinutes <= 30) {
        trackingStatus =
          latest.speedMps !== null && latest.speedMps > 0.6 ? "MOVING" : "IDLE";
      }
    }

    return {
      cartId: cart.id,
      cartCode: cart.cartCode,
      cartName: cart.cartName,
      gpsDeviceId: cart.gpsDeviceId,
      condition: cart.condition,
      driver: driver
        ? {
            userId: driver.userId,
            username: driver.user.username,
            fullName: driver.user.fullName,
            phone: driver.user.phone,
            driverCode: driver.driverCode,
            assignedArea: driver.assignedArea,
            qrisLabel: driver.qrisProfile?.label ?? "-",
            isShiftOpen,
          }
        : null,
      trackingStatus,
      cartRevenueToday,
      latestLocation: latest
        ? {
            latitude: latest.latitude,
            longitude: latest.longitude,
            speedMps: latest.speedMps,
            accuracyMeters: latest.accuracyMeters,
            source: latest.source,
            recordedAt: latest.recordedAt,
          }
        : null,
    };
  });

  // Route polyline for selected cart (or first cart with logs)
  const routeCartId =
    selectedCartId ||
    cartMarkers.find((m) => m.latestLocation !== null)?.cartId ||
    "";

  const routeLogs = routeCartId
    ? await prisma.locationLog.findMany({
        where: {
          cartId: routeCartId,
          recordedAt: { gte: startOfDay, lte: endOfDay },
        },
        orderBy: { recordedAt: "asc" },
        take: 300,
      })
    : [];

  const salesPins = todaysPaidOrders
    .filter((o) => o.orderLat !== null && o.orderLng !== null)
    .map((o) => ({
      id: o.id,
      orderNumber: o.orderNumber,
      totalAmount: o.totalAmount,
      paymentMethod: o.paymentMethod,
      driverName: o.driverProfile.user.fullName,
      cartCode: o.driverProfile.cart?.cartCode ?? "-",
      cartId: o.driverProfile.cart?.id ?? null,
      lat: o.orderLat as number,
      lng: o.orderLng as number,
      createdAt: o.createdAt,
    }));

  return NextResponse.json({
    carts: cartMarkers,
    selectedCartId: routeCartId,
    routePoints: routeLogs.map((l) => ({
      lat: l.latitude,
      lng: l.longitude,
      source: l.source,
      speedMps: l.speedMps,
      recordedAt: l.recordedAt,
    })),
    salesPins,
  });
}
