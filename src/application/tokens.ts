import { createHash, createHmac, randomBytes } from "node:crypto";

export type SingleUseTokenPurpose =
  "verify_email" | "reset_password" | "unsubscribe";

export interface GeneratedSingleUseToken {
  readonly rawToken: string;
  readonly tokenHash: string;
}

export interface IssuedSingleUseToken extends GeneratedSingleUseToken {
  readonly expiresAt: string;
}

export interface ConsumedSingleUseToken {
  readonly userId: string;
  readonly email: string;
  readonly purpose: SingleUseTokenPurpose;
}

interface StoredSingleUseToken {
  readonly tokenHash: string;
  readonly purpose: SingleUseTokenPurpose;
  readonly userId: string;
  readonly email: string;
  readonly expiresAtMs: number;
  consumedAtMs: number | null;
}

declare global {
  var __silentdiffTokenStoreV1: Map<string, StoredSingleUseToken> | undefined;
}

function getTokenStore(): Map<string, StoredSingleUseToken> {
  if (!globalThis.__silentdiffTokenStoreV1) {
    globalThis.__silentdiffTokenStoreV1 = new Map<
      string,
      StoredSingleUseToken
    >();
  }
  return globalThis.__silentdiffTokenStoreV1;
}

/**
 * Computes the canonical SHA-256 hex digest of a raw single-use token.
 */
export function hashSingleUseToken(rawToken: string): string {
  return createHash("sha256").update(rawToken, "utf8").digest("hex");
}

// Repeat the same message after a crash without storing the raw link in PostgreSQL.
export function deliveryToken(
  secret: string,
  purpose: SingleUseTokenPurpose,
  id: string,
) {
  return createHmac("sha256", secret)
    .update(`${purpose}:${id}`)
    .digest("base64url");
}

/**
 * Generates a cryptographically random 32-byte base64url token and its SHA-256 hex digest.
 * Only the digest should ever be persisted; the raw token is sent once to the recipient.
 */
export function generateSingleUseToken(): GeneratedSingleUseToken {
  const rawToken = randomBytes(32).toString("base64url");
  const tokenHash = hashSingleUseToken(rawToken);
  return { rawToken, tokenHash };
}

/**
 * Issues a single-use token bound to a specific purpose and user with strict UTC expiration.
 */
export function issueToken(params: {
  readonly purpose: SingleUseTokenPurpose;
  readonly userId: string;
  readonly email: string;
  readonly ttlMs: number;
  readonly nowMs?: number;
}): IssuedSingleUseToken {
  if (!Number.isFinite(params.ttlMs) || params.ttlMs <= 0) {
    throw new Error(
      "Token TTL must be a positive finite duration in milliseconds.",
    );
  }

  const now = params.nowMs ?? Date.now();
  const expiresAtMs = now + params.ttlMs;
  const { rawToken, tokenHash } = generateSingleUseToken();
  const store = getTokenStore();

  // Opportunistically prune expired entries to bound memory usage.
  for (const [key, entry] of store.entries()) {
    if (entry.expiresAtMs <= now || entry.consumedAtMs !== null) {
      store.delete(key);
    }
  }

  store.set(tokenHash, {
    tokenHash,
    purpose: params.purpose,
    userId: params.userId,
    email: params.email.trim().toLowerCase(),
    expiresAtMs,
    consumedAtMs: null,
  });

  return {
    rawToken,
    tokenHash,
    expiresAt: new Date(expiresAtMs).toISOString(),
  };
}

/**
 * Atomically consumes a single-use token if it exists, matches the expected purpose,
 * has not been consumed previously, and is strictly before its UTC expiration timestamp.
 */
export function consumeToken(params: {
  readonly rawToken: string;
  readonly expectedPurpose: SingleUseTokenPurpose;
  readonly expectedUserId?: string;
  readonly nowMs?: number;
}): ConsumedSingleUseToken | null {
  const trimmed = params.rawToken.trim();
  if (trimmed.length === 0) {
    return null;
  }

  const store = getTokenStore();
  const tokenHash = hashSingleUseToken(trimmed);
  const record = store.get(tokenHash);
  if (!record) {
    return null;
  }

  const now = params.nowMs ?? Date.now();
  if (record.purpose !== params.expectedPurpose) {
    return null;
  }
  if (params.expectedUserId && record.userId !== params.expectedUserId) {
    return null;
  }
  if (record.consumedAtMs !== null) {
    store.delete(tokenHash);
    return null;
  }
  if (now >= record.expiresAtMs) {
    store.delete(tokenHash);
    return null;
  }

  record.consumedAtMs = now;
  store.delete(tokenHash);

  return {
    userId: record.userId,
    email: record.email,
    purpose: record.purpose,
  };
}

export function expireRecoveryLinks(userId: string) {
  const tokens = getTokenStore();
  for (const [hash, entry] of tokens) {
    if (entry.userId === userId && entry.purpose !== "unsubscribe")
      tokens.delete(hash);
  }
}

/** Clears all in-memory tokens for test isolation. */
export function resetTokenStore(): void {
  getTokenStore().clear();
}
