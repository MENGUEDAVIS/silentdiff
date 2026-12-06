import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { getSubscriptionForUser } from "@/application/subscriptions-store";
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

  const lookup = getSubscriptionForUser(id, session.userId);
  if (!lookup.ok) {
    return NextResponse.json(
      { error: lookup.reason },
      { status: lookup.reason === "FORBIDDEN" ? 403 : 404 },
    );
  }

  return NextResponse.json({ subscription: lookup.subscription });
}
