import crypto from "crypto";
import { prisma } from "./prisma";

const CAPTCHA_CHARS = "234679ACDEFGHJKLMNPQRTUVWXYZ";

function hashAnswer(answer: string): string {
  const secret = process.env.AUTH_SECRET || "jozo-joling-super-secret-dev-key-change-in-production-2026";
  return crypto
    .createHmac("sha256", secret)
    .update(answer.trim().toUpperCase())
    .digest("hex");
}

function generateRandomCode(length = 5): string {
  let result = "";
  for (let i = 0; i < length; i++) {
    const idx = crypto.randomInt(0, CAPTCHA_CHARS.length);
    result += CAPTCHA_CHARS[idx];
  }
  return result;
}

function buildCaptchaSvg(code: string): string {
  const width = 200;
  const height = 64;

  const noiseLines = Array.from({ length: 5 }, (_, idx) => {
    const x1 = crypto.randomInt(0, 40);
    const y1 = crypto.randomInt(8, height - 8);
    const x2 = crypto.randomInt(width - 40, width);
    const y2 = crypto.randomInt(8, height - 8);
    const color = idx % 2 === 0 ? "#163F5B" : "#C22026";
    return `<line x1="${x1}" y1="${y1}" x2="${x2}" y2="${y2}" stroke="${color}" stroke-opacity="0.22" stroke-width="1.5" />`;
  }).join("");

  const noiseDots = Array.from({ length: 18 }, () => {
    const cx = crypto.randomInt(8, width - 8);
    const cy = crypto.randomInt(8, height - 8);
    const r = crypto.randomInt(1, 3);
    return `<circle cx="${cx}" cy="${cy}" r="${r}" fill="#163F5B" fill-opacity="0.16" />`;
  }).join("");

  const chars = code
    .split("")
    .map((ch, idx) => {
      const x = 24 + idx * 34 + crypto.randomInt(-3, 4);
      const y = 42 + crypto.randomInt(-4, 5);
      const rotate = crypto.randomInt(-16, 17);
      const color = idx % 3 === 1 ? "#C22026" : "#163F5B";
      return `<text x="${x}" y="${y}" fill="${color}" font-family="ui-monospace, SFMono-Regular, Menlo, monospace" font-size="28" font-weight="800" transform="rotate(${rotate} ${x} ${y})">${ch}</text>`;
    })
    .join("");

  return `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}">
    <rect width="${width}" height="${height}" rx="8" fill="#FFFFFF" />
    <path d="M0 16H${width}M0 32H${width}M0 48H${width}M40 0V${height}M80 0V${height}M120 0V${height}M160 0V${height}" stroke="#163F5B" stroke-opacity="0.08" stroke-width="1" />
    ${noiseLines}
    ${noiseDots}
    ${chars}
  </svg>`;
}

export async function createCaptchaChallenge() {
  // Clean up expired challenges opportunistically
  await prisma.captchaChallenge.deleteMany({
    where: {
      expiresAt: { lt: new Date() },
    },
  });

  const code = generateRandomCode(5);
  // 90s server validity gives comfortable margin for the 60s client auto-refresh
  const expiresAt = new Date(Date.now() + 90 * 1000);

  const challenge = await prisma.captchaChallenge.create({
    data: {
      answerHash: hashAnswer(code),
      expiresAt,
    },
  });

  const svg = buildCaptchaSvg(code);
  const svgDataUri = `data:image/svg+xml;base64,${Buffer.from(svg).toString("base64")}`;

  return {
    challengeId: challenge.id,
    imageDataUrl: svgDataUri,
    refreshSeconds: 60,
    expiresAt: challenge.expiresAt.toISOString(),
  };
}

export async function verifyCaptchaChallenge(
  challengeId: string,
  answer: string
): Promise<{ valid: boolean; reason?: string }> {
  if (!challengeId || !answer.trim()) {
    return { valid: false, reason: "Kode CAPTCHA wajib diisi." };
  }

  const challenge = await prisma.captchaChallenge.findUnique({
    where: { id: challengeId },
  });

  if (!challenge) {
    return { valid: false, reason: "CAPTCHA tidak ditemukan atau sudah kedaluwarsa." };
  }
  if (challenge.used) {
    return { valid: false, reason: "CAPTCHA sudah digunakan, silakan muat ulang." };
  }
  if (challenge.expiresAt < new Date()) {
    return { valid: false, reason: "CAPTCHA kedaluwarsa, silakan gunakan kode baru." };
  }

  // Mark challenge as used immediately to prevent replay attacks
  await prisma.captchaChallenge.update({
    where: { id: challenge.id },
    data: { used: true },
  });

  const expected = hashAnswer(answer);
  const actualBuf = Buffer.from(expected, "hex");
  const targetBuf = Buffer.from(challenge.answerHash, "hex");

  if (actualBuf.length !== targetBuf.length || !crypto.timingSafeEqual(actualBuf, targetBuf)) {
    return { valid: false, reason: "Kode CAPTCHA tidak cocok." };
  }

  return { valid: true };
}
