import { isSameOriginJson } from "@/application/http";
import { readBoundedJson } from "@/application/webhook-body";
import { NextResponse } from "next/server";
import { z } from "zod";
import {
  requestSession,
  createUserSession,
  setSessionCookie,
} from "@/application/request-session";
import { getUserAuthStore } from "@/application/user-auth-store";
import { loadConfig, type AppConfig } from "@/config";

async function requireUserSession(request: Request, config: AppConfig) {
  const session = await requestSession(config, { request });
  if (!session || session.role !== "user") return null;
  return session;
}

const headers = { "Cache-Control": "private, no-store" };

const UpdateUserProfileSchema = z.strictObject({
  displayName: z.string().trim().min(1).max(80).optional(),
  alertLanguage: z.enum(["en", "fr"]).optional(),
  emailAlertsEnabled: z.boolean().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).max(128).optional(),
});

export async function GET(request: Request) {
  const session = await requireUserSession(request, loadConfig());
  if (!session) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const profile = await getUserAuthStore().getUserProfile(session.userId);
  if (!profile) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ profile }, { headers });
}

export async function PATCH(request: Request) {
  const config = loadConfig();
  if (!isSameOriginJson(request, config.appBaseUrl))
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const session = await requireUserSession(request, config);
  if (!session) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await readBoundedJson(request, 16 * 1024);
  const parsed = UpdateUserProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  let replacement: string | undefined;
  const result = await getUserAuthStore().updateUserProfile({
    rotate: async (user, sessions) => {
      replacement = await createUserSession(config, user, sessions);
    },
    userId: session.userId,
    displayName: parsed.data.displayName,
    alertLanguage: parsed.data.alertLanguage,
    emailAlertsEnabled: parsed.data.emailAlertsEnabled,
    currentPassword: parsed.data.currentPassword,
    newPassword: parsed.data.newPassword,
  });
  if (!result.ok) {
    return NextResponse.json(
      { error: result.error },
      { status: result.error === "USER_NOT_FOUND" ? 404 : 400 },
    );
  }
  const response = NextResponse.json({ profile: result.profile }, { headers });
  if (replacement) setSessionCookie(response, config, replacement);
  return response;
}
