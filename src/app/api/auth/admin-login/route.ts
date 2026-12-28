import { NextResponse } from "next/server";
import { z } from "zod";
import { setSessionCookie } from "@/application/request-session";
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
  const token = await authenticateOperator(
    config,
    parsed.data.email,
    parsed.data.password,
  );
  if (!token) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(
        `/${locale}/admin/login?error=invalid_credentials`,
      ),
      303,
    );
  }

  const response = NextResponse.redirect(
    buildPublicRedirectUrl(`/${locale}/admin`),
    303,
  );
  setSessionCookie(response, config, token);
  return response;
}
