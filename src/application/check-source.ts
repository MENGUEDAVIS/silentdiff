import { syncLibraryPage } from "./library-monitoring";
import {
  recordObservedDocument,
  type BaselineStore,
} from "@/application/change-pipeline";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import { readContextSignal } from "@/application/context-check";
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
    trigger: "manual" | "scheduled" | "change";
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
      const state = new PostgresMonitorState(locked, config.sessionSecret);
      const scheduled = options.trigger === "scheduled";
      // run.completed and change.detected can describe the same incident.
      // A fresh signal may reveal recovery early, but a repeat failure must not
      // advance backoff or alert the user before the planned second attempt.
      const countFailure =
        scheduled ||
        (options.trigger === "change" &&
          (!source.lastFailedAt ||
            !source.recheckAt ||
            Date.parse(source.recheckAt) <= now.getTime()));
      let signal = null;
      if (scheduled && source.usesContextChanges && !source.contextMonitorId) {
        if (!(await locked.countActiveMonitorSubscribers(sourceId)))
          return null;
        if (!source.recheckAt)
          signal = await readContextSignal(locked, config, source, now);
      }

      // Context compares Markdown. Even "unchanged" must not hide an update
      // visible in our publisher's HTML or after an interrupted earlier run.
      const read = options.read ?? fetchPublicDocumentSafely;
      const result = await captureSource(
        source,
        state,
        async (url) => {
          const snapshot = await read(url);
          if (config.flags.enableBeforeYouAgree) {
            try {
              await syncLibraryPage(locked, url, snapshot, now, config, signal);
            } catch {
              console.error(
                "Library update failed during a shared source check.",
              );
            }
          }
          return snapshot;
        },
        options.now,
      ).catch(async (error: unknown) => {
        if (countFailure)
          await locked.contextChecks.retryIncomplete(sourceId, now);
        throw error;
      });
      const pending =
        (options.trigger === "change" ||
          signal?.status === "changed" ||
          (signal &&
            (await locked.contextChecks.hashChanged(
              sourceId,
              signal.contentHash,
            )))) &&
        result.status === "no_change";
      if (result.status === "preserved_baseline") {
        // A visitor pressing "check now" must not generate warnings for others.
        if (countFailure)
          await locked.contextChecks.retryIncomplete(sourceId, now);
      } else if (pending) {
        // A CDN may still serve the old document just after a provider event.
        // Confirm once via the publisher, without charging for a second scrape.
        await locked.contextChecks.scheduleConfirmation(sourceId, now);
      } else if (
        source.recheckAt &&
        (scheduled ||
          source.lastFailedAt ||
          result.status === "change_detected")
      ) {
        await locked.contextChecks.clearConfirmation(sourceId);
      }
      if (signal) await locked.contextChecks.record(sourceId, signal, now);
      return result;
    },
    { reserveCapacityLock: false },
  );
}
