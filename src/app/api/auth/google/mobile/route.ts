import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  GoogleKeysUnavailable,
  verifyGoogleIdToken,
} from "@/adapters/google-oidc";
import { networkHash } from "@/application/network-hash";
import { requestAccountMail } from "@/application/account-mail";
import {
  createUserSession,
  setSessionCookie,
} from "@/application/request-session";
import { hashSingleUseToken } from "@/application/tokens";
import { readBoundedBody } from "@/application/webhook-body";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

const common = {
  mode: z.enum(["register", "login"]),
  locale: z.enum(["en", "fr"]),
};
const input = z.discriminatedUnion("phase", [
  z.object({ ...common, phase: z.literal("start") }).strict(),
  z
    .object({
      ...common,
      phase: z.literal("finish"),
      nonce: z.string().regex(/^[A-Za-z0-9_-]{43}$/),
      idToken: z.string().min(1).max(16384),
    })
    .strict(),
]);

function reply(data: Record<string, unknown>, status = 200) {
  return NextResponse.json(data, {
    status,
    headers: { "Cache-Control": "no-store" },
  });
}
const denied = () => reply({ error: "FORBIDDEN" }, 403);
const invalid = () => reply({ error: "INVALID_REQUEST" }, 400);
const unavailable = () => reply({ error: "UNAVAILABLE" }, 503);

// Discover capability without issuing a challenge, contacting Google, reading
// a session or returning client identifiers. This says nothing about the device.
export const dynamic = "force-dynamic";

export function GET() {
  try {
    const config = loadConfig();
    if (
      config.googleOAuth?.androidClientId &&
      config.appBaseUrl.startsWith("https://")
    )
      return reply({ available: true });
  } catch {
    // Invalid runtime configuration must leave guest and email access reachable.
    return reply({ available: false }, 503);
  }
  return reply({ available: false }, 503);
}

// Credential Manager returns an ID token for the web audience, presented by
// the configured Android client. Never accept a browser session for linking.
export async function POST(request: Request) {
  try {
    const config = loadConfig();
    if (
      request.headers.get("origin") !== config.appBaseUrl ||
      request.headers.get("cookie")
    )
      return denied();
    const google = config.googleOAuth;
    if (!google?.androidClientId || !config.appBaseUrl.startsWith("https://"))
      return unavailable();
    if (
      request.headers
        .get("content-type")
        ?.split(";")[0]
        ?.trim()
        .toLowerCase() !== "application/x-www-form-urlencoded"
    )
      return invalid();
    const raw = await readBoundedBody(request, 20 * 1024);
    if (!raw) return invalid();
    const params = new URLSearchParams(raw.toString("utf8"));
    if (new Set(params.keys()).size !== params.size) return invalid();
    const parsed = input.safeParse(Object.fromEntries(params));
    if (!parsed.success) return invalid();
    const data = parsed.data;
    const { mode, locale } = data;
    const nonce =
      data.phase === "start"
        ? randomBytes(32).toString("base64url")
        : data.nonce;
    const fingerprint = hashSingleUseToken(
      JSON.stringify([
        "android-google-v1",
        google.clientId,
        google.androidClientId,
        mode,
        locale,
        nonce,
      ]),
    );
    const store = getRuntimePostgresRepository().google;
    if (data.phase === "start") {
      const network = networkHash(
        request,
        "google-android:" + config.sessionSecret,
      );
      if (!(await store.beginAndroid(fingerprint, network))) {
        const limited = reply({ error: "RATE_LIMITED" }, 429);
        limited.headers.set("Retry-After", "60");
        return limited;
      }
      return reply({ clientId: google.clientId, nonce });
    }
    if (!(await store.consume(fingerprint))) return denied();
    const identity = await verifyGoogleIdToken(
      data.idToken,
      google.clientId,
      nonce,
      undefined,
      undefined,
      google.androidClientId,
    ).catch((error: unknown) => {
      if (error instanceof GoogleKeysUnavailable) throw error;
      return null;
    });
    if (!identity) return denied();
    let session: string | undefined;
    const result = await store.authenticate(
      identity,
      locale,
      undefined,
      async (user, sessions) => {
        session = await createUserSession(config, user, sessions);
      },
      mode === "register",
    );
    if (!result.ok)
      return result.error === "google_link_required"
        ? reply({ error: "LINK_REQUIRED" }, 409)
        : denied();
    if (!session) return unavailable();
    const verification = result.needsVerification
      ? await requestAccountMail(config, {
          userId: result.user.id,
          email: result.user.email,
          purpose: "verify_email",
          locale,
        })
      : undefined;
    const response = reply({
      ok: true,
      profileId: result.user.id,
      verification,
    });
    setSessionCookie(response, config, session);
    return response;
  } catch {
    // No provider payload, opaque credential or account identifier in logs.
    return unavailable();
  }
}
