import { timingSafeEqual } from "node:crypto";
import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { OAUTH_PKCE_COOKIE, SESSION_COOKIE_NAME, signSessionToken } from "@/application/auth";
import { buildPublicRedirectUrl } from "@/application/http";
import { getUserAuthStore } from "@/application/user-auth-store";
import { loadConfig } from "@/config";

const PkceCookieSchema = z.object({
  state: z.string().min(1),
  codeVerifier: z.string().min(1),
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
    email_verified: z.boolean().optional(),
  }),
});

export async function GET(request: Request) {
  const url = new URL(request.url);
  const oauthError = url.searchParams.get("error");
  const code = url.searchParams.get("code") ?? "";
  const returnedState = url.searchParams.get("state") ?? "";
  const cookieStore = await cookies();
  const rawPkce = cookieStore.get(OAUTH_PKCE_COOKIE)?.value;

  if (oauthError) {
    return NextResponse.redirect(buildPublicRedirectUrl("/en/login?error=oauth_denied"), 303);
  }

  if (!code || !returnedState || !rawPkce) {
    return NextResponse.redirect(buildPublicRedirectUrl("/en/login?error=oauth_invalid"), 303);
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawPkce);
  } catch {
    return NextResponse.redirect(buildPublicRedirectUrl("/en/login?error=oauth_invalid"), 303);
  }

  const pkceResult = PkceCookieSchema.safeParse(parsedJson);
  if (!pkceResult.success) {
    return NextResponse.redirect(buildPublicRedirectUrl("/en/login?error=oauth_invalid"), 303);
  }
  const pkce = pkceResult.data;

  const locale = pkce.locale;
  const a = Buffer.from(pkce.state, "utf8");
  const b = Buffer.from(returnedState, "utf8");
  if (a.length !== b.length || !timingSafeEqual(a, b)) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${locale}/login?error=oauth_state_mismatch`),
      303,
    );
  }

  const config = loadConfig();
  if (!config.contextOAuthClientId) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${locale}/login?error=context_oauth_not_configured`),
      303,
    );
  }

  let tokenRes: Response;
  try {
    tokenRes = await fetch("https://www.context.dev/oauth2/token", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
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
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${locale}/login?error=oauth_token_exchange_failed`),
      303,
    );
  }

  if (!tokenRes.ok) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${locale}/login?error=oauth_token_exchange_failed`),
      303,
    );
  }

  const parsed = TokenResponseSchema.safeParse(await tokenRes.json());
  if (!parsed.success) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${locale}/login?error=oauth_invalid_profile`),
      303,
    );
  }

  let userId = `ctx_${parsed.data.user.id}`;
  if (!config.demoMode) {
    const user = await getUserAuthStore().findOrCreateOAuthUser({
      email: parsed.data.user.email,
      displayName: parsed.data.user.email.split("@")[0] ?? "User",
      emailVerified: parsed.data.user.email_verified ?? false,
      locale,
    });
    if (!user) {
      return NextResponse.redirect(
        buildPublicRedirectUrl(`/${locale}/login?error=signups_disabled`),
        303,
      );
    }
    userId = user.id;
  }

  const now = Math.floor(Date.now() / 1000);
  const sessionToken = signSessionToken(
    {
      userId,
      email: parsed.data.user.email.toLowerCase(),
      role: "user",
      exp: now + 60 * 60 * 12,
    },
    config.sessionSecret,
  );

  const response = NextResponse.redirect(buildPublicRedirectUrl(`/${locale}/app`), 303);
  response.cookies.set(OAUTH_PKCE_COOKIE, "", { path: "/api/auth/context/callback", maxAge: 0 });
  response.cookies.set(SESSION_COOKIE_NAME, sessionToken, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.nodeEnv === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
