import { NextResponse } from "next/server";
import { z } from "zod";
import {
  createEmailProvider,
  renderPasswordResetEmail,
} from "@/adapters/email";
import { buildPublicRedirectUrl } from "@/application/http";
import { findUserByEmail } from "@/application/runtime-state";
import { issueToken } from "@/application/tokens";
import { loadConfig } from "@/config";

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email(),
  locale: z.enum(["en", "fr"]).default("en"),
});

const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

function isJsonRequest(request: Request): boolean {
  const contentType = request.headers.get("content-type") ?? "";
  const accept = request.headers.get("accept") ?? "";
  return (
    contentType.includes("application/json") ||
    accept.includes("application/json")
  );
}

async function parsePayload(request: Request): Promise<unknown> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    return request.json().catch(() => null);
  }
  const form = await request.formData().catch(() => null);
  if (!form) return null;
  return {
    email: String(form.get("email") ?? ""),
    locale: form.get("locale") === "fr" ? "fr" : "en",
  };
}

/**
 * Requests a single-use password reset link for a standard user account.
 * Never reveals whether an email address is registered (generic confirmation always).
 */
export async function POST(request: Request) {
  const wantsJson = isJsonRequest(request);
  const rawBody = await parsePayload(request);
  const parsed = ForgotPasswordSchema.safeParse(rawBody);

  if (!parsed.success) {
    if (wantsJson) {
      return NextResponse.json(
        { ok: false, error: "INVALID_EMAIL" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.redirect(
      buildPublicRedirectUrl("/en/forgot-password?sent=1"),
      303,
    );
  }

  const { email, locale } = parsed.data;
  const user = findUserByEmail(email);

  if (user) {
    const config = loadConfig();
    const { rawToken, tokenHash } = issueToken({
      purpose: "reset_password",
      userId: user.id,
      email: user.email,
      ttlMs: RESET_TOKEN_TTL_MS,
    });
    const { rawToken: unsubscribeToken } = issueToken({
      purpose: "unsubscribe",
      userId: user.id,
      email: user.email,
      ttlMs: 30 * 24 * 60 * 60 * 1000,
    });

    const resetUrl = `${config.appBaseUrl}/${locale}/reset-password?token=${encodeURIComponent(rawToken)}`;
    const unsubscribeUrl = `${config.appBaseUrl}/api/unsubscribe?token=${encodeURIComponent(unsubscribeToken)}&locale=${locale}`;

    const message = renderPasswordResetEmail({
      notificationKey: `reset:${tokenHash}`,
      to: user.email,
      locale,
      resetUrl,
      expiresMinutes: 60,
      unsubscribeUrl,
    });

    const provider = createEmailProvider({
      emailProvider: config.emailProvider,
      resendApiKey: config.resendApiKey,
      emailFrom: config.emailFrom,
    });
    await provider.send(message);
  }

  const genericMessage =
    locale === "fr"
      ? "Si un compte existe pour cette adresse email, un lien de réinitialisation vient d'être envoyé."
      : "If an account exists for that email address, a password reset link has been sent.";

  if (wantsJson) {
    return NextResponse.json(
      { ok: true, message: genericMessage },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.redirect(
    buildPublicRedirectUrl(`/${locale}/forgot-password?sent=1`),
    303,
  );
}
