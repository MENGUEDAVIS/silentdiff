import { z } from "zod";
import { footprintCatalogue } from "@/application/footprint";
import { isSameOriginJson } from "@/application/http";
import { requestSession } from "@/application/request-session";
import { readBoundedJson } from "@/application/webhook-body";
import { loadConfig } from "@/config";
import { RepositoryError } from "@/db/repository";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { validateAndNormalizePublicUrl } from "@/domain/url";

const headers = { "Cache-Control": "private, no-store" };
const error = (status: number) => new Response(null, { status, headers });
const json = (data: unknown) => Response.json(data, { headers });
const selection = z.strictObject({
  serviceId: z.string().min(1),
  sourceUrl: z.string().max(2048),
  confirmed: z.literal(true),
});
function excerpt(text: string) {
  return text.length > 500 ? text.slice(0, 500) + "…" : text;
}

async function handle(request: Request) {
  const config = loadConfig();
  if (
    config.demoMode ||
    request.headers.get("origin") !== config.appBaseUrl ||
    (request.method === "POST" && !isSameOriginJson(request, config.appBaseUrl))
  )
    return error(403);
  try {
    const session = await requestSession(config, {
      request,
      checkAccount: true,
    });
    if (session?.role !== "user") return error(401);
    const userId = session.userId;
    const repo = getRuntimePostgresRepository();
    if (request.method === "POST") {
      const parsed = selection.safeParse(await readBoundedJson(request, 4096));
      if (!parsed.success) return error(400);
      const service = footprintCatalogue("en").find(
        (s) => s.id === parsed.data.serviceId,
      );
      const document = service?.documents.find(
        (d) => d.url === parsed.data.sourceUrl,
      );
      if (!document) return error(400);
      const url = validateAndNormalizePublicUrl(document.url).canonicalUrl;
      await repo.assertVerifiedUser(userId);
      if (!config.contextDevApiKey) return error(503);
      if ((await repo.getInstanceSettings()).killSwitchActive)
        return error(409);
      // Join a running public source only. No capture, provider call, new monitor or credit reservation.
      return await repo.withContextMonitorLocks([url], async (locked) => {
        await locked.assertUserCapacity(userId, [url]);
        await locked.assertContextMonitorCapacity(0);
        const binding = await locked.getContextMonitorBinding(url);
        if (
          !binding.sourceId ||
          binding.pausedByAdmin ||
          !(binding.monitorId
            ? binding.state === "active" &&
              binding.watchToken &&
              binding.encryptedWebhookSecret
            : binding.usesContextChanges && binding.hasSubscribers)
        )
          return error(409);
        const source = await locked.getSharedSource(binding.sourceId);
        if (
          !source ||
          source.canonicalUrl !== url ||
          source.status !== "active" ||
          source.lastBaselineQuality !== "complete_capture" ||
          !source.lastBaselineHash ||
          !source.lastBaselineText
        )
          return error(409);
        const existing = (await locked.listUserSubscriptions(userId)).find(
          (s) => s.canonicalUrl === url,
        );
        if (
          existing &&
          (existing.status === "active" || existing.status === "expiring") &&
          Date.parse(existing.expiresAt) > Date.now()
        )
          return json({ id: existing.id, sourceUrl: url });
        if (request.signal.aborted) return error(409);
        const { subscription } = await locked.subscribeUserToSource({
          userId,
          sourceUrl: url,
          companyName: source.companyName,
          domain: source.domain,
          documentTitle: source.documentTitle,
          category: source.category,
        });
        return json({ id: subscription.id, sourceUrl: url });
      });
    }
    const query = new URL(request.url).searchParams;
    const id = query.get("id");
    if (id !== null) {
      if (!z.uuid().safeParse(id).success) return error(400);
      const change = await repo.changes.findForUser(userId, id);
      if (!change) return error(404);
      const sample = (kind: "added" | "removed") =>
        change.diff.lines
          .filter((line) => line.kind === kind && line.text.trim())
          .slice(0, 2)
          .map((line) => excerpt(line.text));
      return json({
        id: change.id,
        sourceUrl: change.sourceUrl,
        detectedAt: change.detectedAt,
        oldDate: change.oldDate,
        areas: change.areas,
        before: sample("removed"),
        after: sample("added"),
      });
    }
    const [subscriptions, settings, changes] = await Promise.all([
      repo.listUserSubscriptions(userId),
      repo.getInstanceSettings(),
      repo.changes.listForUser(
        userId,
        query.get("lang") === "en" ? "en" : "fr",
      ),
    ]);
    return json({
      schema: 1,
      paused: settings.killSwitchActive,
      subscriptions: subscriptions.map((s) => ({
        id: s.id,
        sourceUrl: s.canonicalUrl,
        status: s.status,
        monitoringStatus: s.sourceStatus,
        expiresAt: s.expiresAt,
        lastCheckedAt: s.lastCheckedAt,
        lastFailedAt: s.lastFailedAt,
      })),
      changes: changes.map(
        ({
          id,
          companyName,
          documentTitle,
          sourceUrl,
          detectedAt,
          summary,
        }) => ({
          id,
          companyName,
          documentTitle,
          sourceUrl,
          detectedAt,
          summary: summary ? excerpt(summary) : null,
        }),
      ),
    });
  } catch (cause) {
    if (cause instanceof RepositoryError) {
      if (cause.code === "EMAIL_VERIFICATION_REQUIRED") return error(403);
      if (
        cause.code === "SUBSCRIPTION_LIMIT" ||
        cause.code === "BUDGET_EXCEEDED" ||
        cause.code === "KILL_SWITCH_ACTIVE"
      )
        return error(409);
    }
    return error(503);
  }
}
export { handle as GET, handle as POST };
