import crypto from "node:crypto";

const WIB_OFFSET_MS = 7 * 60 * 60 * 1000;

export interface DokuSnapConfig {
  env: "sandbox" | "production";
  baseUrl: string;
  clientId: string;
  secretKey: string;
  privateKeyPem: string;
  publicKeyPem: string | null;
  merchantId: string | null;
  channelId: string;
}

function normalizePem(raw: string | undefined | null): string {
  if (!raw) return "";
  return raw.replace(/\\n/g, "\n").trim();
}

export function getDokuSnapConfig(): DokuSnapConfig | null {
  const clientId = process.env.DOKU_CLIENT_ID?.trim() || "";
  const secretKey = process.env.DOKU_SECRET_KEY?.trim() || "";
  const privateKeyPem = normalizePem(process.env.DOKU_PRIVATE_KEY);

  if (!clientId || !secretKey || !privateKeyPem) {
    return null;
  }

  const envRaw = (process.env.DOKU_ENV || "sandbox").trim().toLowerCase();
  const env = envRaw === "production" ? "production" : "sandbox";
  const baseUrl =
    env === "production"
      ? "https://api.doku.com"
      : "https://api-sandbox.doku.com";

  return {
    env,
    baseUrl,
    clientId,
    secretKey,
    privateKeyPem,
    publicKeyPem: normalizePem(process.env.DOKU_PUBLIC_KEY) || null,
    merchantId: process.env.DOKU_MERCHANT_ID?.trim() || null,
    channelId: process.env.DOKU_CHANNEL_ID?.trim() || "H2H",
  };
}

export function isDokuSnapConfigured(): boolean {
  return getDokuSnapConfig() !== null;
}

/**
 * Formats ISO-8601 timestamp in WIB (+07:00) without milliseconds: YYYY-MM-DDTHH:mm:ss+07:00
 */
export function formatDokuTimestampWib(date = new Date()): string {
  const wib = new Date(date.getTime() + WIB_OFFSET_MS);
  return `${wib.toISOString().slice(0, 19)}+07:00`;
}

function generateExternalId(): string {
  const nowPart = Date.now().toString();
  const rand = Math.floor(100000 + Math.random() * 900000).toString();
  return `${nowPart}${rand}`.slice(0, 32);
}

// Module-level B2B access token cache (valid 900s, refresh 120s early)
let cachedToken: { token: string; expiresAtMs: number; env: string; clientId: string } | null =
  null;

/**
 * Step 1: Get B2B Access Token (Asymmetric SHA256withRSA)
 * POST /authorization/v1/access-token/b2b
 */
