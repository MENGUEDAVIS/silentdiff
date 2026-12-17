import {
  normalizeDocumentText,
  type DeterministicDiffResult,
} from "@/domain/diff";
import { z } from "zod";
import type {
  BaselineStore,
  PipelineSubscriber,
  SubscriberDirectory,
} from "@/application/change-pipeline";
import { decryptMonitorWebhookSecret } from "@/application/monitor-secrets";
import type { PostgresRepository } from "@/db/repository";
import type { DocumentCaptureRecord } from "@/domain/capture-quality";
import type {
  InboxEventRecord,
  MonitorRouteLookup,
  WebhookInboxStore,
} from "@/worker/webhook-processor";

const CaptureQualitySchema = z.enum([
  "complete_capture",
  "partial_capture",
  "dynamic_content_unavailable",
  "source_unavailable",
  "access_restricted",
  "content_extraction_failed",
  "historical_evidence_insufficient",
]);

export class PostgresMonitorState
  implements BaselineStore, SubscriberDirectory, WebhookInboxStore
{
  constructor(
    private readonly repository: PostgresRepository,
    private readonly applicationSecret: string,
  ) {}

  public async getBaseline(
    sourceId: string,
  ): Promise<DocumentCaptureRecord | null> {
    const stored = await this.repository.getSharedSourceBaseline(sourceId);
    if (
      !stored?.lastCheckedAt ||
      !stored.quality ||
      !stored.contentHash ||
      stored.normalizedText === null
    ) {
      return null;
    }
    if (
      normalizeDocumentText(stored.normalizedText).sha256 !== stored.contentHash
    ) {
      throw new Error("Stored monitoring baseline failed its integrity check.");
    }
    const quality = CaptureQualitySchema.safeParse(stored.quality);
    if (!quality.success) {
      throw new Error(
        "Stored monitoring baseline has an invalid quality value.",
      );
    }
    return {
      versionId: `baseline_${stored.contentHash.slice(0, 24)}`,
      sourceUrl: stored.canonicalUrl,
      capturedAtIso: stored.lastCheckedAt,
      provenance: "context_dev_monitor",
      extractionConfig: {
        javascriptRendered: false,
        browserActionsUsed: false,
        httpStatus: 200,
      },
      quality: quality.data,
      contentHash: stored.contentHash,
      normalizedText: stored.normalizedText,
      diagnostics: [],
    };
  }

  public async saveBaseline(
    sourceId: string,
    record: DocumentCaptureRecord,
    change?: { previous: DocumentCaptureRecord; diff: DeterministicDiffResult },
  ): Promise<void> {
    await this.repository.recordObservation(sourceId, record, change);
  }

  public async markLastChecked(
    sourceId: string,
    checkedAtIso: string,
  ): Promise<void> {
    await this.repository.markSharedSourceChecked(sourceId, checkedAtIso);
  }

  public async listSubscribersForSource(
    sourceId: string,
  ): Promise<readonly PipelineSubscriber[]> {
    const subscribers = await this.repository.listMonitorSubscribers(sourceId);
    return subscribers.map((subscriber) => ({
      subscriptionId: subscriber.subscriptionId,
      userId: subscriber.userId,
      email: subscriber.email,
      alertLanguage: subscriber.alertLanguage,
      emailAlertsEnabled: subscriber.emailAlertsEnabled,
      status: subscriber.status === "paused" ? "paused" : subscriber.status,
      expiresAtUtc: new Date(subscriber.expiresAt),
    }));
  }

  public async lookupByWatchId(
    watchId: string,
  ): Promise<MonitorRouteLookup | null> {
    const route = await this.repository.getContextMonitorRoute(watchId);
    if (!route) return null;
    return {
      monitorId: route.source.id,
      providerMonitorId: route.providerMonitorId,
      webhookSecret: decryptMonitorWebhookSecret(
        route.encryptedWebhookSecret,
        this.applicationSecret,
        watchId,
      ),
    };
  }

  public async persistEventOnce(
    record: InboxEventRecord,
  ): Promise<{ readonly duplicate: boolean }> {
    return this.repository.persistContextWebhookEvent({
      deliveryId: record.providerEventId,
      eventType: record.eventType,
      watchToken: record.watchRouteToken,
      sourceId: record.monitorId,
      payloadSha256: record.payloadSha256,
      payloadJson: record.payload,
    });
  }
}
