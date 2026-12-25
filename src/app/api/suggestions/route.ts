import { loadConfig } from "@/config";
import { networkHash } from "@/application/network-hash";
import { suggestionSchema, suggestionBody } from "@/application/suggestions";
import { getRuntimePostgresRepository } from "@/db/runtime";

export async function POST(request: Request) {
  const config = loadConfig();
  if (request.headers.get("origin") !== config.appBaseUrl)
    return new Response(null, { status: 403 });
  const data = suggestionSchema.safeParse(await suggestionBody(request));
  if (!data.success)
    return Response.json(
      { field: data.error.issues[0]?.path[0] ?? "" },
      { status: 400 },
    );
  if (config.demoMode) return new Response(null, { status: 503 });
  const accepted = await getRuntimePostgresRepository().suggestions.submit(
    data.data,
    networkHash(request, "suggestions:" + config.sessionSecret),
  );
  // Same response for a duplicate so the form cannot be used to discover previous submissions.
  return new Response(null, { status: accepted ? 202 : 429 });
}
