import { NextResponse } from "next/server";
import { z } from "zod";
import { createEmailProvider } from "@/adapters/email";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/application/auth";
import { authenticateOrRegisterUser } from "@/application/runtime-state";
import { issueToken } from "@/application/tokens";
import { loadConfig } from "@/config";

const UserAuthSchema = z.object({
  email: z.string().trim().email(),
  password: z.string().min(1),
  mode: z.enum(["login", "register"]).default("login"),
  displayName: z.string().trim().max(80).optional(),
});

/**
 * Standard user authentication & registration against the dedicated `users` table.
 * Strictly isolated from the `admins` table.
 */
export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const locale = form?.get("locale") === "fr" ? "fr" : "en";
  const parsed = UserAuthSchema.safeParse({
    email: String(form?.get("email") ?? ""),
    password: String(form?.get("password") ?? ""),
    mode: form?.get("mode") === "register" ? "register" : "login",
    displayName: form?.get("displayName") ? String(form.get("displayName")) : undefined,
  });

  if (!parsed.success) {
    return NextResponse.redirect(
      new URL(`/${locale}/login?error=invalid_credentials`, request.url),
      303,
    );
  }

  const result = authenticateOrRegisterUser({
    email: parsed.data.email,
    password: parsed.data.password,
    mode: parsed.data.mode,
    displayName: parsed.data.displayName,
    locale,
  });

  if (!result.ok) {
    const code = result.error.toLowerCase();
    return NextResponse.redirect(
      new URL(`/${locale}/login?error=${encodeURIComponent(code)}`, request.url),
      303,
    );
  }

  const config = loadConfig();
  if (parsed.data.mode === "register") {
    const verification = issueToken({
      userId: result.user.id,
      email: result.user.email,
      purpose: "verify_email",
      ttlMs: 24 * 60 * 60 * 1000,
    });
    const unsubToken = issueToken({
      userId: result.user.id,
      email: result.user.email,
      purpose: "unsubscribe",
      ttlMs: 365 * 24 * 60 * 60 * 1000,
    });
    const verifyUrl = `${config.appBaseUrl}/api/auth/verify-email?token=${encodeURIComponent(verification.rawToken)}&locale=${locale}`;
    const unsubscribeUrl = `${config.appBaseUrl}/api/unsubscribe?token=${encodeURIComponent(unsubToken.rawToken)}&locale=${locale}`;
    const emailProvider = createEmailProvider(config);
    await emailProvider
      .send({
        notificationKey: `verify_email:${result.user.id}:${verification.tokenHash.slice(0, 12)}`,
        locale,
        unsubscribeUrl,
        to: result.user.email,
        subject:
          locale === "fr"
            ? "SilentDiff : confirmez votre adresse email"
            : "SilentDiff: verify your email address",
        html:
          locale === "fr"
            ? `<p>Bienvenue sur SilentDiff.</p><p><a href="${verifyUrl}">Confirmer mon adresse email</a> (lien valable 24 heures).</p>`
            : `<p>Welcome to SilentDiff.</p><p><a href="${verifyUrl}">Verify my email address</a> (valid for 24 hours).</p>`,
        text:
          locale === "fr"
            ? `Bienvenue sur SilentDiff. Confirmez votre email : ${verifyUrl}`
            : `Welcome to SilentDiff. Verify your email: ${verifyUrl}`,
      })
      .catch(() => {
        // Non-fatal in local dev if mail provider is unreachable
      });
  }

  const now = Math.floor(Date.now() / 1000);
  const token = signSessionToken(
    {
      userId: result.user.id,
      email: result.user.email,
      role: "user",
      exp: now + 60 * 60 * 12,
    },
    config.sessionSecret,
  );

  const response = NextResponse.redirect(new URL(`/${locale}/app`, request.url), 303);
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.nodeEnv === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
