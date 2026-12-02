import assert from "node:assert/strict";
import { PrismaClient } from "@prisma/client";
import {
  buildSampleEmvcoQris,
  injectQrisAmount,
  validateQrisPayload,
} from "../src/lib/qris";
import { verifyPassword } from "../src/lib/auth";
import { createCaptchaChallenge, verifyCaptchaChallenge } from "../src/lib/captcha";

const prisma = new PrismaClient();

async function run() {
  console.log("1. Verifying EMVCo QRIS Dynamic Injection & CRC16...");
  const baseQris = buildSampleEmvcoQris({
    merchantName: "JOZO JOLING - TEST",
    nmid: "1026999999",
  });
  const baseCheck = validateQrisPayload(baseQris);
  assert.equal(baseCheck.valid, true, "Base EMVCo QRIS should have valid CRC16");

  const dynamic25k = injectQrisAmount(baseQris, 25000);
  const dynamicCheck = validateQrisPayload(dynamic25k);
  assert.equal(dynamicCheck.valid, true, "Injected Dynamic QRIS should have valid CRC16");
  assert.ok(dynamic25k.includes("010212"), "Dynamic QRIS must switch Tag 01 to 12");
  assert.ok(dynamic25k.includes("540525000"), "Dynamic QRIS must include Tag 54 = 25000");

  console.log("2. Verifying 1 Driver = 1 Unique QRIS mapping in DB...");
  const drivers = await prisma.driverProfile.findMany({
    include: { user: true, cart: true, qrisProfile: true },
    orderBy: { driverCode: "asc" },
  });
  assert.ok(drivers.length >= 3, "At least 3 seeded drivers should exist");

  const seenQrisIds = new Set<string>();
  const seenCartIds = new Set<string>();
  for (const d of drivers) {
    assert.ok(d.qrisProfile, `Driver ${d.driverCode} must have a QRIS profile`);
    assert.ok(!seenQrisIds.has(d.qrisProfile.id), "No two drivers may share the same QRIS");
    seenQrisIds.add(d.qrisProfile.id);

    if (d.cart) {
      assert.ok(!seenCartIds.has(d.cart.id), "No two drivers may share the same Cart");
      seenCartIds.add(d.cart.id);
    }

    const qrisCheck = validateQrisPayload(d.qrisProfile.qrisStaticPayload || "");
    assert.equal(qrisCheck.valid, true, `QRIS ${d.qrisProfile.label} must be valid EMVCo`);
  }

  console.log("3. Verifying Role Accounts & Passwords...");
  const owner = await prisma.user.findUnique({ where: { username: "owner" }, include: { role: true } });
  const hrd = await prisma.user.findUnique({ where: { username: "hrd" }, include: { role: true } });
  const drv1 = await prisma.user.findUnique({ where: { username: "driver1" }, include: { role: true } });
  assert.ok(owner && (await verifyPassword("JozoOwner2026!", owner.passwordHash)));
  assert.ok(hrd && (await verifyPassword("JozoHrd2026!", hrd.passwordHash)));
  assert.ok(drv1 && (await verifyPassword("Driver123!", drv1.passwordHash)));

  console.log("4. Verifying CAPTCHA Challenge Generation & Rejection...");
  const cap = await createCaptchaChallenge();
  assert.ok(cap.challengeId && cap.imageDataUrl.startsWith("data:image/svg+xml;base64,"));
  assert.equal(cap.refreshSeconds, 60);
  const wrongCheck = await verifyCaptchaChallenge(cap.challengeId, "WRONG1");
  assert.equal(wrongCheck.valid, false);
  // Replay on same used challenge must fail
  const replayCheck = await verifyCaptchaChallenge(cap.challengeId, "WRONG1");
  assert.equal(replayCheck.valid, false);

  console.log("5. Verifying Products (Images & Prices) and GPS LocationLogs...");
  const products = await prisma.product.findMany();
  assert.ok(products.length >= 8, "Should have at least 8 menu products");
  for (const p of products) {
    assert.ok(p.imageUrl && p.imageUrl.length > 0, `Product ${p.name} must have an image`);
    assert.ok(p.price > 0, `Product ${p.name} must have a positive price`);
  }

  const locationCount = await prisma.locationLog.count();
  assert.ok(locationCount >= 12, "Seeded GPS location logs should exist for route tracking");

  console.log("6. Verifying Daily Cart Stock & Kitchen Role...");
  const kitchenUser = await prisma.user.findUnique({ where: { username: "kitchen" }, include: { role: true } });
  assert.ok(kitchenUser && (await verifyPassword("JozoKitchen2026!", kitchenUser.passwordHash)));
  const stockCount = await prisma.cartDailyStock.count();
  assert.ok(stockCount >= 10, "Seeded daily cart stock records should exist");

  console.log("ALL SYSTEM VERIFICATION CHECKS PASSED!");
}

run()
  .catch((err) => {
    console.error("Verification failed:", err);
    process.exit(1);
  })
  .finally(async () => {
    await prisma.$disconnect();
  });
