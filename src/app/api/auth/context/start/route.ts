import { createHash, randomBytes } from "node:crypto";
import { NextResponse } from "next/server";
import { OAUTH_PKCE_COOKIE } from "@/application/auth";
import { buildPublicRedirectUrl } from "@/application/http";
import { loadConfig } from "@/config";

/**
 * Initiates official Context.dev OAuth 2.0 Authorization Code + PKCE (S256) flow.
 * Allows users to sign in and authorize SilentDiff to use their Context.dev workspace
 * without ever manually creating or pasting an API key.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const locale = url.searchParams.get("locale") === "fr" ? "fr" : "en";
  const config = loadConfig();

  if (!config.contextOAuthClientId) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${locale}/login?error=context_oauth_not_configured`),
      303,
    );
  }

  const state = randomBytes(24).toString("base64url");
  const codeVerifier = randomBytes(32).toString("base64url");
  const codeChallenge = createHash("sha256")
    .update(codeVerifier, "utf8")
    .digest("base64url");

  const redirectUri = `${config.appBaseUrl}/api/auth/context/callback`;
  const authorize = new URL("https://www.context.dev/oauth2/authorize");
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("client_id", config.contextOAuthClientId);
  authorize.searchParams.set("redirect_uri", redirectUri);
  authorize.searchParams.set("code_challenge", codeChallenge);
  authorize.searchParams.set("code_challenge_method", "S256");
  authorize.searchParams.set("scope", "profile monitors:read monitors:write");
  authorize.searchParams.set("state", state);

  const response = NextResponse.redirect(authorize.toString(), 302);
  response.cookies.set(
    OAUTH_PKCE_COOKIE,
    JSON.stringify({ state, codeVerifier, locale }),
    {
      httpOnly: true,
      sameSite: "lax",
      secure: config.nodeEnv === "production",
      path: "/api/auth/context/callback",
      maxAge: 600,
    },
  );
  return response;
}
