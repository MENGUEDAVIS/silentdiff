import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  OAUTH_PKCE_COOKIE,
  SESSION_COOKIE_NAME,
  signSessionToken,
} from "@/application/auth";
import { buildPublicRedirectUrl } from "@/application/http";
import { authDestination } from "@/application/auth-destination";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { loadConfig } from "@/config";

const PkceCookieSchema = z.object({
  state: z.string().min(1),
  codeVerifier: z.string().min(1),
  next: z.string().optional(),
  locale: z.enum(["en", "fr"]).default("en"),
});

const TokenResponseSchema = z.object({
  access_token: z.string().min(1),
  token_type: z.string(),
  expires_in: z.number().optional(),
  scope: z.string().optional(),
  user: z.object({
    id: z.string().min(1),
    email: z.string().email(),
    email_verified: z.literal(true),
  }),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code") ?? "";
  const returnedState = url.searchParams.get("state") ?? "";
  const cookieStore = await cookies();
  const rawPkce = cookieStore.get(OAUTH_PKCE_COOKIE)?.value;

  if (!rawPkce)
    return NextResponse.redirect(
      buildPublicRedirectUrl("/en/login?error=oauth_invalid"),
      303,
    );

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawPkce);
  } catch {
    return NextResponse.redirect(
      buildPublicRedirectUrl("/en/login?error=oauth_invalid"),
      303,
    );
  }

  const pkceResult = PkceCookieSchema.safeParse(parsedJson);
  if (!pkceResult.success) {
    return NextResponse.redirect(
      buildPublicRedirectUrl("/en/login?error=oauth_invalid"),
      303,
    );
  }
  const pkce = pkceResult.data;

  const locale = pkce.locale;
  const next = authDestination(pkce.next, locale);
  function failure(error: string) {
    const target = buildPublicRedirectUrl(`/${locale}/login`);
    target.searchParams.set("error", error);
    if (next) target.searchParams.set("next", next);
    return NextResponse.redirect(target, 303);
  }
  if (oauthError) return failure("oauth_denied");
  if (!code || !returnedState) return failure("oauth_invalid");
  const a = Buffer.from(pkce.state, "utf8");
  const b = Buffer.from(returnedState, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b))
    return failure("oauth_state_mismatch");
  const config = loadConfig();
  if (
    config.demoMode ||
    !config.contextOAuthClientId ||
    !config.contextOAuthClientSecret
  )
    return failure("context_oauth_not_configured");
  let tokenRes: Response;
  try {
    tokenRes = await fetch("https://www.context.dev/oauth2/token", {
      method: "POST",
      redirect: "error",
      signal: AbortSignal.timeout(10000),
      headers: {
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        grant_type: "authorization_code",
        client_id: config.contextOAuthClientId,
        client_secret: config.contextOAuthClientSecret,
        code,
        code_verifier: pkce.codeVerifier,
        redirect_uri: `${config.appBaseUrl}/api/auth/context/callback`,
      }),
    });
  } catch {
    return failure("oauth_token_exchange_failed");
  }
  if (!tokenRes.ok) return failure("oauth_token_exchange_failed");
  const parsed = TokenResponseSchema.safeParse(
    await tokenRes.json().catch(() => null),
  );
  if (!parsed.success) return failure("oauth_invalid_profile");
  const email = parsed.data.user.email.toLowerCase();
  const user = await getRuntimePostgresRepository().authenticateContextUser({
    subject: parsed.data.user.id,
    email,
    displayName: (email.split("@")[0] ?? "User").slice(0, 120),
    locale,
  });
  if (!user) return failure("oauth_account_unavailable");
  const now = Math.floor(Date.now() / 1000);
  const sessionToken = signSessionToken(
    {
      userId: user.id,
      email: user.email,
      role: "user",
      exp: now + 60 * 60 * 12,
    },
    config.sessionSecret,
  );

  const response = NextResponse.redirect(
    buildPublicRedirectUrl(next ?? `/${locale}/app`),
    303,
  );
  response.cookies.set(OAUTH_PKCE_COOKIE, "", {
    path: "/api/auth/context/callback",
    maxAge: 0,
  });
  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.nodeEnv === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
