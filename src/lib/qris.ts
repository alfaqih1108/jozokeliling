/**
 * EMVCo QRIS Utility for Indonesia (Bank Indonesia Standard)
 * Supports CRC-16/CCITT-FALSE verification & dynamic amount injection (Tag 54).
 */

export function crc16Ccitt(payload: string): string {
  let crc = 0xffff;
  for (let i = 0; i < payload.length; i++) {
    crc ^= payload.charCodeAt(i) << 8;
    for (let j = 0; j < 8; j++) {
      if ((crc & 0x8000) !== 0) {
        crc = ((crc << 1) ^ 0x1021) & 0xffff;
      } else {
        crc = (crc << 1) & 0xffff;
      }
    }
  }
  return crc.toString(16).toUpperCase().padStart(4, "0");
}

interface TlvTag {
  tag: string;
  value: string;
}

export function parseEmvcoTlv(payload: string): TlvTag[] {
  const clean = payload.trim();
  const tags: TlvTag[] = [];
  let idx = 0;

  while (idx + 4 <= clean.length) {
    const tag = clean.slice(idx, idx + 2);
    const lenStr = clean.slice(idx + 2, idx + 4);
    const len = Number.parseInt(lenStr, 10);
    if (Number.isNaN(len) || len < 0 || idx + 4 + len > clean.length) {
      throw new Error(`Format TLV QRIS tidak valid pada posisi ${idx}`);
    }
    const value = clean.slice(idx + 4, idx + 4 + len);
    tags.push({ tag, value });
    idx += 4 + len;
  }

  if (idx !== clean.length) {
    throw new Error("Panjang string QRIS EMVCo tidak sesuai format TLV");
  }

  return tags;
}

export function serializeEmvcoTlv(tags: TlvTag[]): string {
  return tags
    .map(({ tag, value }) => {
      const len = value.length.toString().padStart(2, "0");
      return `${tag}${len}${value}`;
    })
    .join("");
}

export function validateQrisPayload(payload: string): {
  valid: boolean;
  merchantName?: string;
  error?: string;
} {
  try {
    const clean = payload.trim();
    if (!clean.startsWith("000201")) {
      return { valid: false, error: "Payload QRIS harus diawali header EMVCo '000201'" };
    }
    const tags = parseEmvcoTlv(clean);
    const crcTag = tags.find((t) => t.tag === "63");
    if (!crcTag || crcTag.value.length !== 4) {
      return { valid: false, error: "Tag CRC (63) tidak ditemukan atau panjangnya bukan 4 karakter" };
    }

    const withoutCrcValue = clean.slice(0, -4);
    const expectedCrc = crc16Ccitt(withoutCrcValue);
    if (crcTag.value.toUpperCase() !== expectedCrc) {
      return {
        valid: false,
        error: `CRC QRIS tidak valid (terbaca ${crcTag.value}, seharusnya ${expectedCrc})`,
      };
    }

    const merchantTag = tags.find((t) => t.tag === "59");
    return { valid: true, merchantName: merchantTag?.value };
  } catch (err) {
    return {
      valid: false,
      error: err instanceof Error ? err.message : "Format QRIS tidak valid",
    };
  }
}

/**
 * Injects transaction amount (Tag 54) and switches Point of Initiation (Tag 01)
 * from Static (11) to Dynamic (12), recalculating CRC-16/CCITT-FALSE (Tag 63).
 */
export function injectQrisAmount(staticPayload: string, amountIdr: number): string {
  const clean = staticPayload.trim();
  const tags = parseEmvcoTlv(clean).filter((t) => t.tag !== "63");

  const updatedTags: TlvTag[] = [];
  let inserted54 = false;
  const amountStr = Math.round(amountIdr).toString();

  for (const t of tags) {
    if (t.tag === "01") {
      updatedTags.push({ tag: "01", value: "12" }); // 12 = Dynamic QRIS
      continue;
    }
    if (t.tag === "54") {
      updatedTags.push({ tag: "54", value: amountStr });
      inserted54 = true;
      continue;
    }
    // Insert Tag 54 in ascending tag order before Tag 58 (Country Code) if not yet present
    if (!inserted54 && Number.parseInt(t.tag, 10) > 54) {
      updatedTags.push({ tag: "54", value: amountStr });
      inserted54 = true;
    }
    updatedTags.push(t);
  }

  if (!inserted54) {
    updatedTags.push({ tag: "54", value: amountStr });
  }

  const bodyWithCrcHeader = `${serializeEmvcoTlv(updatedTags)}6304`;
  const crc = crc16Ccitt(bodyWithCrcHeader);
  return `${bodyWithCrcHeader}${crc}`;
}

/**
 * Helper to build a valid sample EMVCo QRIS string for seeding & testing.
 */
export function buildSampleEmvcoQris(params: {
  merchantName: string;
  nmid: string;
  city?: string;
}): string {
  const city = params.city ?? "JAKARTA";
  const gui = "0014ID.CO.QRIS.WWW";
  const mpan = `0118936009143${params.nmid.replace(/\D/g, "").padEnd(8, "0").slice(0, 8)}`;
  const criteria = "0303UMI";
  const tag26Value = `${gui}${mpan}${criteria}`;

  const tags: TlvTag[] = [
    { tag: "00", value: "01" },
    { tag: "01", value: "11" },
    { tag: "26", value: tag26Value },
    { tag: "52", value: "5814" }, // Fast Food / Coffee Cart MCC
    { tag: "53", value: "360" }, // IDR
    { tag: "58", value: "ID" },
    { tag: "59", value: params.merchantName.toUpperCase().slice(0, 25) },
    { tag: "60", value: city.toUpperCase().slice(0, 15) },
    { tag: "61", value: "12190" },
  ];

  const body = `${serializeEmvcoTlv(tags)}6304`;
  return `${body}${crc16Ccitt(body)}`;
}
