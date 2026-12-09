import { randomUUID } from "node:crypto";
import {
  type BaselineStore,
  type SubscriberDirectory,
  createEmailProviderFromConfig,
  createExplainerFromConfig,
  processObservedDocumentCapture,
} from "@/application/change-pipeline";
import { IdempotentEmailDispatcher } from "@/adapters/email";
import type { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import type { AppConfig } from "@/config";
import type { PostgresRepository } from "@/db/repository";
import type { MonitorActivationSuccess } from "@/application/monitor-activation";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";

type MonitorBaselineRepository = Pick<
  PostgresRepository,
  | "getSharedSource"
  | "getSharedSourceBaseline"
  | "withContextMonitorLocks"
  | "setContextMonitorState"
  | "mutateUserSubscription"
>;

type MonitorBaselineState = BaselineStore & SubscriberDirectory;

export async function initializeContextMonitorBaseline(params: {
  readonly repository: Pick<PostgresRepository, "getSharedSource">;
  readonly state: MonitorBaselineState;
  readonly sourceId: string;
  readonly config: AppConfig;
}): Promise<void> {
  const source = await params.repository.getSharedSource(params.sourceId);
  if (!source) {
    throw new Error("New Context.dev monitor has no persisted source.");
  }
  const snapshot = await fetchPublicDocumentSafely(source.canonicalUrl);
  const emailProvider = createEmailProviderFromConfig(params.config);
  await processObservedDocumentCapture({
    source: {
      sourceId: source.id,
      companyName: source.companyName,
      documentTitle: source.documentTitle,
      sourceUrl: source.canonicalUrl,
    },
    versionId: `initial_${randomUUID()}`,
    httpStatus: snapshot.httpStatus,
    rawHtml: snapshot.rawHtml,
    extractedText: snapshot.extractedText,
    provenance: snapshot.provenance,
    extractionConfig: {
      javascriptRendered: snapshot.javascriptRendered ?? false,
      browserActionsUsed: false,
    },
    baselineStore: params.state,
    subscriberDirectory: params.state,
    explainer: createExplainerFromConfig(params.config),
    emailDispatcher: new IdempotentEmailDispatcher(emailProvider),
    emailProvider,
    appBaseUrl: params.config.appBaseUrl,
  });
  const baseline = await params.state.getBaseline(source.id);
  if (
    !baseline ||
    baseline.quality !== "complete_capture" ||
    !baseline.contentHash ||
    baseline.normalizedText === null
  ) {
    throw new Error(
      "A complete baseline could not be established for the monitored page.",
    );
  }
}

export async function initializeActivatedMonitorBaseline(params: {
  readonly repository: MonitorBaselineRepository;
  readonly state: MonitorBaselineState;
  readonly provider: Pick<ContextDevMonitorProvider, "pauseMonitor">;
  readonly activation: MonitorActivationSuccess;
  readonly userId: string;
  readonly config: AppConfig;
}): Promise<void> {
  await params.repository.withContextMonitorLocks(
    [params.activation.sourceUrl],
    async () => {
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
          config: params.config,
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
          const pausedSubscription =
            await params.repository.mutateUserSubscription({
              id: params.activation.subscription.id,
              userId: params.userId,
              action: "toggle_pause",
            });
          if (!pausedSubscription || pausedSubscription.status !== "paused") {
            throw new Error(
              "Could not pause the subscription without a baseline.",
            );
          }
        } catch (cleanupError) {
          console.error(
            "Could not pause a subscription without a baseline.",
            cleanupError,
          );
        }
        throw error;
      }
    },
    { reserveCapacityLock: false },
  );
}
