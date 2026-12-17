import { timingSafeEqual } from "node:crypto";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/application/auth";
import { buildPublicRedirectUrl } from "@/application/http";
import { authDestination } from "@/application/auth-destination";
import { loadConfig } from "@/config";

export async function POST(request: Request) {
  const config = loadConfig();
  if (!config.demoMode)
    return NextResponse.json({ error: "DEMO_LOGIN_DISABLED" }, { status: 403 });
  const form = await request.formData().catch(() => null);
  const rawLocale = form?.get("locale");
  const rawRole = form?.get("role");
  const rawAdminKey = String(form?.get("adminKey") ?? "");
  const locale = rawLocale === "fr" ? "fr" : "en";
  const isAdmin = rawRole === "instance_admin";

  if (isAdmin) {
    const expected = Buffer.from(config.adminAccessKey, "utf8");
    const provided = Buffer.from(rawAdminKey, "utf8");
    if (
      expected.length !== provided.length ||
      !timingSafeEqual(expected, provided)
    ) {
      return NextResponse.redirect(
        buildPublicRedirectUrl(`/${locale}/admin/login?error=invalid_key`),
        303,
      );
    }
  }

  const now = Math.floor(Date.now() / 1000);
  const token = signSessionToken(
    {
      userId: isAdmin ? "adm_primary" : "usr_local_1",
      email: isAdmin ? "admin@silentdiff.local" : "user@silentdiff.local",
      role: isAdmin ? "instance_admin" : "user",
      exp: now + 60 * 60 * 12,
    },
    config.sessionSecret,
  );

  const destination = isAdmin
    ? `/${locale}/admin`
    : (authDestination(form?.get("next"), locale) ?? `/${locale}/app`);
  const response = NextResponse.redirect(
    buildPublicRedirectUrl(destination),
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
