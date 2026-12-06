import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveCompanyIcon } from "@/adapters/brand-context-dev";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import {
  addUserSubscription,
  getAdminSettings,
  listUserSubscriptions,
  mutateUserSubscription,
} from "@/application/runtime-state";
import { loadConfig } from "@/config";

async function requireUser() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  return verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
}

const CreateSubSchema = z.object({
  companyName: z.string().trim().min(1).max(120),
  domain: z.string().trim().max(200).optional().default(""),
  documentTitle: z.string().trim().min(1).max(160),
  category: z.enum(["tos", "privacy", "pricing", "api", "licenses"]).optional().default("pricing"),
  sourceUrl: z.string().trim().url(),
});

const PatchSubSchema = z.object({
  id: z.string().min(1),
  action: z.enum(["renew", "cancel", "toggle_pause"]),
});

export async function GET() {
  const session = await requireUser();
  if (!session) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Authentication is required." },
      { status: 401 },
    );
  }
  if (session.role !== "user") {
    return NextResponse.json(
      { error: "FORBIDDEN", message: "Admin sessions cannot access standard user workspace." },
      { status: 403 },
    );
  }
  return NextResponse.json({
    userId: session.userId,
    subscriptions: listUserSubscriptions(session.userId),
    globalKillSwitch: getAdminSettings().killSwitchActive,
  });
}

export async function POST(request: Request) {
  const session = await requireUser();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (session.role !== "user") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = CreateSubSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  try {
    const config = loadConfig();
    const icon = await resolveCompanyIcon(
      parsed.data.domain || parsed.data.sourceUrl,
      config.contextDevApiKey,
    );
    const created = addUserSubscription({
      userId: session.userId,
      companyName: parsed.data.companyName,
      domain: parsed.data.domain,
      documentTitle: parsed.data.documentTitle,
      category: parsed.data.category,
      sourceUrl: parsed.data.sourceUrl,
      logoUrl: icon.logoUrl,
      invertInDark: icon.invertInDark,
    });
    return NextResponse.json({ subscription: created }, { status: 201 });
  } catch (err) {
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "FAILED" },
      { status: 409 },
    );
  }
}

export async function PATCH(request: Request) {
  const session = await requireUser();
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (session.role !== "user") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = PatchSubSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  const updated = mutateUserSubscription({
    id: parsed.data.id,
    userId: session.userId,
    action: parsed.data.action,
  });
  if (!updated) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ subscription: updated });
}
