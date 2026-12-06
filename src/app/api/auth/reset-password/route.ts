import { NextResponse } from "next/server";
import { z } from "zod";
import { buildPublicRedirectUrl } from "@/application/http";
import { resetUserPasswordById } from "@/application/runtime-state";
import { consumeToken } from "@/application/tokens";

const ResetPasswordSchema = z.object({
  token: z.string().trim().min(1),
  password: z.string().min(8).max(128),
  confirmPassword: z.string().optional(),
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

async function parsePayload(request: Request): Promise<{
  token: string;
  password: string;
  confirmPassword?: string;
  locale: "en" | "fr";
}> {
  const contentType = request.headers.get("content-type") ?? "";
  if (contentType.includes("application/json")) {
    const json: unknown = await request.json().catch(() => ({}));
    if (typeof json === "object" && json !== null) {
      const rec = json as Record<string, unknown>;
      return {
        token: typeof rec.token === "string" ? rec.token : "",
        password: typeof rec.password === "string" ? rec.password : "",
        confirmPassword:
          typeof rec.confirmPassword === "string"
            ? rec.confirmPassword
            : undefined,
        locale: rec.locale === "fr" ? "fr" : "en",
      };
    }
    return { token: "", password: "", locale: "en" };
  }

  const form = await request.formData().catch(() => null);
  const confirmRaw = form?.get("confirmPassword");
  return {
    token: String(form?.get("token") ?? ""),
    password: String(form?.get("password") ?? ""),
    confirmPassword:
      typeof confirmRaw === "string" && confirmRaw.length > 0
        ? confirmRaw
        : undefined,
    locale: form?.get("locale") === "fr" ? "fr" : "en",
  };
}

/**
 * Validates a single-use `reset_password` token and updates the password
 * in the `users` table ONLY (never touches `admins`).
 */
export async function POST(request: Request) {
  const wantsJson = isJsonRequest(request);
  const raw = await parsePayload(request);
  const locale = raw.locale;

  if (raw.password.length < 8) {
    if (wantsJson) {
      return NextResponse.json(
        { ok: false, error: "PASSWORD_TOO_SHORT" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.redirect(
      buildPublicRedirectUrl(
        `/${locale}/reset-password?token=${encodeURIComponent(raw.token)}&error=password_too_short`,
      ),
      303,
    );
  }

  if (
    raw.confirmPassword !== undefined &&
    raw.confirmPassword !== raw.password
  ) {
    if (wantsJson) {
      return NextResponse.json(
        { ok: false, error: "PASSWORD_MISMATCH" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.redirect(
      buildPublicRedirectUrl(
        `/${locale}/reset-password?token=${encodeURIComponent(raw.token)}&error=password_mismatch`,
      ),
      303,
    );
  }

  const parsed = ResetPasswordSchema.safeParse(raw);
  if (!parsed.success) {
    if (wantsJson) {
      return NextResponse.json(
        { ok: false, error: "INVALID_TOKEN" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${locale}/reset-password?error=invalid_token`),
      303,
    );
  }

  const consumed = consumeToken({
    rawToken: parsed.data.token,
    expectedPurpose: "reset_password",
  });

  if (!consumed) {
    if (wantsJson) {
      return NextResponse.json(
        { ok: false, error: "INVALID_TOKEN" },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${locale}/reset-password?error=invalid_token`),
      303,
    );
  }

  const updated = resetUserPasswordById(consumed.userId, parsed.data.password);
  if (!updated.ok) {
    if (wantsJson) {
      return NextResponse.json(
        { ok: false, error: updated.error },
        { status: 400, headers: { "Cache-Control": "no-store" } },
      );
    }
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${locale}/reset-password?error=invalid_token`),
      303,
    );
  }

  if (wantsJson) {
    return NextResponse.json(
      { ok: true },
      { status: 200, headers: { "Cache-Control": "no-store" } },
    );
  }

  return NextResponse.redirect(
    buildPublicRedirectUrl(`/${locale}/login?reset=1`),
    303,
  );
}
