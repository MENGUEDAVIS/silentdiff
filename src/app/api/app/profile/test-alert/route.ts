import { isSameOriginJson } from "@/application/http";
import { NextResponse } from "next/server";
import { z } from "zod";
import { sendAlertTest } from "@/application/monitor-notices";
import { requestSession } from "@/application/request-session";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

export async function POST(request: Request) {
  const config = loadConfig();
  if (config.demoMode || !isSameOriginJson(request, config.appBaseUrl))
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  try {
    const session = await requestSession(config, {
      request,
      checkAccount: true,
    });
    if (!session)
      return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
    if (session.role !== "user")
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const body: unknown = await request.json().catch(() => null);
    if (!z.strictObject({}).safeParse(body).success)
      return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
    const delivery = await sendAlertTest(
      getRuntimePostgresRepository(),
      config,
      session.userId,
    );
    if (delivery === "unverified")
      return NextResponse.json(
        { error: "EMAIL_VERIFICATION_REQUIRED" },
        { status: 403 },
      );
    if (delivery === "limited")
      return NextResponse.json(
        { error: "ALERT_TEST_LIMIT" },
        { status: 429, headers: { "Retry-After": "600" } },
      );
    return NextResponse.json(
      { delivery },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    console.warn("Test email could not be confirmed.");
    return NextResponse.json({ error: "ALERT_TEST_FAILED" }, { status: 503 });
  }
}
