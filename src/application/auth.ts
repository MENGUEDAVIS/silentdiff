import { createHmac, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE_NAME = "silentdiff_session";
export const OAUTH_PKCE_COOKIE = "silentdiff_ctx_oauth";
export const CONTEXT_CALLBACK_PATH = "/api/auth/context/callback";

export interface AuthenticatedSession {
  readonly sid?: string;
  readonly userId: string;
  readonly email: string;
  readonly role?: "user" | "instance_admin";
  readonly exp: number;
}

/**
 * Signs a compact session token using HMAC-SHA256.
 */
export function signSessionToken(
  session: AuthenticatedSession,
  secret: string,
): string {
  const payload = Buffer.from(JSON.stringify(session), "utf8").toString(
    "base64url",
  );
  const sig = createHmac("sha256", secret).update(payload).digest("base64url");
  return `${payload}.${sig}`;
}

export function verifySessionToken(
  token: string | undefined,
  secret: string,
  nowSeconds: number,
): AuthenticatedSession | null {
  if (!token || !secret) return null;
  const parts = token.split(".");
  if (parts.length !== 2) return null;
  const payload = parts[0];
  const providedSig = parts[1];
  if (!payload || !providedSig) return null;

  const expectedSig = createHmac("sha256", secret)
    .update(payload)
    .digest("base64url");

  const a = Buffer.from(providedSig, "utf8");
  const b = Buffer.from(expectedSig, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return null;
  }

  try {
    const parsed: unknown = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    );
    if (
      typeof parsed !== "object" ||
      parsed === null ||
      typeof (parsed as Record<string, unknown>).userId !== "string" ||
      typeof (parsed as Record<string, unknown>).email !== "string" ||
      typeof (parsed as Record<string, unknown>).exp !== "number"
    ) {
      return null;
    }
    const candidate = parsed as AuthenticatedSession;
    if (candidate.exp <= nowSeconds) {
      return null;
    }
    return candidate;
  } catch {
    return null;
  }
}

export function readCookieFromRequest(
  request: Request,
  name: string,
): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      try {
        return decodeURIComponent(part.slice(idx + 1).trim());
      } catch {
        return undefined;
      }
    }
  }
  return undefined;
}
