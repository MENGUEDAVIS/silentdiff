import { NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { buildPublicRedirectUrl } from "@/application/http";
import { getUserAuthStore } from "@/application/user-auth-store";
import { loadConfig } from "@/config";

function readCookieFromRequest(request: Request, name: string): string | undefined {
  const header = request.headers.get("cookie");
  if (!header) return undefined;
  for (const part of header.split(";")) {
    const idx = part.indexOf("=");
    if (idx <= 0) continue;
    const key = part.slice(0, idx).trim();
    if (key === name) {
      return decodeURIComponent(part.slice(idx + 1).trim());
    }
  }
  return undefined;
}

const VerifyQuerySchema = z.object({
  token: z.string().trim().min(1),
  locale: z.enum(["en", "fr"]).default("en"),
});

/**
 * Requires an active authenticated `user` session before consuming the
 * single-use `verify_email` token, and ensures the token belongs to the
 * signed-in user (never burns another user's token).
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawLocale = url.searchParams.get("locale");
  const safeLocale = rawLocale === "fr" ? "fr" : "en";

  const parsed = VerifyQuerySchema.safeParse({
    token: url.searchParams.get("token") ?? "",
    locale: safeLocale,
  });

  if (!parsed.success) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${safeLocale}/login?error=invalid_token`),
      303,
    );
  }

  // Must be signed in as a standard user before validating verification
  const rawSession = readCookieFromRequest(request, SESSION_COOKIE_NAME);
  const config = loadConfig();
  const session = verifySessionToken(
    rawSession,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );

  if (!session || session.role !== "user") {
    const resumePath = `/api/auth/verify-email?token=${encodeURIComponent(parsed.data.token)}&locale=${parsed.data.locale}`;
    return NextResponse.redirect(
      buildPublicRedirectUrl(
        `/${parsed.data.locale}/login?info=sign_in_to_verify&next=${encodeURIComponent(resumePath)}`,
      ),
      303,
    );
  }

  const authStore = getUserAuthStore();
  const consumed = await authStore.consumeToken({
    rawToken: parsed.data.token,
    expectedPurpose: "verify_email",
    expectedUserId: session.userId,
  });

  if (!consumed) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${parsed.data.locale}/app?error=invalid_verify_token`),
      303,
    );
  }

  const verifiedUser = await authStore.markUserEmailVerified(consumed.userId);
  if (!verifiedUser) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${parsed.data.locale}/app?error=invalid_verify_token`),
      303,
    );
  }

  return NextResponse.redirect(
    buildPublicRedirectUrl(`/${parsed.data.locale}/app?verified=1`),
    303,
  );
}
