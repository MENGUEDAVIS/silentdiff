import { NextResponse } from "next/server";
import {
  readCookieFromRequest,
  SESSION_COOKIE_NAME,
  verifySessionToken,
} from "@/application/auth";
import { clearSignIn } from "@/application/clear-sign-in";
import { buildPublicRedirectUrl } from "@/application/http";
import { hashSingleUseToken } from "@/application/tokens";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

export async function POST(request: Request) {
  const config = loadConfig();
  const token = readCookieFromRequest(request, SESSION_COOKIE_NAME);
  const session = verifySessionToken(
    token,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
  const form = await request.formData().catch(() => null);
  const locale = form?.get("locale") === "fr" ? "fr" : "en";
  let response = NextResponse.redirect(
    buildPublicRedirectUrl(`/${locale}`),
    303,
  );
  if (!config.demoMode && session?.sid && token) {
    try {
      const repo = getRuntimePostgresRepository();
      const store =
        session.role === "instance_admin" ? repo.adminSessions : repo.sessions;
      await store.revoke(hashSingleUseToken(token));
    } catch {
      response = NextResponse.json(
        { error: "SESSION_REVOCATION_FAILED" },
        { status: 503 },
      );
    }
  }
  response.headers.set("Cache-Control", "no-store");
  clearSignIn(response, config);
  return response;
}
