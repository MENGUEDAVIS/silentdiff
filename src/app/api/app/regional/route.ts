import { regionalMailAvailable } from "@/application/regional-alerts";
import { z } from "zod";
import { requestSession } from "@/application/request-session";
import { cameroon } from "@/data/cameroon";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
const schema = z.strictObject({ id: z.string(), enabled: z.boolean() });
export async function POST(request: Request) {
  const config = loadConfig();
  if (config.demoMode || request.headers.get("origin") !== config.appBaseUrl)
    return new Response(null, { status: 403 });
  const session = await requestSession(config, { request, checkAccount: true });
  if (session?.role !== "user") return new Response(null, { status: 403 });
  const input = schema.safeParse(await request.json().catch(() => null));
  const source = cameroon.find((c) => c.id === input.data?.id);
  if (!source || !input.success) return new Response(null, { status: 400 });
  if (input.data.enabled && !regionalMailAvailable(config))
    return new Response(null, { status: 409 });
  const ok = await getRuntimePostgresRepository().library.alerts.consent(
    session.userId,
    source.url,
    input.data.enabled,
  );
  return new Response(null, { status: ok ? 204 : 409 });
}
