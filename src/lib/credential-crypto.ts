import crypto from "node:crypto";

const DEFAULT_FALLBACK_SECRET =
  "jozo-joling-super-secret-dev-key-change-in-production-2026";

function getAesKey(): Buffer {
  const secret = process.env.AUTH_SECRET || DEFAULT_FALLBACK_SECRET;
  return crypto.createHash("sha256").update(`jozo-cred-v1:${secret}`).digest();
}

/**
 * Encrypts a credential string using AES-256-GCM so plaintext passwords
 * are never stored raw in PostgreSQL while remaining viewable/editable by Owner & HRD.
 */
export function encryptManagedPassword(plain: string): string {
  const key = getAesKey();
  const iv = crypto.randomBytes(12);
  const cipher = crypto.createCipheriv("aes-256-gcm", key, iv);
  const encrypted = Buffer.concat([
    cipher.update(plain, "utf8"),
    cipher.final(),
  ]);
  const tag = cipher.getAuthTag();
  return `${iv.toString("hex")}:${tag.toString("hex")}:${encrypted.toString("hex")}`;
}

export function decryptManagedPassword(payload: string | null | undefined): string | null {
  if (!payload) return null;
  try {
    const parts = payload.split(":");
    if (parts.length !== 3) return null;
    const [ivHex, tagHex, dataHex] = parts;
    const key = getAesKey();
    const decipher = crypto.createDecipheriv(
      "aes-256-gcm",
      key,
      Buffer.from(ivHex, "hex")
    );
    decipher.setAuthTag(Buffer.from(tagHex, "hex"));
    const decrypted = Buffer.concat([
      decipher.update(Buffer.from(dataHex, "hex")),
      decipher.final(),
    ]);
    return decrypted.toString("utf8");
  } catch {
    return null;
  }
}

const UPPER = "ABCDEFGHJKLMNPQRSTUVWXYZ";
const LOWER = "abcdefghijkmnopqrstuvwxyz";
const DIGITS = "23456789";
const ALL_CHARS = UPPER + LOWER + DIGITS;

/**
 * Generates a cryptographically strong random 10-character alphanumeric password
 * without ambiguous characters (0/O, 1/l/I).
 */
export function generateRandomPasswordServer(length = 10): string {
  const safeLen = Math.max(6, length);
  const chars: string[] = [
    UPPER[crypto.randomInt(0, UPPER.length)],
    LOWER[crypto.randomInt(0, LOWER.length)],
    DIGITS[crypto.randomInt(0, DIGITS.length)],
  ];
  while (chars.length < safeLen) {
    chars.push(ALL_CHARS[crypto.randomInt(0, ALL_CHARS.length)]);
  }
  // Fisher-Yates shuffle
  for (let i = chars.length - 1; i > 0; i--) {
    const j = crypto.randomInt(0, i + 1);
    const tmp = chars[i];
    chars[i] = chars[j];
    chars[j] = tmp;
  }
  return chars.join("");
}
