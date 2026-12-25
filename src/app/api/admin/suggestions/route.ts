import { requireAdmin } from "@/application/admin";
import { suggestionBody } from "@/application/suggestions";
import { reviewSchema } from "@/domain/suggestions";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { cameroon } from "@/data/cameroon";
import type { AppConfig } from "@/config";

async function available(config: AppConfig) {
  const repo = getRuntimePostgresRepository();
  if (
    !config.flags.enableBeforeYouAgree ||
    !config.contextDevApiKey ||
    (await repo.getInstanceSettings()).killSwitchActive
  )
    return [];
  const rows = await repo.library.regional();
  return cameroon
    .filter((c) =>
      rows.some((r) => r.url === c.url && r.checked && !r.paused && !r.failed),
    )
    .map((c) => c.id);
}

export async function GET(request: Request) {
  const auth = await requireAdmin(request);
  if (!auth || auth.config.demoMode) return new Response(null, { status: 403 });
  const page = new URL(request.url).searchParams.get("page") ?? "0";
  if (!/^\d{1,5}$/u.test(page)) return new Response(null, { status: 400 });
  const result = await getRuntimePostgresRepository().suggestions.inbox(
    await available(auth.config),
    Number(page),
  );
  return Response.json(result, {
    headers: { "Cache-Control": "private, no-store" },
  });
}
export async function PATCH(request: Request) {
  const auth = await requireAdmin(request);
  if (
    !auth ||
    auth.config.demoMode ||
    request.headers.get("origin") !== auth.config.appBaseUrl
  )
    return new Response(null, { status: 403 });
  const change = reviewSchema.safeParse(await suggestionBody(request));
  if (!change.success) return new Response(null, { status: 400 });
  const saved = await getRuntimePostgresRepository().suggestions.review(
    change.data,
    await available(auth.config),
  );
  return new Response(null, { status: saved ? 204 : 409 });
}
