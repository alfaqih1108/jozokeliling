import { prisma } from "./prisma";

export interface PublicCartLocationDto {
  cartId: string;
  cartCode: string;
  cartName: string;
  driverFirstName: string | null;
  assignedArea: string | null;
  isShiftOpen: boolean;
  trackingStatus: "MOVING" | "IDLE" | "OFFLINE";
  latestLocation: {
    latitude: number;
    longitude: number;
    speedMps: number | null;
    recordedAt: string;
  } | null;
}

export async function getPublicActiveCarts(): Promise<PublicCartLocationDto[]> {
  const [carts, openShifts] = await Promise.all([
    prisma.cart.findMany({
      where: {
        condition: { not: "MAINTENANCE" },
      },
      orderBy: { cartCode: "asc" },
      select: {
        id: true,
        cartCode: true,
        cartName: true,
        driverProfile: {
          select: {
            userId: true,
            assignedArea: true,
            user: {
              select: {
                fullName: true,
                status: true,
              },
            },
          },
        },
        locationLogs: {
          orderBy: { recordedAt: "desc" },
          take: 1,
          select: {
            latitude: true,
            longitude: true,
            speedMps: true,
            recordedAt: true,
          },
        },
      },
    }),
    prisma.shift.findMany({
      where: { status: "OPEN" },
      select: { driverUserId: true },
    }),
  ]);

  const openShiftUserIds = new Set(openShifts.map((s) => s.driverUserId));
  const nowMs = Date.now();

  return carts
    .filter(
      (c) =>
        !c.driverProfile || c.driverProfile.user.status === "ACTIVE"
    )
    .map((cart) => {
      const latest = cart.locationLogs[0] ?? null;
      const isShiftOpen = cart.driverProfile
        ? openShiftUserIds.has(cart.driverProfile.userId)
        : false;

      let trackingStatus: "MOVING" | "IDLE" | "OFFLINE" = "OFFLINE";
      if (latest) {
        const ageMinutes = (nowMs - latest.recordedAt.getTime()) / 60_000;
        if (ageMinutes <= 3 && (latest.speedMps ?? 0) > 0.5) {
          trackingStatus = "MOVING";
        } else if (ageMinutes <= 15 || isShiftOpen) {
          trackingStatus = "IDLE";
        }
      } else if (isShiftOpen) {
        trackingStatus = "IDLE";
      }

      const fullName = cart.driverProfile?.user.fullName?.trim() || "";
      const driverFirstName = fullName ? fullName.split(/\s+/)[0] : null;

      return {
        cartId: cart.id,
        cartCode: cart.cartCode,
        cartName: cart.cartName,
        driverFirstName,
        assignedArea: cart.driverProfile?.assignedArea || null,
        isShiftOpen,
        trackingStatus,
        latestLocation: latest
          ? {
              latitude: latest.latitude,
              longitude: latest.longitude,
              speedMps: latest.speedMps,
              recordedAt: latest.recordedAt.toISOString(),
            }
          : null,
      };
    });
}
