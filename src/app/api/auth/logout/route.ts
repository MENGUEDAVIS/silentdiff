import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/application/auth";
import { buildPublicRedirectUrl } from "@/application/http";

export async function POST(request: Request) {
  const form = await request.formData().catch(() => null);
  const locale = form?.get("locale") === "fr" ? "fr" : "en";
  const response = NextResponse.redirect(
    buildPublicRedirectUrl(`/${locale}`),
    303,
  );
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
