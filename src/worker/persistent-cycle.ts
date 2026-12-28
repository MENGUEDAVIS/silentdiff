import {
  deliverRegional,
  regionalMailAvailable,
} from "@/application/regional-alerts";
import {
  deliverWeeklyTips,
  weeklyTipsAvailable,
} from "@/application/weekly-tips";
import { checkLibrary } from "@/application/library-monitoring";
import type { MonitorActivationProvider } from "@/application/monitor-activation";
import { deliverAccountMail } from "@/application/account-mail";
import { deliverMonitorNotices } from "@/application/monitor-notices";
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
    refreshActive?: boolean;
    provider?: LifecycleProvider;
    libraryProvider?: MonitorActivationProvider;
    read?: (url: string) => Promise<FetchedDocumentSnapshot>;
  } = {},
) {
  const now = options.now ?? new Date();
  await repository.expireCreditReservations(now);
  await repository.suggestions.purgeExpired();
  await repository.library.alerts.purgeExpired();
  const expired = await repository.expirePastDueSubscriptions(
    now.toISOString(),
  );
  const pending = await reconcileMonitors(repository, config, {
    ...options,
    provider: options.provider ?? options.libraryProvider,
  });
  const { killSwitchActive } = await repository.getInstanceSettings();
  const requested =
    options.refreshActive && !killSwitchActive
      ? await repository.requestActiveRechecks(now)
      : 0;
  const errors = pending.map((sourceId) => ({
    sourceId,
    message: "Monitor status could not be confirmed.",
  }));
  for (const id of await repository.accountMail.pendingIds()) {
    const delivery = await deliverAccountMail(
      config,
      repository.accountMail,
      id,
    );
    if (delivery === "queued" || delivery === "unavailable")
      errors.push({
        sourceId: "account",
        message: "Account email delivery failed.",
      });
  }
  let webhookRetries = 0;
  if (!killSwitchActive) {
    for (const event of await repository.pendingWebhookIds()) {
      webhookRetries++;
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
  const library = await checkLibrary(repository, config, {
    now,
    read: options.read,
    provider: options.libraryProvider,
  });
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
  if (!killSwitchActive && regionalMailAvailable(config)) {
    try {
      const regional = await deliverRegional(repository.library.alerts, config);
      if (regional.failed)
        errors.push({
          sourceId: "regional",
          message: "Regional mail delivery failed.",
        });
    } catch {
      errors.push({
        sourceId: "regional",
        message: "Regional queue unavailable.",
      });
    }
  }
  const notices = await deliverMonitorNotices(repository, config);
  if (notices.failed)
    errors.push({
      sourceId: "notices",
      message: "Could not deliver a monitoring warning.",
    });
  if (!killSwitchActive && weeklyTipsAvailable(config)) {
    try {
      const tips = await deliverWeeklyTips(
        repository.readingProfiles.weeklyTips,
        config,
      );
      if (tips.failed)
        errors.push({
          sourceId: "weekly-tips",
          message: "Weekly tip delivery failed.",
        });
    } catch {
      errors.push({
        sourceId: "weekly-tips",
        message: "Weekly tip queue unavailable.",
      });
    }
  }
  return {
    ...report,
    library,
    requested,
    webhookRetries,
    notices,
    expiredSubscriptions: expired.length,
    delivery,
    errors: [...errors, ...report.errors],
  };
}
