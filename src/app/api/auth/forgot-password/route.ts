import { NextResponse } from "next/server";
import { z } from "zod";
import { requestAccountMail } from "@/application/account-mail";
import { buildPublicRedirectUrl } from "@/application/http";
import { getUserAuthStore } from "@/application/user-auth-store";
import { loadConfig } from "@/config";

const ForgotPasswordSchema = z.object({
  email: z.string().trim().email(),
  locale: z.enum(["en", "fr"]).default("en"),
});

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
    const language = z.object({ locale: z.literal("fr") }).safeParse(rawBody)
      .success
      ? "fr"
      : "en";
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${language}/forgot-password?sent=1`),
      303,
    );
  }

  const { email, locale } = parsed.data;
  const authStore = getUserAuthStore();
  const user = await authStore.findUserByEmail(email);

  if (user) {
    const result = await requestAccountMail(loadConfig(), {
      userId: user.id,
      email: user.email,
      purpose: "reset_password",
      locale,
    });
    if (result === "queued" || result === "unavailable") {
      console.warn("Password recovery mail pending.", { result });
    }
  }

  const genericMessage =
    locale === "fr"
      ? "Si cette adresse correspond à un compte, vous recevrez un lien de réinitialisation."
      : "If this address matches an account, you will receive a password reset link.";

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
