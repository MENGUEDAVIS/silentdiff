import {
  monitorProvider,
  transitionMonitor,
  type LifecycleProvider,
} from "@/application/monitor-lifecycle";
import type { AppConfig } from "@/config";
import { RepositoryError, type PostgresRepository } from "@/db/repository";
import { shouldStopUpstreamMonitor } from "@/domain/subscription";

export async function reconcileMonitor(
  repository: PostgresRepository,
  config: AppConfig,
  sourceUrl: string,
  options: {
    pauseByAdmin?: boolean;
    now?: Date;
    provider?: LifecycleProvider;
  } = {},
) {
  return repository.withContextMonitorLocks([sourceUrl], async (locked) => {
    let binding = await locked.getContextMonitorBinding(sourceUrl);
    const sourceId = binding.sourceId;
    if (!sourceId) throw new RepositoryError("NOT_FOUND", "Missing source.");
    if (options.pauseByAdmin !== undefined) {
      if (
        !options.pauseByAdmin &&
        binding.usesContextChanges &&
        binding.pausedByAdmin &&
        binding.hasSubscribers
      )
        await locked.assertContextMonitorCapacity(1);
      await locked.setAdminSourcePause(sourceId, options.pauseByAdmin);
      binding = await locked.getContextMonitorBinding(sourceUrl);
    }
    if (!binding.monitorId) return;
    const settings = await locked.getInstanceSettings();
    const now = options.now ?? new Date();
    const demand = await locked.monitoringDemand(
      sourceId,
      config.flags.enableBeforeYouAgree,
    );
    const noDemand = shouldStopUpstreamMonitor({
      activeSubscriptionCount: demand.active,
      isPublicCataloguePinned: demand.pinned,
      lastSubscriptionEndedAtUtc: demand.ended_at,
      nowUtc: now,
      gracePeriodHours: 24,
    });
    const suspended = settings.killSwitchActive || binding.pausedByAdmin;
    const stop = suspended || noDemand || binding.state === "failed";
    const provider = options.provider ?? monitorProvider(config);
    if (!stop && binding.state === "active") {
      try {
        await locked.reserveMonitorCredits(sourceUrl, now);
        return;
      } catch (error) {
        // Even an unavailable ledger must prevent further scheduled charges.
        if (!provider) throw error;
        await provider.pauseMonitor(binding.monitorId);
        await locked.setContextMonitorState(sourceId, "paused");
        throw error;
      }
    }
    if (stop) {
      if (binding.state !== "paused") {
        if (!provider)
          throw new RepositoryError("INTERNAL_ERROR", "Provider unavailable.");
        await provider.pauseMonitor(binding.monitorId);
        await locked.setContextMonitorState(sourceId, "paused");
      }
      return;
    }
    // Only keep an existing active watch during grace. Never restart one without demand.
    if (binding.state === "paused" && (demand.active > 0 || demand.pinned)) {
      await transitionMonitor({
        repository: locked,
        config,
        provider,
        url: sourceUrl,
        binding,
        target: "active",
        save: (state) => locked.setContextMonitorState(sourceId, state),
      });
    }
  });
}

export async function reconcileMonitors(
  repository: PostgresRepository,
  config: AppConfig,
  options: { now?: Date; provider?: LifecycleProvider } = {},
) {
  const pending: string[] = [];
  // Creation holds this same lock until its binding is committed. Never
  // reconcile a request still in flight, or retry a paid POST.
  if (await repository.unconfirmedCreationCount()) {
    const provider = options.provider ?? monitorProvider(config);
    if (provider?.findPendingMonitor) {
      const find = provider.findPendingMonitor.bind(provider);
      await repository.withContextMonitorLocks([], async (locked) => {
        for (const item of await locked.claimUnconfirmedCreations()) {
          try {
            const remote = await find({
              ...item,
              appBaseUrl: config.appBaseUrl,
            });
            // Failed monitors are still scheduled by Context.dev.
            if (remote && remote.status !== "paused")
              await provider.pauseMonitor(remote.id);
            await locked.endUnboundCreation(item.watchToken, "uncertain");
          } catch {
            console.error(
              "Monitor creation still unconfirmed. Reservation retained.",
            );
          }
        }
      });
    }
    const count = await repository.unconfirmedCreationCount();
    for (let index = 0; index < count; index++) pending.push("unconfirmed");
  }
  const targets = await repository.listMonitorTargets();
  for (const target of targets) {
    if (!target.bound) continue;
    try {
      await reconcileMonitor(repository, config, target.sourceUrl, options);
    } catch {
      pending.push(target.sourceId);
    }
  }
  return pending;
}
