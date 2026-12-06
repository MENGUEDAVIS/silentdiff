import { NextResponse } from "next/server";
import { z } from "zod";
import { buildPublicRedirectUrl } from "@/application/http";
import { markUserEmailVerified } from "@/application/runtime-state";
import { consumeToken } from "@/application/tokens";

const VerifyQuerySchema = z.object({
  token: z.string().trim().min(1),
  locale: z.enum(["en", "fr"]).default("en"),
});

/**
 * Consumes a single-use `verify_email` token, marks the user's email verified,
 * and redirects to the localized login screen.
 */
export async function GET(request: Request) {
  const url = new URL(request.url);
  const rawLocale = url.searchParams.get("locale");
  const safeLocale = rawLocale === "fr" ? "fr" : "en";

  const parsed = VerifyQuerySchema.safeParse({
    token: url.searchParams.get("token") ?? "",
    locale: safeLocale,
  });

  if (!parsed.success) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${safeLocale}/login?error=invalid_token`),
      303,
    );
  }

  const consumed = consumeToken({
    rawToken: parsed.data.token,
    expectedPurpose: "verify_email",
  });

  if (!consumed) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${parsed.data.locale}/login?error=invalid_token`),
      303,
    );
  }

  const verifiedUser = markUserEmailVerified(consumed.userId);
  if (!verifiedUser) {
    return NextResponse.redirect(
      buildPublicRedirectUrl(`/${parsed.data.locale}/login?error=invalid_token`),
      303,
    );
  }

  return NextResponse.redirect(
    buildPublicRedirectUrl(`/${parsed.data.locale}/login?verified=1`),
    303,
  );
}
