import { cookies } from "next/headers";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import type { AppConfig } from "@/config";

export async function requestSession(config: AppConfig) {
  return verifySessionToken(
    (await cookies()).get(SESSION_COOKIE_NAME)?.value,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
}
