import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { getWibDateWindow, getWibDayBounds } from "@/lib/format";

export const dynamic = "force-dynamic";

interface RawHotspotRow {
  spotKey: string;
  centerLat: number;
  centerLng: number;
  totalRevenue: number;
  orderCount: number;
  topDriverProfileId: string;
  topDriverRevenue: number;
  topDriverOrders: number;
}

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
  const periodParam = searchParams.get("period") || "1d"; // 1d (default), 7d, 90d

  const {
    dateStr: activeDateStr,
    startUtc: startOfDay,
    endUtc: endOfDay,
  } = getWibDayBounds(dateParam || undefined);

  // Hotspot summary window: 1d (active WIB day), 7d (1 week), or 90d (3 months)
  const periodDays = periodParam === "90d" ? 90 : periodParam === "7d" ? 7 : 1;
  const hotspotWindow =
    periodDays === 1
      ? { startUtc: startOfDay, endUtc: endOfDay }
      : getWibDateWindow(periodDays);

  const [
    carts,
    openShifts,
    todaysPaidOrders,
    rawHotspots,
    periodDriverAgg,
    allDriverProfiles,
  ] = await Promise.all([
      prisma.cart.findMany({
        orderBy: { cartCode: "asc" },
        include: {
          driverProfile: {
            include: {
              user: {
                select: { id: true, username: true, fullName: true, phone: true },
              },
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
        select: {
          id: true,
          orderNumber: true,
          totalAmount: true,
          paymentMethod: true,
          driverProfileId: true,
          orderLat: true,
          orderLng: true,
          createdAt: true,
          driverProfile: {
            select: {
              user: { select: { fullName: true } },
              cart: { select: { id: true, cartCode: true } },
            },
          },
        },
      }),
      // Cluster geotagged PAID orders inside Postgres (~110m grid) for minimal egress
      prisma.$queryRaw<RawHotspotRow[]>`
        WITH filtered_orders AS (
          SELECT
            ROUND(o."orderLat"::numeric, 3)::text || ',' || ROUND(o."orderLng"::numeric, 3)::text AS spot_key,
            o."orderLat",
            o."orderLng",
            o."totalAmount",
            o."driverProfileId"
          FROM "Order" o
          WHERE o."paymentStatus" = 'PAID'
            AND o."createdAt" >= (${hotspotWindow.startUtc}::timestamptz AT TIME ZONE 'UTC')
            AND o."createdAt" <= (${hotspotWindow.endUtc}::timestamptz AT TIME ZONE 'UTC')
            AND o."orderLat" IS NOT NULL
            AND o."orderLng" IS NOT NULL
        ),
        spot_totals AS (
          SELECT
            spot_key,
            AVG("orderLat")::float8 AS "centerLat",
            AVG("orderLng")::float8 AS "centerLng",
            SUM("totalAmount")::int4 AS "totalRevenue",
            COUNT(*)::int4 AS "orderCount"
          FROM filtered_orders
          GROUP BY spot_key
        ),
        spot_driver_ranked AS (
          SELECT DISTINCT ON (fo.spot_key)
            fo.spot_key,
            fo."driverProfileId",
            SUM(fo."totalAmount")::int4 AS "driverRevenue",
            COUNT(*)::int4 AS "driverOrders"
          FROM filtered_orders fo
          GROUP BY fo.spot_key, fo."driverProfileId"
          ORDER BY fo.spot_key, SUM(fo."totalAmount") DESC, COUNT(*) DESC
        )
        SELECT
          st.spot_key AS "spotKey",
          st."centerLat",
          st."centerLng",
          st."totalRevenue",
          st."orderCount",
          sdr."driverProfileId" AS "topDriverProfileId",
          sdr."driverRevenue" AS "topDriverRevenue",
          sdr."driverOrders" AS "topDriverOrders"
        FROM spot_totals st
        JOIN spot_driver_ranked sdr ON sdr.spot_key = st.spot_key
        ORDER BY st."totalRevenue" DESC, st."orderCount" DESC
        LIMIT 5
      `,
      prisma.order.groupBy({
        by: ["driverProfileId"],
        where: {
          paymentStatus: "PAID",
          createdAt: {
            gte: hotspotWindow.startUtc,
            lte: hotspotWindow.endUtc,
          },
        },
        _sum: { totalAmount: true },
        _count: { _all: true },
        orderBy: { _sum: { totalAmount: "desc" } },
        take: 5,
      }),
      prisma.driverProfile.findMany({
        select: {
          id: true,
          driverCode: true,
          assignedArea: true,
          user: { select: { fullName: true } },
          cart: { select: { id: true, cartCode: true } },
        },
      }),
    ]);

  const driverMetaMap = new Map(allDriverProfiles.map((d) => [d.id, d]));

  const activeUserIds = new Set(openShifts.map((s) => s.driverUserId));

  const cartMarkers = carts.map((cart) => {
    const latest = cart.locationLogs[0] ?? null;
    const driver = cart.driverProfile;
    const isShiftOpen = driver ? activeUserIds.has(driver.userId) : false;

    const cartOrdersToday = todaysPaidOrders.filter(
      (o) => o.driverProfileId === driver?.id
    );
    const cartRevenueToday = cartOrdersToday.reduce(
      (s, o) => s + o.totalAmount,
      0
    );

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
            driverProfileId: driver.id,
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
      cartOrderCountToday: cartOrdersToday.length,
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

  // Route polyline & sales history for selected cart (or first cart with logs/driver)
  const routeCartId =
    selectedCartId ||
    cartMarkers.find((m) => m.latestLocation !== null)?.cartId ||
    cartMarkers.find((m) => m.driver !== null)?.cartId ||
    "";

  const selectedCartObj = carts.find((c) => c.id === routeCartId);
  const selectedDriverProfileId = selectedCartObj?.driverProfile?.id ?? null;

  const [routeLogs, selectedDriverOrdersRaw] = await Promise.all([
    routeCartId
      ? prisma.locationLog.findMany({
          where: {
            cartId: routeCartId,
            recordedAt: { gte: startOfDay, lte: endOfDay },
          },
          select: {
            latitude: true,
            longitude: true,
            source: true,
            speedMps: true,
            recordedAt: true,
          },
          orderBy: { recordedAt: "asc" },
          take: 300,
        })
      : Promise.resolve([]),
    selectedDriverProfileId
      ? prisma.order.findMany({
          where: {
            driverProfileId: selectedDriverProfileId,
            paymentStatus: { not: "CANCELLED" },
            createdAt: { gte: startOfDay, lte: endOfDay },
          },
          select: {
            id: true,
            orderNumber: true,
            totalAmount: true,
            paymentMethod: true,
            paymentStatus: true,
            orderLat: true,
            orderLng: true,
            createdAt: true,
            items: {
              select: {
                id: true,
                productNameSnapshot: true,
                variantNotes: true,
                quantity: true,
                lineTotal: true,
              },
            },
          },
          orderBy: { createdAt: "desc" },
          take: 100,
        })
      : Promise.resolve([]),
  ]);

  let drvPaidRevenue = 0;
  let drvQrisRevenue = 0;
  let drvCashRevenue = 0;
  let drvPaidCount = 0;
  let drvCupCount = 0;

  const selectedDriverOrders = selectedDriverOrdersRaw.map((o) => {
    const cups = o.items.reduce((s, i) => s + i.quantity, 0);
    if (o.paymentStatus === "PAID") {
      drvPaidRevenue += o.totalAmount;
      drvPaidCount += 1;
      drvCupCount += cups;
      if (o.paymentMethod === "QRIS") drvQrisRevenue += o.totalAmount;
      else drvCashRevenue += o.totalAmount;
    }
    return {
      id: o.id,
      orderNumber: o.orderNumber,
      totalAmount: o.totalAmount,
      paymentMethod: o.paymentMethod,
      paymentStatus: o.paymentStatus,
      lat: o.orderLat,
      lng: o.orderLng,
      createdAt: o.createdAt,
      cupCount: cups,
      itemsSummary: o.items
        .map(
          (i) =>
            `${i.quantity}x ${i.productNameSnapshot}${
              i.variantNotes ? ` (${i.variantNotes})` : ""
            }`
        )
        .join(", "),
    };
  });

  const topSpots = rawHotspots.map((spot, idx) => {
    const drv = driverMetaMap.get(spot.topDriverProfileId);
    const coordText = `${spot.centerLat.toFixed(4)}, ${spot.centerLng.toFixed(4)}`;
    return {
      rank: idx + 1,
      spotKey: spot.spotKey,
      centerLat: spot.centerLat,
      centerLng: spot.centerLng,
      areaName: drv?.assignedArea
        ? `${drv.assignedArea} (${coordText})`
        : `Titik Koordinat (${coordText})`,
      shortArea: drv?.assignedArea || `Titik ${coordText}`,
      totalRevenue: spot.totalRevenue,
      orderCount: spot.orderCount,
      topDriverName: drv?.user.fullName ?? "-",
      topDriverCode: drv?.driverCode ?? "-",
      topCartId: drv?.cart?.id ?? "",
      topCartCode: drv?.cart?.cartCode ?? "-",
      topDriverRevenue: spot.topDriverRevenue,
      topDriverOrders: spot.topDriverOrders,
    };
  });

  const topDrivers = periodDriverAgg.map((row, idx) => {
    const drv = driverMetaMap.get(row.driverProfileId);
    return {
      rank: idx + 1,
      driverProfileId: row.driverProfileId,
      driverName: drv?.user.fullName ?? "-",
      driverCode: drv?.driverCode ?? "-",
      assignedArea: drv?.assignedArea ?? "-",
      cartId: drv?.cart?.id ?? "",
      cartCode: drv?.cart?.cartCode ?? "-",
      totalRevenue: row._sum.totalAmount ?? 0,
      orderCount: row._count._all,
    };
  });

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
    activeDate: activeDateStr,
    period: periodParam,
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
    hotspotSummary: {
      period: periodParam,
      topSpots,
      topDrivers,
    },
    selectedDriverHistory: {
      cartId: routeCartId,
      cartCode: selectedCartObj?.cartCode ?? "-",
      driverName: selectedCartObj?.driverProfile?.user.fullName ?? null,
      driverCode: selectedCartObj?.driverProfile?.driverCode ?? null,
      assignedArea: selectedCartObj?.driverProfile?.assignedArea ?? null,
      paidRevenue: drvPaidRevenue,
      qrisRevenue: drvQrisRevenue,
      cashRevenue: drvCashRevenue,
      paidCount: drvPaidCount,
      cupCount: drvCupCount,
      orders: selectedDriverOrders,
    },
  });
}
