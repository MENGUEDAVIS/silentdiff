import type { NextResponse } from "next/server";
import type { AppConfig } from "@/config";
import {
  SESSION_COOKIE_NAME,
  OAUTH_PKCE_COOKIE,
  CONTEXT_CALLBACK_PATH,
} from "@/application/auth";
import { cookieOptions } from "@/application/request-session";
import { clearGoogleFlow } from "@/application/google-flow";

export function clearSignIn(response: NextResponse, config: AppConfig) {
  const expired = { ...cookieOptions(config), maxAge: 0 };
  response.cookies.set(SESSION_COOKIE_NAME, "", expired);
  response.cookies.set(OAUTH_PKCE_COOKIE, "", {
    ...expired,
    path: CONTEXT_CALLBACK_PATH,
  });
  clearGoogleFlow(response, config);
}
