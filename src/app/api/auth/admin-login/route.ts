import { NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/application/auth";
import { buildPublicRedirectUrl } from "@/application/http";
import { authenticateOperator } from "@/application/admin";
import { loadConfig } from "@/config";

const AdminLoginSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
});

/**
 * Authenticates an instance administrator against the dedicated `admins` table.
 * Completely isolated from standard user accounts.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const locale = form?.get("locale") === "fr" ? "fr" : "en";
  const parsed = AdminLoginSchema.safeParse({
    email: String(form?.get("email") ?? ""),
    password: String(form?.get("password") ?? ""),
  });

  if (!parsed.success) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(
        `/${locale}/admin/login?error=invalid_credentials`,
      ),
      303,
    );
  }

  const config = loadConfig();
  const admin = await authenticateOperator(
    config,
    parsed.data.email,
    parsed.data.password,
  );
  if (!admin) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(
        `/${locale}/admin/login?error=invalid_credentials`,
      ),
      303,
    );
  }

  const now = Math.floor(Date.now() / 1000);
  const token = signSessionToken(
    {
      userId: admin.id,
      email: admin.email,
      role: "instance_admin",
      exp: now + 60 * 60 * 12,
    },
    config.sessionSecret,
  );

  const response = NextResponse.redirect(
    buildPublicRedirectUrl(`/${locale}/admin`),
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
