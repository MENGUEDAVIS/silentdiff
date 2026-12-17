import { NextResponse } from "next/server";
import { z } from "zod";
import { requestSession } from "@/application/request-session";
import { getUserAuthStore } from "@/application/user-auth-store";
import { loadConfig } from "@/config";

async function requireUserSession(request: Request) {
  const config = loadConfig();
  const session = await requestSession(config, { request });
  if (!session || session.role !== "user") return null;
  return session;
}

const UpdateUserProfileSchema = z.object({
  displayName: z.string().trim().min(1).max(80).optional(),
  alertLanguage: z.enum(["en", "fr"]).optional(),
  emailAlertsEnabled: z.boolean().optional(),
  currentPassword: z.string().optional(),
  newPassword: z.string().min(8).max(128).optional(),
});

export async function GET(request: Request) {
  const session = await requireUserSession(request);
  if (!session) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const profile = await getUserAuthStore().getUserProfile(session.userId);
  if (!profile) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ profile });
}

export async function PATCH(request: Request) {
  const session = await requireUserSession(request);
  if (!session) {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = UpdateUserProfileSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  const result = await getUserAuthStore().updateUserProfile({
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
  return NextResponse.json({ profile: result.profile });
}
