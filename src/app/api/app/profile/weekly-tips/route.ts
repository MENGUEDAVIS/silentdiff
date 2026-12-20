import { z } from "zod";
import { requestSession } from "@/application/request-session";
import {
  weeklyTipsPreference,
  weeklyTipsAvailable,
} from "@/application/weekly-tips";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { loadConfig } from "@/config";

const input = z.discriminatedUnion("enabled", [
  z.strictObject({ enabled: z.literal(true), language: z.enum(["fr", "en"]) }),
  z.strictObject({ enabled: z.literal(false) }),
]);
function reply(data: unknown, status = 200) {
  return Response.json(data, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
async function preferences(request: Request) {
  const config = loadConfig();
  if (
    request.method !== "GET" &&
    request.headers.get("origin") !== config.appBaseUrl
  )
    return reply({ error: "FORBIDDEN" }, 403);
  const user = await requestSession(config, { request, checkAccount: true });
  if (user?.role !== "user") return reply({ error: "UNAUTHORIZED" }, 401);
  if (request.method !== "GET") {
    const body = input.safeParse(await request.json().catch(() => null));
    if (!body.success) return reply({ error: "INVALID_INPUT" }, 400);
    if (config.demoMode) return reply({ error: "DEMO_MODE" }, 403);
    if (body.data.enabled && !weeklyTipsAvailable(config))
      return reply({ error: "UNAVAILABLE" }, 503);
    const store = getRuntimePostgresRepository().readingProfiles.weeklyTips;
    if (
      !(await store.set(
        user.userId,
        body.data.enabled ? body.data.language : null,
      ))
    )
      return reply({ error: "EMAIL_NOT_VERIFIED" }, 403);
  }
  return reply({
    ...(await weeklyTipsPreference(config, user.userId)),
    demo: config.demoMode,
    available: weeklyTipsAvailable(config),
  });
}
export async function GET(request: Request) {
  return preferences(request);
}
export async function PATCH(request: Request) {
  return preferences(request);
}
