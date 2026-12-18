import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

export async function POST(request: Request) {
  const config = loadConfig();
  if (!config.flags.enableBeforeYouAgree)
    return new Response(null, { status: 404 });
  if (
    request.headers.get("origin") !== config.appBaseUrl ||
    request.headers.get("x-reading-visit") !== "visible"
  )
    return new Response(null, { status: 403 });
  if (!config.demoMode)
    await getRuntimePostgresRepository().recordReadingVisit();
  return new Response(null, { status: 204 });
}
