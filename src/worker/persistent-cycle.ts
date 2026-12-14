import { checkSource } from "@/application/check-source";
import { deliverPendingChanges } from "@/application/deliver-changes";
import type { LifecycleProvider } from "@/application/monitor-lifecycle";
import { reconcileMonitors } from "@/application/reconcile-monitors";
import type { AppConfig } from "@/config";
import type { PostgresRepository } from "@/db/repository";
import { processStoredEvent } from "@/worker/persisted-webhooks";
import {
  runScheduledMonitorCycle,
  type FetchedDocumentSnapshot,
} from "@/worker/run-monitors";

export async function runPersistentMonitorCycle(
  repository: PostgresRepository,
  config: AppConfig,
  options: {
    now?: Date;
    provider?: LifecycleProvider;
    read?: (url: string) => Promise<FetchedDocumentSnapshot>;
  } = {},
) {
  const now = options.now ?? new Date();
  const expired = await repository.expirePastDueSubscriptions(
    now.toISOString(),
  );
  const pending = await reconcileMonitors(repository, config, options);
  const { killSwitchActive } = await repository.getInstanceSettings();
  const errors = pending.map((sourceId) => ({
    sourceId,
    message: "Monitor status could not be confirmed.",
  }));
  if (!killSwitchActive) {
    for (const event of await repository.pendingWebhookIds()) {
      if (
        !(await processStoredEvent(repository, config, event, options.read))
      ) {
        errors.push({
          sourceId: "webhook",
          message: "Webhook processing failed.",
        });
      }
    }
  }
  const report = await runScheduledMonitorCycle({
    nowUtc: now,
    killSwitchActive,
    listSources: async () =>
      (await repository.listMonitorTargets()).filter(
        (s) => !pending.includes(s.sourceId),
      ),
    check: (source) =>
      checkSource(repository, config, source.sourceId, {
        trigger: "scheduled",
        now: options.now,
        read: options.read,
      }),
  });
  const delivery = await deliverPendingChanges(repository, config);
  return {
    ...report,
    expiredSubscriptions: expired.length,
    delivery,
    errors: [...errors, ...report.errors],
  };
}
