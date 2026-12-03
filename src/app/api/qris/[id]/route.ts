import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { requirePermission } from "@/lib/api-auth";
import { PERMISSIONS } from "@/lib/permissions";
import { buildSampleEmvcoQris, validateQrisPayload } from "@/lib/qris";

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const auth = await requirePermission(PERMISSIONS.QRIS_MANAGE);
  if (auth.error) return auth.error;

  const { id } = await context.params;
  const existing = await prisma.qrisProfile.findUnique({
    where: { id },
    select: {
      id: true,
      label: true,
      merchantName: true,
      nmid: true,
      mode: true,
      isActive: true,
      qrisStaticPayload: true,
    },
  });
  if (!existing) {
    return NextResponse.json(
      { error: "Profil QRIS tidak ditemukan." },
      { status: 404 }
    );
  }

  try {
    const body = await request.json();
    const label = body.label
      ? String(body.label).trim().toUpperCase()
      : existing.label;
    const merchantName = body.merchantName
      ? String(body.merchantName).trim()
      : existing.merchantName;
    const nmid =
      body.nmid !== undefined
        ? body.nmid
          ? String(body.nmid).trim()
          : null
        : existing.nmid;
    const mode = body.mode ? String(body.mode) : existing.mode;
    const isActive =
      body.isActive !== undefined ? Boolean(body.isActive) : existing.isActive;
    const lastEditNote = body.lastEditNote
      ? String(body.lastEditNote).trim()
      : "Perubahan data profil QRIS";

    let qrisStaticPayload =
      body.qrisStaticPayload !== undefined
        ? body.qrisStaticPayload
          ? String(body.qrisStaticPayload).trim()
          : null
        : existing.qrisStaticPayload;

    const rawIncomingImage =
      body.qrisImageUrl !== undefined && body.qrisImageUrl
        ? String(body.qrisImageUrl).trim()
        : null;
    const shouldKeepExistingImage =
      rawIncomingImage !== null &&
      rawIncomingImage.startsWith(`/api/images/qris/${id}`);

    if (label !== existing.label) {
      const dup = await prisma.qrisProfile.findUnique({ where: { label } });
      if (dup) {
        return NextResponse.json(
          { error: `Label QRIS "${label}" sudah digunakan.` },
          { status: 409 }
        );
      }
    }

    if (mode === "EMVCO_PAYLOAD") {
      if (!qrisStaticPayload) {
        qrisStaticPayload = buildSampleEmvcoQris({
          merchantName,
          nmid: nmid || String(Date.now()).slice(-8),
        });
      } else {
        const check = validateQrisPayload(qrisStaticPayload);
        if (!check.valid) {
          return NextResponse.json(
            { error: `Payload QRIS EMVCo tidak valid: ${check.error}` },
            { status: 400 }
          );
        }
      }
    } else if (mode === "IMAGE_STATIC" && !rawIncomingImage && existing.mode !== "IMAGE_STATIC") {
      return NextResponse.json(
        { error: "Gambar / foto QRIS statis wajib diunggah untuk mode ini." },
        { status: 400 }
      );
    }

    const now = new Date();
    const updated = await prisma.qrisProfile.update({
      where: { id },
      data: {
        label,
        merchantName,
        nmid,
        mode,
        qrisStaticPayload,
        ...(body.qrisImageUrl !== undefined && !shouldKeepExistingImage
          ? { qrisImageUrl: rawIncomingImage }
          : {}),
        isActive,
        lastEditedByName: auth.session.fullName,
        lastEditedAt: now,
        lastEditNote,
      },
      select: {
        id: true,
        label: true,
        merchantName: true,
        nmid: true,
        mode: true,
        isActive: true,
      },
    });

    await prisma.auditLog.create({
      data: {
        actorUserId: auth.session.userId,
        action: "UPDATE_QRIS",
        targetType: "QRIS_PROFILE",
        targetId: updated.id,
        details: `${auth.session.fullName} mengubah ${updated.label} (${updated.merchantName}) — ${lastEditNote}`,
      },
    });

    return NextResponse.json({ qrisProfile: updated });
  } catch (err) {
    console.error("Update QRIS error:", err);
    return NextResponse.json(
      { error: "Gagal memperbarui profil QRIS." },
      { status: 500 }
    );
  }
}