export async function getDokuB2bAccessToken(
  config: DokuSnapConfig
): Promise<string> {
  const nowMs = Date.now();
  if (
    cachedToken &&
    cachedToken.env === config.env &&
    cachedToken.clientId === config.clientId &&
    cachedToken.expiresAtMs - 120_000 > nowMs
  ) {
    return cachedToken.token;
  }

  const timestamp = formatDokuTimestampWib(new Date(nowMs));
  const stringToSign = `${config.clientId}|${timestamp}`;

  const signature = crypto
    .createSign("RSA-SHA256")
    .update(stringToSign, "utf8")
    .sign(config.privateKeyPem, "base64");

  const endpoint = "/authorization/v1/access-token/b2b";
  const res = await fetch(`${config.baseUrl}${endpoint}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      "X-CLIENT-KEY": config.clientId,
      "X-TIMESTAMP": timestamp,
      "X-SIGNATURE": signature,
    },
    body: JSON.stringify({ grantType: "client_credentials" }),
    cache: "no-store",
  });

  const json = await res.json().catch(() => ({}));
  if (!res.ok || !json.accessToken) {
    throw new Error(
      `DOKU B2B Token error (${res.status}): ${
        json.responseMessage || json.error || "Gagal mendapatkan accessToken"
      }`
    );
  }

  const expiresInSec = Number(json.expiresIn) || 900;
  cachedToken = {
    token: String(json.accessToken),
    expiresAtMs: nowMs + expiresInSec * 1000,
    env: config.env,
    clientId: config.clientId,
  };

  return cachedToken.token;
}

/**
 * Symmetric HMAC-SHA512 signature for SNAP B2B transactional APIs
 */
export function buildDokuSymmetricSignature(params: {
  httpMethod: string;
  endpointPath: string;
  accessToken: string;
  minifiedBody: string;
  timestamp: string;
  secretKey: string;
}): string {
  const bodyHash = crypto
    .createHash("sha256")
    .update(params.minifiedBody, "utf8")
    .digest("hex")
    .toLowerCase();

  const stringToSign = `${params.httpMethod.toUpperCase()}:${params.endpointPath}:${params.accessToken}:${bodyHash}:${params.timestamp}`;

  return crypto
    .createHmac("sha512", params.secretKey)
    .update(stringToSign, "utf8")
    .digest("base64");
}

/**
 * Step 2: Generate Dynamic QRIS MPM via DOKU SNAP
 * POST /snap-adapter/b2b/v1.0/qr/qr-mpm-generate
 */
export async function generateDokuDynamicQris(params: {
  partnerReferenceNo: string;
  amountIdr: number;
  terminalId?: string | null;
  validityMinutes?: number;
}): Promise<{
  referenceNo: string;
  partnerReferenceNo: string;
  qrContent: string;
  expiryTime: string | null;
  raw: Record<string, unknown>;
}> {
  const config = getDokuSnapConfig();
  if (!config) {
    throw new Error("Kredensial DOKU SNAP belum dikonfigurasi.");
  }

  const accessToken = await getDokuB2bAccessToken(config);
  const endpointPath = "/snap-adapter/b2b/v1.0/qr/qr-mpm-generate";
  const now = new Date();
  const timestamp = formatDokuTimestampWib(now);
  const validityMinutes = params.validityMinutes ?? 15;
  const expiryIso = formatDokuTimestampWib(
    new Date(now.getTime() + validityMinutes * 60_000)
  );

  const requestBody: Record<string, unknown> = {
    partnerReferenceNo: params.partnerReferenceNo,
    amount: {
      value: `${Math.round(params.amountIdr)}.00`,
      currency: "IDR",
    },
    validityPeriod: expiryIso,
    additionalInfo: {
      postalCode: (process.env.DOKU_POSTAL_CODE || "12190").trim().slice(0, 5),
      feeType: "1",
    },
  };

  if (config.merchantId) {
    requestBody.merchantId = config.merchantId;
  }
  if (params.terminalId) {
    const cleanTerminal = params.terminalId.replace(/[^a-zA-Z0-9]/g, "").slice(0, 16);
    if (cleanTerminal.length >= 3) {
      requestBody.terminalId = cleanTerminal;
    }
  }

  const minifiedBody = JSON.stringify(requestBody);
  const signature = buildDokuSymmetricSignature({
    httpMethod: "POST",
    endpointPath,
    accessToken,
    minifiedBody,
    timestamp,
    secretKey: config.secretKey,
  });

  const res = await fetch(`${config.baseUrl}${endpointPath}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      "X-PARTNER-ID": config.clientId,
      "X-EXTERNAL-ID": generateExternalId(),
      "X-TIMESTAMP": timestamp,
      "X-SIGNATURE": signature,
      "CHANNEL-ID": config.channelId,
    },
    body: minifiedBody,
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  if (!res.ok || !json.qrContent) {
    console.error("DOKU qr-mpm-generate failed:", res.status, json);
    throw new Error(
      `DOKU Generate QRIS gagal (${res.status}): ${String(
        json.responseMessage || json.message || "qrContent kosong"
      )}`
    );
  }

  return {
    referenceNo: String(json.referenceNo || ""),
    partnerReferenceNo: String(json.partnerReferenceNo || params.partnerReferenceNo),
    qrContent: String(json.qrContent),
    expiryTime: json.expiryTime ? String(json.expiryTime) : expiryIso,
    raw: json,
  };
}

/**
 * Step 3 (Fallback Inquiry): Query QRIS MPM Payment Status
 * POST /snap-adapter/b2b/v1.0/qr/qr-mpm-query
 */
