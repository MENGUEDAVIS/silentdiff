import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { loadConfig } from "@/config";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";

export async function GET() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  const session = verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );

  if (!session) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Authentication is required." },
      { status: 401 },
    );
  }

  return NextResponse.json({
    userId: session.userId,
    subscriptions: [],
  });
}
