import { cookies } from "next/headers";
import { z } from "zod";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { getUserAuthStore } from "@/application/user-auth-store";
import type { AppConfig } from "@/config";

export function sessionForConfig(token: string | undefined, config: AppConfig) {
  const session = verifySessionToken(
    token,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
  if (!session?.role) return null;
  // A signed demo cookie can survive a switch to persistent storage.
  if (
    !config.demoMode &&
    session.role === "user" &&
    !z.string().uuid().safeParse(session.userId).success
  )
    return null;
  return session;
}

export async function requestSession(
  config: AppConfig,
  options: { checkAccount?: boolean } = {},
) {
  const token = (await cookies()).get(SESSION_COOKIE_NAME)?.value;
  const session = sessionForConfig(token, config);
  if (options.checkAccount && session?.role === "user") {
    const profile = await getUserAuthStore().getUserProfile(session.userId);
    if (!profile || profile.email !== session.email) return null;
  }
  return session;
}
