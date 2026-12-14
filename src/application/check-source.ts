import {
  recordObservedDocument,
  type BaselineStore,
} from "@/application/change-pipeline";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import type { AppConfig } from "@/config";
import type { PostgresRepository, SharedSourceRecord } from "@/db/repository";
import {
  fetchPublicDocumentSafely,
  isSourceDueForCheck,
  type FetchedDocumentSnapshot,
} from "@/worker/run-monitors";

type ReadDocument = (url: string) => Promise<FetchedDocumentSnapshot>;

export async function captureSource(
  source: SharedSourceRecord,
  baselineStore: BaselineStore,
  read: ReadDocument = fetchPublicDocumentSafely,
  now?: Date,
) {
  const snapshot = await read(source.canonicalUrl);
  const result = await recordObservedDocument({
    source: {
      sourceId: source.id,
      companyName: source.companyName,
      documentTitle: source.documentTitle,
      sourceUrl: source.canonicalUrl,
    },
    ...snapshot,
    extractionConfig: {
      javascriptRendered: snapshot.javascriptRendered ?? false,
      browserActionsUsed: false,
    },
    nowUtc: now,
    baselineStore,
  });
  return {
    status: result.status,
    quality: result.quality,
    checkedAtIso: result.capture.capturedAtIso,
    httpStatus: snapshot.httpStatus,
    extractedChars: snapshot.extractedText.length,
  };
}

export async function checkSource(
  repository: PostgresRepository,
  config: AppConfig,
  sourceId: string,
  options: {
    trigger: "manual" | "scheduled" | "change" | "heartbeat";
    userId?: string;
    read?: ReadDocument;
    now?: Date;
  },
) {
  const initial = await repository.getSharedSource(sourceId);
  if (!initial) throw new Error("Missing monitored source.");
  return repository.withContextMonitorLocks(
    [initial.canonicalUrl],
    async (locked) => {
      const source = await locked.getSharedSource(sourceId);
      if (
        !source ||
        source.status !== "active" ||
        (await locked.getInstanceSettings()).killSwitchActive
      )
        return null;
      const now = options.now ?? new Date();
      if (
        options.trigger === "scheduled" &&
        !isSourceDueForCheck(
          {
            ...source,
            sourceId,
            sourceUrl: source.canonicalUrl,
            lastCheckedAtIso: source.lastCheckedAt,
          },
          now,
        )
      )
        return null;
      if (options.trigger === "manual") {
        const subscriptions = await locked.listMonitorSubscribers(sourceId);
        if (
          !subscriptions.some(
            (subscription) => subscription.userId === options.userId,
          )
        )
          return null;
      }
      if (options.trigger === "heartbeat" && source.lastBaselineHash) {
        await locked.markSharedSourceChecked(sourceId, now.toISOString());
        return null;
      }
      return captureSource(
        source,
        new PostgresMonitorState(locked, config.sessionSecret),
        options.read,
        options.now,
      );
    },
    { reserveCapacityLock: false },
  );
}
