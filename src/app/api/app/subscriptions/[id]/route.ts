import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { listSubscriptionsForUser } from "@/application/subscription-view";
import { loadConfig } from "@/config";

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> },
) {
  const { id } = await context.params;
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );

  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }

  if (session.role !== "user")
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const subscription = (
    await listSubscriptionsForUser(session.userId, config)
  ).find((item) => item.id === id);
  if (!subscription)
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  return NextResponse.json({ subscription });
}
