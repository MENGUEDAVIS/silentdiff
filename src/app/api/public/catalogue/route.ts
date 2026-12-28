import { mobileCatalogue } from "@/application/mobile-catalogue";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  if (new URL(request.url).search) return new Response(null, { status: 400 });
  const config = loadConfig();
  const library = config.demoMode
    ? undefined
    : getRuntimePostgresRepository().library;
  return Response.json(await mobileCatalogue(library), {
    headers: {
      "Cache-Control": "public, max-age=300, s-maxage=900",
      "X-Content-Type-Options": "nosniff",
    },
  });
}
