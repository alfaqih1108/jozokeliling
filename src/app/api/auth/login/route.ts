import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import {
  SESSION_COOKIE_NAME,
  signSessionToken,
  verifyPassword,
} from "@/lib/auth";
import { verifyCaptchaChallenge } from "@/lib/captcha";
import { getDefaultHomeRoute, parseJsonArray } from "@/lib/permissions";

export async function POST(request: Request) {
  try {
    const body = await request.json();
    const username = String(body.username ?? "").trim();
    const password = String(body.password ?? "");
    const captchaId = String(body.captchaId ?? "");
    const captchaAnswer = String(body.captchaAnswer ?? "");

    const captchaResult = await verifyCaptchaChallenge(captchaId, captchaAnswer);
    if (!captchaResult.valid) {
      return NextResponse.json(
        { error: captchaResult.reason || "CAPTCHA tidak valid." },
        { status: 400 }
      );
    }

    if (!username || !password) {
      return NextResponse.json(
        { error: "Username dan password wajib diisi." },
        { status: 400 }
      );
    }

    const user = await prisma.user.findUnique({
      where: { username },
      include: { role: true },
    });

    if (!user) {
      return NextResponse.json(
        { error: "Username atau password salah." },
        { status: 401 }
      );
    }

    if (user.status !== "ACTIVE") {
      return NextResponse.json(
        {
          error:
            user.status === "INACTIVE"
              ? "Akun Anda telah dinonaktifkan. Hubungi HRD atau Admin."
              : "Akun Anda sedang ditangguhkan sementara.",
        },
        { status: 403 }
      );
    }

    const validPassword = await verifyPassword(password, user.passwordHash);
    if (!validPassword) {
      return NextResponse.json(
        { error: "Username atau password salah." },
        { status: 401 }
      );
    }

    const token = await signSessionToken({
      userId: user.id,
      username: user.username,
      roleCode: user.role.code,
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: user.id,
        action: "LOGIN",
        targetType: "USER",
        targetId: user.id,
        details: `Login berhasil sebagai ${user.role.code}`,
      },
    });

    const permissions = parseJsonArray(user.role.permissions);
    const redirectTo = user.mustChangePassword
      ? "/change-password"
      : getDefaultHomeRoute(user.role.code, permissions);

    const response = NextResponse.json({
      ok: true,
      redirectTo,
      user: {
        id: user.id,
        username: user.username,
        fullName: user.fullName,
        roleCode: user.role.code,
        roleName: user.role.name,
      },
    });

    const isHttps =
      request.headers.get("x-forwarded-proto") === "https" ||
      request.url.startsWith("https://");

    response.cookies.set(SESSION_COOKIE_NAME, token, {
      httpOnly: true,
      sameSite: "lax",
      secure: isHttps,
      path: "/",
      maxAge: 60 * 60 * 24,
    });

    return response;
  } catch (err) {
    console.error("Login error:", err);
    return NextResponse.json(
      { error: "Terjadi kesalahan saat proses login." },
      { status: 500 }
    );
  }
}
