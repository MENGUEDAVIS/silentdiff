import { cookies } from "next/headers";
import { randomUUID } from "node:crypto";
import type { NextResponse } from "next/server";
import { z } from "zod";
import {
  SESSION_COOKIE_NAME,
  readCookieFromRequest,
  signSessionToken,
  verifySessionToken,
} from "@/application/auth";
import { hashSingleUseToken } from "@/application/tokens";
import { getRuntimePostgresRepository } from "@/db/runtime";
import type { UserSessionStore } from "@/db/user-sessions";
import { getUserAuthStore } from "@/application/user-auth-store";
import type { AppConfig } from "@/config";

export const SESSION_SECONDS = 12 * 60 * 60;

export function cookieOptions(config: AppConfig) {
  return {
    httpOnly: true,
    sameSite: "lax" as const,
    secure:
      config.nodeEnv === "production" ||
      config.appBaseUrl.startsWith("https://"),
    path: "/",
  };
}

export async function issueUserSession(
  response: NextResponse,
  config: AppConfig,
  user: { id: string; email: string },
  sessions?: UserSessionStore,
) {
  const token = await createUserSession(config, user, sessions);
  setSessionCookie(response, config, token);
}

export async function createUserSession(
  config: AppConfig,
  user: { id: string; email: string },
  sessions?: UserSessionStore,
) {
  const exp = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const token = signSessionToken(
    {
      userId: user.id,
      email: user.email,
      role: "user",
      exp,
      sid: config.demoMode ? undefined : randomUUID(),
    },
    config.sessionSecret,
  );
  if (!config.demoMode) {
    await (sessions ?? getRuntimePostgresRepository().sessions).issue(
      user.id,
      hashSingleUseToken(token),
      exp,
    );
  }
  return token;
}

export function setSessionCookie(
  response: NextResponse,
  config: AppConfig,
  token: string,
) {
  response.cookies.set(SESSION_COOKIE_NAME, token, {
    ...cookieOptions(config),
    maxAge: SESSION_SECONDS,
  });
  response.headers.set("Cache-Control", "no-store");
}

export async function sessionForConfig(
  token: string | undefined,
  config: AppConfig,
) {
  const session = verifySessionToken(
    token,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
  if (!session?.role || !token) return null;
  if (session.role === "instance_admin") {
    if (config.demoMode) return session.sid === undefined ? session : null;
    return session.sid &&
      (await getRuntimePostgresRepository().adminSessions.active(
        session.userId,
        hashSingleUseToken(token),
      ))
      ? session
      : null;
  }
  // A signed demo cookie can survive a switch to persistent storage.
  if (
    !config.demoMode &&
    session.role === "user" &&
    !z.string().uuid().safeParse(session.userId).success
  )
    return null;
  // Old cookies have no session row. Never accept them after a reset or erasure.
  if (
    !config.demoMode &&
    session.role === "user" &&
    session.sid === undefined
  ) {
    const active = await getRuntimePostgresRepository().sessions.legacyActive(
      session.userId,
      session.email,
      session.exp - SESSION_SECONDS,
    );
    return active ? session : null;
  }
  if (
    session.sid !== undefined &&
    (config.demoMode ||
      session.role !== "user" ||
      !(await getRuntimePostgresRepository().sessions.active(
        session.userId,
        hashSingleUseToken(token),
      )))
  )
    return null;
  return session;
}

// Route handlers supply their Request. Only server components use Next’s ambient request store.
export async function sessionCookie(request?: Request) {
  if (request) return readCookieFromRequest(request, SESSION_COOKIE_NAME);
  return (await cookies()).get(SESSION_COOKIE_NAME)?.value;
}

export async function requestSession(
  config: AppConfig,
  options: { checkAccount?: boolean; request?: Request } = {},
) {
  const token = await sessionCookie(options.request);
  const session = await sessionForConfig(token, config);
  if (options.checkAccount && session?.role === "user") {
    const profile = await getUserAuthStore().getUserProfile(session.userId);
    if (!profile || profile.email !== session.email) return null;
    return { ...session, emailAlertsEnabled: profile.emailAlertsEnabled };
  }
  return session;
}
