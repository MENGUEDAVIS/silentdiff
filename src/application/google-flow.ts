import { randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { authorizationUrl, exchangeGoogleCode } from "@/adapters/google-oidc";
import { requestAccountMail } from "@/application/account-mail";
import { readCookieFromRequest, SESSION_COOKIE_NAME } from "@/application/auth";
import { authDestination } from "@/application/auth-destination";
import {
  cookieOptions,
  issueUserSession,
  sessionForConfig,
} from "@/application/request-session";
import { hashSingleUseToken } from "@/application/tokens";
import { loadConfig, type AppConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import type { Locale } from "@/i18n/messages";

const LIFETIME = 600;
const randomValue = () => randomBytes(32).toString("base64url");
const randomField = z.string().regex(/^[A-Za-z0-9_-]{43}$/);
const modeSchema = z.enum(["login", "register", "link"]);
const flowSchema = z.object({
  verifier: randomField,
  nonce: randomField,
  locale: z.enum(["en", "fr"]),
  mode: modeSchema,
  next: z.string().max(1024).nullable(),
});
type Flow = z.infer<typeof flowSchema>;

function cookieName(config: AppConfig) {
  return (cookieOptions(config).secure ? "__Host-" : "") + "silentdiff_google";
}

export function clearGoogleFlow(response: NextResponse, config: AppConfig) {
  response.cookies.set(cookieName(config), "", {
    ...cookieOptions(config),
    maxAge: 0,
  });
}

function redirect(config: AppConfig, target: URL, consumed = false) {
  const response = NextResponse.redirect(target, 303);
  response.headers.set("Cache-Control", "no-store");
  response.headers.set("Referrer-Policy", "no-referrer");
  if (consumed) clearGoogleFlow(response, config);
  return response;
}

function failure(
  config: AppConfig,
  locale: Locale,
  error: string,
  flow?: Flow,
) {
  const target = new URL(
    flow?.mode === "link" ? `/${locale}/app?tab=profile` : `/${locale}/login`,
    config.appBaseUrl,
  );
  target.searchParams.set("error", error);
  if (flow?.mode === "register") target.searchParams.set("mode", "register");
  const next = authDestination(flow?.next, locale);
  if (next) target.searchParams.set("next", next);
  if (error === "google_sign_in_again")
    target.searchParams.set("next", `/${locale}/app?tab=profile`);
  return redirect(config, target, Boolean(flow));
}

// The server remembers only the digest. A different state, browser cookie or
// authenticated session cannot consume the original request, even on another replica.
function fingerprint(
  state: string,
  encoded: string,
  session: string | undefined,
) {
  return hashSingleUseToken(JSON.stringify([state, encoded, session ?? null]));
}

export async function startGoogle(request: Request) {
  const config = loadConfig();
  if (request.headers.get("origin") !== config.appBaseUrl) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const form = await request.formData().catch(() => null);
  const locale = form?.get("locale") === "fr" ? "fr" : "en";
  const mode = modeSchema.safeParse(form?.get("mode"));
  if (!config.googleOAuth) return failure(config, locale, "google_unavailable");
  if (!mode.success) return failure(config, locale, "google_invalid");
  const flow: Flow = {
    verifier: randomValue(),
    nonce: randomValue(),
    locale,
    mode: mode.data,
    next:
      mode.data === "link" ? null : authDestination(form?.get("next"), locale),
  };
  const token = readCookieFromRequest(request, SESSION_COOKIE_NAME);
  try {
    const session = await sessionForConfig(token, config);
    const repo = getRuntimePostgresRepository();
    if (flow.mode === "link") {
      if (session?.role !== "user" || !session.sid)
        return failure(config, locale, "google_sign_in_again");
      const user = await repo.findUserById(session.userId);
      if (
        !user?.emailVerified ||
        !user.emailVerifiedAt ||
        user.email !== session.email ||
        user.googleLinked
      )
        return failure(config, locale, "google_account_unavailable", flow);
    } else if (session) {
      return redirect(
        config,
        new URL(
          `/${locale}/${session.role === "instance_admin" ? "admin" : "app"}`,
          config.appBaseUrl,
        ),
      );
    }
    const state = randomValue();
    const encoded = Buffer.from(JSON.stringify(flow)).toString("base64url");
    await repo.google.begin(fingerprint(state, encoded, token), LIFETIME);
    const response = redirect(
      config,
      authorizationUrl(config.googleOAuth, flow, state, locale),
    );
    response.cookies.set(cookieName(config), encoded, {
      ...cookieOptions(config),
      maxAge: LIFETIME,
    });
    return response;
  } catch {
    return failure(config, locale, "google_unavailable", flow);
  }
}

function decodeCookie(encoded: string) {
  if (!encoded || encoded.length > 3400) return null;
  try {
    const raw: unknown = JSON.parse(
      Buffer.from(encoded, "base64url").toString("utf8"),
    );
    return flowSchema.safeParse(raw).data ?? null;
  } catch {
    return null;
  }
}

export async function finishGoogle(request: Request) {
  const config = loadConfig();
  const params = new URL(request.url).searchParams;
  const encoded = readCookieFromRequest(request, cookieName(config)) ?? "";
  const flow = decodeCookie(encoded);
  const locale = flow?.locale ?? "en";
  const state = randomField.safeParse(params.get("state"));
  if (!config.googleOAuth) return failure(config, locale, "google_unavailable");
  if (!flow || !state.success || params.getAll("state").length !== 1)
    return failure(config, locale, "google_invalid");

  const token = readCookieFromRequest(request, SESSION_COOKIE_NAME);
  const repo = getRuntimePostgresRepository();
  try {
    if (!(await repo.google.consume(fingerprint(state.data, encoded, token))))
      return failure(config, locale, "google_invalid");
  } catch {
    return failure(config, locale, "google_unavailable");
  }
  const fail = (code: string) => failure(config, locale, code, flow);
  if (params.has("error"))
    return fail(
      params.get("error") === "access_denied"
        ? "google_cancelled"
        : "google_invalid",
    );
  const code = params.get("code");
  if (
    !code ||
    code.length > 4096 ||
    params.getAll("code").length !== 1 ||
    (params.has("iss") && params.get("iss") !== "https://accounts.google.com")
  )
    return fail("google_invalid");
  try {
    const session = await sessionForConfig(token, config);
    const link =
      flow.mode === "link" && session?.role === "user" && session.sid && token
        ? { userId: session.userId, sessionHash: hashSingleUseToken(token) }
        : undefined;
    if (flow.mode === "link" ? !link : Boolean(session))
      return fail("google_invalid");
    const identity = await exchangeGoogleCode(config.googleOAuth, code, flow);
    const target = new URL(
      link
        ? `/${locale}/app?tab=profile`
        : (authDestination(flow.next, locale) ?? `/${locale}/app`),
      config.appBaseUrl,
    );
    const response = redirect(config, target, true);
    const result = await repo.google.authenticate(
      identity,
      locale,
      link,
      (user, sessions) => issueUserSession(response, config, user, sessions),
    );
    if (!result.ok) return fail(result.error);
    if (result.needsVerification) {
      const delivery = await requestAccountMail(config, {
        userId: result.user.id,
        email: result.user.email,
        purpose: "verify_email",
        locale,
      });
      if (delivery !== "sent") {
        target.searchParams.set("verification", delivery);
        response.headers.set("location", target.href);
      }
    }
    return response;
  } catch {
    // OAuth payloads, claims, codes and database errors can carry personal data.
    return fail("google_failed");
  }
}