export async function queryDokuQrisStatus(params: {
  referenceNo?: string | null;
  partnerReferenceNo: string;
}): Promise<{
  isPaid: boolean;
  latestTransactionStatus: string;
  transactionStatusDesc: string;
  paidTime: string | null;
  raw: Record<string, unknown>;
}> {
  const config = getDokuSnapConfig();
  if (!config) {
    throw new Error("Kredensial DOKU SNAP belum dikonfigurasi.");
  }

  const accessToken = await getDokuB2bAccessToken(config);
  const endpointPath = "/snap-adapter/b2b/v1.0/qr/qr-mpm-query";
  const timestamp = formatDokuTimestampWib();

  const requestBody: Record<string, unknown> = {
    originalPartnerReferenceNo: params.partnerReferenceNo,
    serviceCode: "47",
  };
  if (params.referenceNo) {
    requestBody.originalReferenceNo = params.referenceNo;
  }
  if (config.merchantId) {
    requestBody.merchantId = config.merchantId;
  }

  const minifiedBody = JSON.stringify(requestBody);
  const signature = buildDokuSymmetricSignature({
    httpMethod: "POST",
    endpointPath,
    accessToken,
    minifiedBody,
    timestamp,
    secretKey: config.secretKey,
  });

  const res = await fetch(`${config.baseUrl}${endpointPath}`, {
    method: "POST",
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${accessToken}`,
      "X-PARTNER-ID": config.clientId,
      "X-EXTERNAL-ID": generateExternalId(),
      "X-TIMESTAMP": timestamp,
      "X-SIGNATURE": signature,
      "CHANNEL-ID": config.channelId,
    },
    body: minifiedBody,
    cache: "no-store",
  });

  const json = (await res.json().catch(() => ({}))) as Record<string, unknown>;
  const status = String(json.latestTransactionStatus || "");
  const desc = String(json.transactionStatusDesc || json.responseMessage || "");
  const isPaid = status === "00" || desc.toLowerCase() === "success" || desc.toLowerCase() === "successful";

  return {
    isPaid,
    latestTransactionStatus: status,
    transactionStatusDesc: desc,
    paidTime: json.paidTime ? String(json.paidTime) : null,
    raw: json,
  };
}

/**
 * Verifies incoming DOKU SNAP webhook signature when DOKU_PUBLIC_KEY is configured.
 * Returns true if verified or if no public key is configured yet (sandbox convenience).
 */
export function verifyDokuWebhookSignature(params: {
  signatureHeader: string | null;
  timestampHeader: string | null;
  rawBody: string;
  endpointPath: string;
  accessToken?: string;
}): boolean {
  const config = getDokuSnapConfig();
  if (!config || !config.publicKeyPem) {
    return true;
  }
  if (!params.signatureHeader || !params.timestampHeader) {
    return false;
  }

  try {
    // SNAP asymmetric webhook format: SHA256withRSA(DOKU_PUBLIC_KEY)
    const bodyHash = crypto
      .createHash("sha256")
      .update(params.rawBody, "utf8")
      .digest("hex")
      .toLowerCase();

    const candidateStrings = [
      `POST:${params.endpointPath}:${params.accessToken || ""}:${bodyHash}:${params.timestampHeader}`,
      `${config.clientId}|${params.timestampHeader}`,
    ];

    for (const candidate of candidateStrings) {
      const verifier = crypto.createVerify("RSA-SHA256");
      verifier.update(candidate, "utf8");
      if (verifier.verify(config.publicKeyPem, params.signatureHeader, "base64")) {
        return true;
      }
    }

    // Also allow HMAC-SHA512 check if DOKU sends symmetric webhook signature
    const hmacCandidate = buildDokuSymmetricSignature({
      httpMethod: "POST",
      endpointPath: params.endpointPath,
      accessToken: params.accessToken || "",
      minifiedBody: params.rawBody,
      timestamp: params.timestampHeader,
      secretKey: config.secretKey,
    });
    return hmacCandidate === params.signatureHeader;
  } catch {
    return false;
  }
}
