import type { ChangeExplainer } from "@/adapters/ai-explainer";
import {
  createEmailProvider,
  renderChangeAlertEmail,
  type EmailProvider,
} from "@/adapters/email";
import {
  createExplainerFromConfig,
  explainInLocale,
} from "@/application/change-pipeline";
import { deliveryToken, hashSingleUseToken } from "@/application/tokens";
import type { AppConfig } from "@/config";
import type { PostgresRepository } from "@/db/repository";

export async function deliverPendingChanges(
  repository: PostgresRepository,
  config: AppConfig,
  options: {
    sourceId?: string;
    email?: EmailProvider;
    explainer?: ChangeExplainer;
  } = {},
) {
  const store = repository.changes;
  let sent = 0,
    failed = 0;
  if ((await repository.getInstanceSettings()).killSwitchActive)
    return { sent, failed };
  let email = options.email;
  for (const id of await store.dueChanges(options.sourceId)) {
    for (let index = 0; index < 5; index++) {
      const batch = await store.leaseBatch(id);
      if (!batch) break;
      const { change, recipients } = batch;
      if (!change) {
        failed += recipients.length;
        console.error("Could not verify a comparison for delivery.");
        break;
      }
      for (const { subscriptionId, language, leaseId } of recipients) {
        try {
          if (!change.summaries[language]) {
            const explanation = await explainInLocale({
              ...change,
              language,
              explainer:
                options.explainer ??
                createExplainerFromConfig(config, (usage) =>
                  repository.recordAiUsage({ ...usage, scope: "monitoring" }),
                ),
            });
            change.summaries = await store.saveSummary(
              id,
              language,
              explanation.summary,
              explanation.analysisStatus === "completed"
                ? explanation
                : undefined,
            );
          }
          const summary = change.summaries[language];
          if (!summary) throw new Error("Missing change summary.");
          const notificationKey = `change:${id}:${subscriptionId}`;
          // Replaying an interrupted delivery must generate an identical provider request.
          const token = deliveryToken(
            config.sessionSecret,
            "unsubscribe",
            notificationKey,
          );
          const to = await store.claimSend(
            id,
            subscriptionId,
            leaseId,
            hashSingleUseToken(token),
            batch.excludedCountries,
          );
          if (!to) continue;
          const message = renderChangeAlertEmail({
            ...change,
            notificationKey,
            to,
            locale: language,
            summary,
            review: change.summaries[`${language}Review`],
            viewUrl: `${config.appBaseUrl}/${language}/app/changes/${id}`,
            unsubscribeUrl: `${config.appBaseUrl}/api/unsubscribe?token=${token}&locale=${language}`,
          });
          email ??= createEmailProvider(config);
          await email.send(message);
          await store.markSent(id, subscriptionId);
          sent++;
        } catch {
          // A claimed send already has a retry time. Only a failure before
          // that claim still owns the lease and needs a bounded retry.
          await store.failLeases(id, [leaseId]);
          failed++;
        }
      }
    }
  }
  return { sent, failed };
}
