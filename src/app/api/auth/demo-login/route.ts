import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/application/auth";
import { loadConfig } from "@/config";

/**
 * Local demo-mode sign-in helper.
 * Strictly disabled (403) when SILENTDIFF_DEMO_MODE is false.
 */
export async function POST(request: Request) {
  const config = loadConfig();
  if (!config.demoMode) {
    return NextResponse.json(
      { error: "DEMO_LOGIN_DISABLED" },
      { status: 403 },
    );
  }

  const form = await request.formData().catch(() => null);
  const rawLocale = form?.get("locale");
  const rawRole = form?.get("role");
  const locale = rawLocale === "fr" ? "fr" : "en";
  const isAdmin = rawRole === "instance_admin";

  const now = Math.floor(Date.now() / 1000);
  const token = signSessionToken(
    {
      userId: isAdmin ? "usr_demo_admin" : "usr_demo_owner",
      email: isAdmin ? "admin@silentdiff.local" : "demo-user@silentdiff.local",
      role: isAdmin ? "instance_admin" : "user",
      exp: now + 60 * 60 * 12,
    },
    config.sessionSecret,
  );

  const destination = isAdmin ? `/${locale}/admin` : `/${locale}/app`;
  const response = NextResponse.redirect(
    new URL(destination, request.url),
    303,
  );
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.nodeEnv === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
