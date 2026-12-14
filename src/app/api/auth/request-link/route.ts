import { authDestination } from "@/application/auth-destination";
import { NextResponse } from "next/server";
import { z } from "zod";
import { requestAccountMail } from "@/application/account-mail";
import { SESSION_COOKIE_NAME, signSessionToken } from "@/application/auth";
import { buildPublicRedirectUrl } from "@/application/http";
import { getUserAuthStore } from "@/application/user-auth-store";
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
  const next = authDestination(form?.get("next"), locale);
  const failure = (code: string) => {
    const url = buildPublicRedirectUrl(`/${locale}/login`);
    url.searchParams.set("error", code);
    if (next) url.searchParams.set("next", next);
    if (form?.get("mode") === "register")
      url.searchParams.set("mode", "register");
    return NextResponse.redirect(url, 303);
  };
  const parsed = UserAuthSchema.safeParse({
    email: String(form?.get("email") ?? ""),
    password: String(form?.get("password") ?? ""),
    mode: form?.get("mode") === "register" ? "register" : "login",
    displayName: form?.get("displayName")
      ? String(form.get("displayName"))
      : undefined,
  });

  if (!parsed.success) return failure("invalid_credentials");
  if (parsed.data.mode === "register" && parsed.data.password.length > 128)
    return failure("password_too_long");
  const authStore = getUserAuthStore();
  const result = await authStore.authenticateOrRegister({
    email: parsed.data.email,
    password: parsed.data.password,
    mode: parsed.data.mode,
    displayName: parsed.data.displayName,
    locale,
  });

  if (!result.ok) return failure(result.error.toLowerCase());

  const config = loadConfig();
  const delivery =
    parsed.data.mode === "register"
      ? await requestAccountMail(config, {
          userId: result.user.id,
          email: result.user.email,
          purpose: "verify_email",
          locale,
        })
      : undefined;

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

  const destination = buildPublicRedirectUrl(next ?? `/${locale}/app`);
  if (delivery && delivery !== "sent")
    destination.searchParams.set("verification", delivery);
  const response = NextResponse.redirect(destination, 303);
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    httpOnly: true,
    sameSite: "lax",
    secure: config.nodeEnv === "production",
    path: "/",
    maxAge: 60 * 60 * 12,
  });
  return response;
}
