import {
  createCipheriv,
  createDecipheriv,
  createHash,
  randomBytes,
} from "node:crypto";

const VERSION = "v1";
const ALGORITHM = "aes-256-gcm";

function deriveKey(secret: string): Buffer {
  if (!secret.trim()) {
    throw new Error("A non-empty application secret is required.");
  }
  return createHash("sha256")
    .update("silentdiff:context-monitor-webhook-secret:v1\0")
    .update(secret)
    .digest();
}

export function encryptMonitorWebhookSecret(
  webhookSecret: string,
  applicationSecret: string,
  watchToken: string,
): string {
  if (!webhookSecret.trim() || !watchToken.trim()) {
    throw new Error("Webhook secret and watch token are required.");
  }
  const iv = randomBytes(12);
  const cipher = createCipheriv(ALGORITHM, deriveKey(applicationSecret), iv);
  cipher.setAAD(Buffer.from(watchToken, "utf8"));
  const ciphertext = Buffer.concat([
    cipher.update(webhookSecret, "utf8"),
    cipher.final(),
  ]);
  return [
    VERSION,
    iv.toString("base64url"),
    cipher.getAuthTag().toString("base64url"),
    ciphertext.toString("base64url"),
  ].join(".");
}

export function decryptMonitorWebhookSecret(
  encrypted: string,
  applicationSecret: string,
  watchToken: string,
): string {
  const [version, ivText, tagText, ciphertextText, extra] =
    encrypted.split(".");
  if (
    version !== VERSION ||
    !ivText ||
    !tagText ||
    !ciphertextText ||
    extra !== undefined
  ) {
    throw new Error("Stored Context.dev webhook secret has an invalid format.");
  }
  const decipher = createDecipheriv(
    ALGORITHM,
    deriveKey(applicationSecret),
    Buffer.from(ivText, "base64url"),
  );
  decipher.setAAD(Buffer.from(watchToken, "utf8"));
  decipher.setAuthTag(Buffer.from(tagText, "base64url"));
  return Buffer.concat([
    decipher.update(Buffer.from(ciphertextText, "base64url")),
    decipher.final(),
  ]).toString("utf8");
}
