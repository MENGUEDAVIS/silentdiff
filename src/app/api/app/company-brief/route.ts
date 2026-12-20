import { z } from "zod";
import { converseBedrock } from "@/adapters/ai-explainer";
import { explainBrief } from "@/application/brief-explanation";
import { isSameOriginJson } from "@/application/http";
import { networkHash } from "@/application/network-hash";
import { briefVersion, personalBrief } from "@/application/personal-brief";
import { requestSession } from "@/application/request-session";
import { hashSingleUseToken } from "@/application/tokens";
import { listSubscriptionsForUser } from "@/application/subscription-view";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
const schema = z.strictObject({
  domain: z.string().min(1).max(255),
  locale: z.enum(["fr", "en"]),
  version: z.string().regex(/^[0-9a-f]{64}$/u),
});
function reply(status: number, body: unknown = { error: "UNAVAILABLE" }) {
  return Response.json(body, {
    status,
    headers: { "Cache-Control": "private, no-store" },
  });
}
export async function POST(request: Request) {
  const config = loadConfig();
  if (!isSameOriginJson(request, config.appBaseUrl)) return reply(403);
  const session = await requestSession(config, { request, checkAccount: true });
  if (session?.role !== "user") return reply(401);
  const bearer = config.awsBearerTokenBedrock;
  if (config.demoMode || !config.flags.enableReadingAi || !bearer)
    return reply(404);
  const input = schema.safeParse(await request.json().catch(() => null));
  if (!input.success) return reply(400);
  const repo = getRuntimePostgresRepository();
  if ((await repo.getInstanceSettings()).killSwitchActive) return reply(503);
  const { domain, locale, version } = input.data;
  const watches = await listSubscriptionsForUser(session.userId, config);
  const profile = await repo.readingProfiles.get(session.userId);
  const selected = await personalBrief(
    domain,
    watches,
    repo,
    profile.country,
    locale,
  );
  if (!selected) return reply(404);
  if (briefVersion(selected.brief) !== version) return reply(409);
  try {
    const lines = await explainBrief(
      selected.brief,
      locale,
      async (system, userPrompt) => {
        if (
          !(await repo.reserveReadingSubjects([
            "account:" + hashSingleUseToken(session.userId),
            "ip:" + networkHash(request, config.sessionSecret),
          ])) ||
          !(await repo.reserveReadingModelCall(config.readingModelDailyCap))
        )
          throw new Error("Quota unavailable");
        return converseBedrock({
          system,
          userPrompt,
          bearer,
          model: config.readingDocumentModel ?? config.aiModel,
          region: config.awsRegion,
          signal: AbortSignal.timeout(18000),
          onUsage: (usage) =>
            repo.recordAiUsage({ ...usage, scope: "reading" }),
        });
      },
    );
    return reply(200, { lines });
  } catch {
    console.warn("Company brief interpretation unavailable");
    return reply(503);
  }
}
