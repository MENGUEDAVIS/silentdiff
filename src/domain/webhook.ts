import { createHmac, timingSafeEqual } from "node:crypto";

export const DEFAULT_WEBHOOK_TOLERANCE_SECONDS = 300;

export interface WebhookVerificationResult {
  readonly valid: boolean;
  readonly reason?:
    | "MISSING_SECRET"
    | "MALFORMED_HEADER"
    | "TIMESTAMP_OUT_OF_WINDOW"
    | "DIGEST_MISMATCH";
  readonly timestampSeconds?: number;
}

/**
 * Verifies Context.dev webhook signature over raw request bytes before JSON parsing.
 * Header format: X-Context-Signature: t=<unix_seconds>,v1=<64_hex_chars>
 * Signed message: `${t}.${rawBody}` keyed with full signing secret (including `whsec_` prefix).
 */
export function verifyContextWebhookSignature(params: {
  readonly rawBody: Buffer;
  readonly signatureHeader: string;
  readonly secret: string;
  readonly nowSeconds: number;
  readonly toleranceSeconds?: number;
}): WebhookVerificationResult {
  const {
    rawBody,
    signatureHeader,
    secret,
    nowSeconds,
    toleranceSeconds = DEFAULT_WEBHOOK_TOLERANCE_SECONDS,
  } = params;

  if (!secret || !Buffer.isBuffer(rawBody)) {
    return { valid: false, reason: "MISSING_SECRET" };
  }

  const parts: Record<string, string> = Object.create(null);
  for (const segment of signatureHeader.split(",")) {
    const pair = segment.trim().split("=");
    if (pair.length !== 2) {
      return { valid: false, reason: "MALFORMED_HEADER" };
    }
    const key = pair[0];
    const value = pair[1];
    if (!key || !value || Object.hasOwn(parts, key)) {
      return { valid: false, reason: "MALFORMED_HEADER" };
    }
    parts[key] = value;
  }

  const tRaw = parts.t ?? "";
  const v1Raw = parts.v1 ?? "";
  if (!/^[0-9]{1,12}$/.test(tRaw) || !/^[a-f0-9]{64}$/i.test(v1Raw)) {
    return { valid: false, reason: "MALFORMED_HEADER" };
  }

  const timestampSeconds = Number(tRaw);
  if (Math.abs(nowSeconds - timestampSeconds) > toleranceSeconds) {
    return {
      valid: false,
      reason: "TIMESTAMP_OUT_OF_WINDOW",
      timestampSeconds,
    };
  }

  const expected = createHmac("sha256", secret)
    .update(`${tRaw}.`)
    .update(rawBody)
    .digest();
  const actual = Buffer.from(v1Raw, "hex");

  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) {
    return { valid: false, reason: "DIGEST_MISMATCH", timestampSeconds };
  }

  return { valid: true, timestampSeconds };
}
