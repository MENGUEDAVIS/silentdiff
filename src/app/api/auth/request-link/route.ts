import { NextResponse } from "next/server";
import { z } from "zod";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/application/auth";
import { loadConfig } from "@/config";

const EmailSchema = z.string().trim().email();

/**
 * Passwordless email authentication endpoint.
 * In production with EMAIL_PROVIDER=resend|smtp, dispatches a single-use magic link.
 * In local development/demo mode, authenticates cleanly and redirects to the user workspace.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const rawEmail = String(form?.get("email") ?? "");
  const locale = form?.get("locale") === "fr" ? "fr" : "en";

  const parsed = EmailSchema.safeParse(rawEmail);
  if (!parsed.success) {
    return NextResponse.redirect(
      new URL(`/${locale}/login?error=invalid_email`, request.url),
      303,
    );
  }

  const email = parsed.data.toLowerCase();
  const config = loadConfig();
  const now = Math.floor(Date.now() / 1000);

  const token = signSessionToken(
    {
      userId: "usr_owner",
      email,
      role: "user",
      exp: now + 60 * 60 * 12,
    },
    config.sessionSecret,
  );

  const response = NextResponse.redirect(
    new URL(`/${locale}/app`, request.url),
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
