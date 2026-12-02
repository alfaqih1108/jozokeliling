import bcrypt from "bcryptjs";
import { SignJWT, jwtVerify } from "jose";
import { cookies } from "next/headers";
import { prisma } from "./prisma";
import { parseJsonArray } from "./permissions";

export const SESSION_COOKIE_NAME = "jozo_session";

function getJwtSecret(): Uint8Array {
  const secret = process.env.AUTH_SECRET || "jozo-joling-super-secret-dev-key-change-in-production-2026";
  return new TextEncoder().encode(secret);
}

export async function hashPassword(plain: string): Promise<string> {
  return bcrypt.hash(plain, 10);
}

export async function verifyPassword(plain: string, hash: string): Promise<boolean> {
  return bcrypt.compare(plain, hash);
}

export interface SessionJwtPayload {
  userId: string;
  username: string;
  roleCode: string;
}

export async function signSessionToken(payload: SessionJwtPayload): Promise<string> {
  return new SignJWT({ ...payload })
    .setProtectedHeader({ alg: "HS256" })
    .setIssuedAt()
    .setExpirationTime("24h")
    .sign(getJwtSecret());
}

export async function verifySessionToken(token: string): Promise<SessionJwtPayload | null> {
  try {
    const { payload } = await jwtVerify(token, getJwtSecret());
    if (
      typeof payload.userId !== "string" ||
      typeof payload.username !== "string" ||
      typeof payload.roleCode !== "string"
    ) {
      return null;
    }
    return {
      userId: payload.userId,
      username: payload.username,
      roleCode: payload.roleCode,
    };
  } catch {
    return null;
  }
}

export interface AuthenticatedSession {
  userId: string;
  username: string;
  fullName: string;
  status: string;
  mustChangePassword: boolean;
  role: {
    id: string;
    code: string;
    name: string;
    permissions: string[];
  };
  driverProfile: {
    id: string;
    driverCode: string;
    assignedArea: string | null;
    dailyTarget: number;
    cart: {
      id: string;
      cartCode: string;
      cartName: string;
    } | null;
    qrisProfile: {
      id: string;
      label: string;
      merchantName: string;
      nmid: string | null;
      qrisStaticPayload: string | null;
      qrisImageUrl: string | null;
      mode: string;
      isActive: boolean;
    } | null;
  } | null;
}

export async function getCurrentSession(): Promise<AuthenticatedSession | null> {
  const cookieStore = await cookies();
  const token = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  if (!token) return null;

  const decoded = await verifySessionToken(token);
  if (!decoded) return null;

  const user = await prisma.user.findUnique({
    where: { id: decoded.userId },
    include: {
      role: true,
      driverProfile: {
        include: {
          cart: true,
          qrisProfile: true,
        },
      },
    },
  });

  if (!user || user.status !== "ACTIVE") {
    return null;
  }

  return {
    userId: user.id,
    username: user.username,
    fullName: user.fullName,
    status: user.status,
    mustChangePassword: user.mustChangePassword,
    role: {
      id: user.role.id,
      code: user.role.code,
      name: user.role.name,
      permissions: parseJsonArray(user.role.permissions),
    },
    driverProfile: user.driverProfile
      ? {
          id: user.driverProfile.id,
          driverCode: user.driverProfile.driverCode,
          assignedArea: user.driverProfile.assignedArea,
          dailyTarget: user.driverProfile.dailyTarget,
          cart: user.driverProfile.cart
            ? {
                id: user.driverProfile.cart.id,
                cartCode: user.driverProfile.cart.cartCode,
                cartName: user.driverProfile.cart.cartName,
              }
            : null,
          qrisProfile: user.driverProfile.qrisProfile
            ? {
                id: user.driverProfile.qrisProfile.id,
                label: user.driverProfile.qrisProfile.label,
                merchantName: user.driverProfile.qrisProfile.merchantName,
                nmid: user.driverProfile.qrisProfile.nmid,
                qrisStaticPayload: user.driverProfile.qrisProfile.qrisStaticPayload,
                qrisImageUrl: user.driverProfile.qrisProfile.qrisImageUrl,
                mode: user.driverProfile.qrisProfile.mode,
                isActive: user.driverProfile.qrisProfile.isActive,
              }
            : null,
        }
      : null,
  };
}
