import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME } from "@/application/auth";
import { buildPublicRedirectUrl } from "@/application/http";

export async function POST() {
  const response = NextResponse.redirect(buildPublicRedirectUrl("/en"), 303);
  response.cookies.set(SESSION_COOKIE_NAME, "", {
    httpOnly: true,
    sameSite: "lax",
    path: "/",
    maxAge: 0,
  });
  return response;
}
