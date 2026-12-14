import type { BaselineStore } from "@/application/change-pipeline";
import { captureSource } from "@/application/check-source";
import type { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import type { PostgresRepository } from "@/db/repository";
import type { MonitorActivationSuccess } from "@/application/monitor-activation";
import type { FetchedDocumentSnapshot } from "@/worker/run-monitors";

type MonitorBaselineRepository = Pick<
  PostgresRepository,
  | "getSharedSource"
  | "getSharedSourceBaseline"
  | "setContextMonitorState"
  | "mutateUserSubscription"
>;

export async function initializeContextMonitorBaseline(params: {
  readonly repository: Pick<PostgresRepository, "getSharedSource">;
  readonly state: BaselineStore;
  readonly sourceId: string;
  readonly snapshot?: FetchedDocumentSnapshot;
}): Promise<void> {
  const source = await params.repository.getSharedSource(params.sourceId);
  if (!source) {
    throw new Error("New Context.dev monitor has no persisted source.");
  }
  // Reuse the exact page verified before the credit reservation.
  const snapshot = params.snapshot;
  const result = await captureSource(
    source,
    params.state,
    snapshot ? async () => snapshot : undefined,
  );
  if (result.status === "preserved_baseline") {
    throw new Error(
      "A complete baseline could not be established for the monitored page.",
    );
  }
}

export async function initializeActivatedMonitorBaseline(params: {
  readonly repository: MonitorBaselineRepository;
  readonly state: BaselineStore;
  readonly provider: Pick<ContextDevMonitorProvider, "pauseMonitor">;
  readonly activation: MonitorActivationSuccess;
  readonly userId: string;
  readonly snapshot?: FetchedDocumentSnapshot;
}): Promise<void> {
  try {
    const currentBaseline = await params.repository.getSharedSourceBaseline(
      params.activation.sourceId,
    );
    if (
      currentBaseline?.quality === "complete_capture" &&
      currentBaseline.contentHash &&
      currentBaseline.normalizedText !== null
    ) {
      return;
    }

    await initializeContextMonitorBaseline({
      repository: params.repository,
      state: params.state,
      sourceId: params.activation.sourceId,
      snapshot: params.snapshot,
    });
  } catch (error) {
    let monitorPaused = false;
    try {
      await params.provider.pauseMonitor(params.activation.monitorId);
      monitorPaused = true;
    } catch (cleanupError) {
      console.error(
        "Could not pause a monitor without a complete baseline.",
        cleanupError,
      );
    }

    try {
      await params.repository.setContextMonitorState(
        params.activation.sourceId,
        monitorPaused ? "paused" : "failed",
      );
    } catch (cleanupError) {
      console.error(
        "Could not persist the failed baseline state.",
        cleanupError,
      );
    }

    try {
      const pausedSubscription = await params.repository.mutateUserSubscription(
        {
          id: params.activation.subscription.id,
          userId: params.userId,
          action: "pause",
        },
      );
      if (!pausedSubscription || pausedSubscription.status !== "paused") {
        throw new Error("Could not pause the subscription without a baseline.");
      }
    } catch (cleanupError) {
      console.error(
        "Could not pause a subscription without a baseline.",
        cleanupError,
      );
    }
    throw error;
  }
}
