import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import { ensureMonitorBaseline } from "@/application/monitor-initialization";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import type { AppConfig } from "@/config";
import {
  RepositoryError,
  type PostgresRepository,
  type ContextMonitorBindingRecord,
} from "@/db/repository";
import type { SubscriptionAction } from "@/domain/subscription";

export type LifecycleProvider = Pick<
  ContextDevMonitorProvider,
  "getActiveMonitorCount" | "pauseMonitor" | "resumeMonitor"
> &
  Partial<Pick<ContextDevMonitorProvider, "findPendingMonitor">>;

export function monitorProvider(config: AppConfig) {
  return config.contextDevApiKey
    ? new ContextDevMonitorProvider({ apiKey: config.contextDevApiKey })
    : undefined;
}

// Called under the source and capacity locks. Only the short local commit opens a transaction.
export async function transitionMonitor<T>(params: {
  repository: PostgresRepository;
  config: AppConfig;
  provider?: LifecycleProvider;
  url: string;
  binding: ContextMonitorBindingRecord;
  target: "active" | "paused";
  save: (state: "active" | "paused") => Promise<T>;
}) {
  const { repository, config, provider, url, binding, target, save } = params;
  const { monitorId, sourceId } = binding;
  if (!monitorId || !sourceId || !provider) {
    throw new RepositoryError(
      "INTERNAL_ERROR",
      "Monitor binding or provider is unavailable.",
    );
  }
  const activating = target === "active";
  if (activating) {
    if (binding.pausedByAdmin)
      throw new RepositoryError("KILL_SWITCH_ACTIVE", "This source is paused.");
    await repository.assertContextMonitorCapacity(1);
    const limits = await provider.getActiveMonitorCount();
    if (limits.used >= limits.limit)
      throw new RepositoryError("BUDGET_EXCEEDED", "Monitor limit reached.");
    await repository.reserveMonitorCredits(url, new Date());
  }

  try {
    if (activating) {
      await provider.resumeMonitor(monitorId);
      await ensureMonitorBaseline({
        repository,
        sourceId,
        state: new PostgresMonitorState(repository, config.sessionSecret),
      });
    } else {
      await provider.pauseMonitor(monitorId);
    }
    return await save(target);
  } catch (error) {
    // A timeout can occur after a remote write. Reassert a safe state explicitly.
    try {
      if (activating) {
        await provider.pauseMonitor(monitorId);
      } else if (
        binding.state === "active" &&
        !binding.pausedByAdmin &&
        !(await repository.getInstanceSettings()).killSwitchActive
      ) {
        await repository.reserveMonitorCredits(url, new Date());
        await provider.resumeMonitor(monitorId);
      }
    } catch {
      await repository.setContextMonitorState(sourceId, "failed");
    }
    throw error;
  }
}

export async function updateSubscription(params: {
  repository: PostgresRepository;
  config: AppConfig;
  provider?: LifecycleProvider;
  id: string;
  userId: string;
  action: SubscriptionAction | "toggle_pause";
}) {
  const { config, id, userId } = params;
  const lookup = async (repo: PostgresRepository) =>
    (await repo.listUserSubscriptions(userId)).find((s) => s.id === id);
  const before = await lookup(params.repository);
  if (!before) return null;
  return params.repository.withContextMonitorLocks(
    [before.canonicalUrl],
    async (repository) => {
      const current = await lookup(repository);
      if (!current) return null;
      // Older open tabs still send a toggle. New clients always request an explicit state.
      const action =
        params.action === "toggle_pause"
          ? current.status === "paused"
            ? "resume"
            : "pause"
          : params.action;
      const activating = action === "resume" || action === "renew";
      const url = current.canonicalUrl;
      const binding = await repository.getContextMonitorBinding(url);
      if (activating) {
        await repository.assertUserCapacity(userId, [url]);
        if (
          binding.pausedByAdmin ||
          (await repository.getInstanceSettings()).killSwitchActive
        ) {
          throw new RepositoryError(
            "KILL_SWITCH_ACTIVE",
            "Monitoring is paused.",
          );
        }
        if (action === "resume" && Date.parse(current.expiresAt) <= Date.now())
          throw new RepositoryError("INVALID_INPUT", "Expired subscription.");
        if (binding.usesContextChanges) {
          if (!binding.hasSubscribers)
            await repository.assertContextMonitorCapacity(1);
          await ensureMonitorBaseline({
            repository,
            sourceId: current.sharedSourceId,
            state: new PostgresMonitorState(repository, config.sessionSecret),
          });
        } else if (
          !binding.monitorId ||
          !["active", "paused"].includes(binding.state)
        )
          throw new RepositoryError("INTERNAL_ERROR", "Monitor unavailable.");
      }
      const save = (monitorState?: "active" | "paused") =>
        repository.mutateUserSubscription({ id, userId, action, monitorState });
      if (!binding.monitorId) return save();
      const needsResume = activating && binding.state === "paused";
      const needsPause =
        !activating &&
        binding.state === "active" &&
        (await repository.countActiveMonitorSubscribers(
          current.sharedSourceId,
          id,
        )) === 0 &&
        !(
          await repository.monitoringDemand(
            current.sharedSourceId,
            config.flags.enableBeforeYouAgree,
          )
        ).pinned;
      if (!needsResume && !needsPause) return save();
      return transitionMonitor({
        repository,
        config,
        provider: params.provider,
        url,
        binding,
        target: needsResume ? "active" : "paused",
        save,
      });
    },
  );
}
