import { randomUUID } from "node:crypto";
import { z } from "zod";
import { readCookieFromRequest } from "@/application/auth";
import { NextResponse } from "next/server";
import { requestSession } from "@/application/request-session";
import { loadConfig } from "@/config";
import { parseProfile, readingProfiles } from "@/application/reading-profile";

export async function PATCH(request: Request) {
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree)
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  if (request.headers.get("origin") !== config.appBaseUrl)
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  const user = await requestSession(config, { request, checkAccount: true });
  if (user?.role !== "user")
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  const profile = parseProfile(await request.json().catch(() => null));
  if (!profile)
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  const stored = z.uuid().safeParse(readCookieFromRequest(request, "sd_bya"));
  const browser = stored.data ?? randomUUID();
  await readingProfiles(config, browser).set(user.userId, profile);
  const response = NextResponse.json(profile, {
    headers: { "Cache-Control": "private, no-store" },
  });
  if (config.demoMode && !stored.success)
    response.cookies.set("sd_bya", browser, {
      path: "/",
      sameSite: "lax",
      httpOnly: true,
      secure: config.appBaseUrl.startsWith("https:"),
    });
  return response;
}
