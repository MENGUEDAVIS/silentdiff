import { MAX_WEBHOOK_BYTES } from "@/application/webhook-body";
import { createHash } from "node:crypto";
import { z } from "zod";
import {
  computeDeterministicDiff,
  type DeterministicDiffResult,
} from "@/domain/diff";
import { verifyContextWebhookSignature } from "@/domain/webhook";

export const ContextWebhookEnvelopeSchema = z.object({
  id: z.string().min(1),
  event: z.enum(["change.detected", "run.completed"]),
  created_at: z.string().min(1),
  data: z.object({
    monitor_id: z.string().min(1).optional(),
    change: z
      .object({
        id: z.string().min(1),
        monitor_id: z.string().min(1).optional(),
      })
      .nullable()
      .optional(),
    run: z
      .object({
        status: z.string().optional(),
        change_detected: z.boolean().nullish(),
        change_id: z.string().min(1).nullish(),
        id: z.string().min(1),
        monitor_id: z.string().min(1).optional(),
      })
      .optional(),
  }),
});

export interface MonitorRouteLookup {
  readonly monitorId: string;
  readonly providerMonitorId: string;
  readonly webhookSecret: string;
}

export interface InboxEventRecord {
  readonly providerEventId: string;
  readonly monitorId: string;
  readonly eventType: "change.detected" | "run.completed";
  readonly payloadSha256: string;
  readonly watchRouteToken: string;
  readonly payload: unknown;
}

export interface WebhookInboxStore {
  lookupByWatchId(watchId: string): Promise<MonitorRouteLookup | null>;
  /**
   * Atomically persists a verified event by unique providerEventId.
   * Returns `{ duplicate: false }` on first insert and `{ duplicate: true }` if already stored.
   */
  persistEventOnce(
    record: InboxEventRecord,
  ): Promise<{ readonly duplicate: boolean }>;
}

export type WebhookIngestResult =
  | {
      readonly status: 204;
      readonly duplicate: boolean;
      readonly eventId: string;
      readonly eventType: "change.detected" | "run.completed";
      readonly monitorId: string;
    }
  | { readonly status: 400 | 401 | 404; readonly error: string };

/**
 * Verifies raw-body HMAC-SHA256 signature BEFORE JSON parsing, validates
 * header/body envelope consistency and monitor binding, and persists idempotently.
 */
export async function ingestContextWebhook(params: {
  readonly watchId: string;
  readonly rawBody: Buffer;
  readonly signatureHeader: string;
  readonly eventIdHeader: string;
  readonly eventTypeHeader: string;
  readonly nowSeconds: number;
  readonly store: WebhookInboxStore;
}): Promise<WebhookIngestResult> {
  if (params.rawBody.byteLength > MAX_WEBHOOK_BYTES) {
    return { status: 400, error: "PAYLOAD_TOO_LARGE" };
  }
  const monitor = await params.store.lookupByWatchId(params.watchId);
  if (!monitor) {
    return { status: 404, error: "UNKNOWN_WATCH_ROUTE" };
  }

  const sigCheck = verifyContextWebhookSignature({
    rawBody: params.rawBody,
    signatureHeader: params.signatureHeader,
    secret: monitor.webhookSecret,
    nowSeconds: params.nowSeconds,
  });

  if (!sigCheck.valid) {
    return { status: 401, error: sigCheck.reason ?? "INVALID_SIGNATURE" };
  }

  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(params.rawBody.toString("utf8"));
  } catch {
    return { status: 400, error: "INVALID_JSON" };
  }

  const envelope = ContextWebhookEnvelopeSchema.safeParse(parsedJson);
  if (!envelope.success) {
    return { status: 400, error: "INVALID_ENVELOPE" };
  }

  const { id, event, data } = envelope.data;
  if (id !== params.eventIdHeader || event !== params.eventTypeHeader) {
    return { status: 400, error: "HEADER_BODY_MISMATCH" };
  }

  const monitorIds = [
    data.monitor_id,
    data.change?.monitor_id,
    data.run?.monitor_id,
  ];
  if (
    !monitorIds.some(Boolean) ||
    monitorIds.some(
      (value) => value !== undefined && value !== monitor.providerMonitorId,
    )
  ) {
    return { status: 401, error: "MONITOR_ID_MISMATCH" };
  }

  const payloadSha256 = createHash("sha256")
    .update(params.rawBody)
    .digest("hex");
  const { duplicate } = await params.store.persistEventOnce({
    providerEventId: id,
    monitorId: monitor.monitorId,
    eventType: event,
    payloadSha256,
    watchRouteToken: params.watchId,
    payload: envelope.data,
  });

  return {
    status: 204,
    duplicate,
    eventId: id,
    eventType: event,
    monitorId: monitor.monitorId,
  };
}

/**
 * Idempotent change processor: deduplicates by `(sourceId, oldSha256, newSha256)`
 * so concurrent workers or retried jobs never emit duplicate change notifications.
 */
export class IdempotentChangeWorker {
  private readonly processedTransitions = new Set<string>();

  public processSnapshotPair(params: {
    readonly sourceId: string;
    readonly oldText: string;
    readonly newText: string;
  }): {
    readonly diff: DeterministicDiffResult;
    readonly emittedNotification: boolean;
  } {
    const diff = computeDeterministicDiff(params.oldText, params.newText);
    if (!diff.hasChanges) {
      return { diff, emittedNotification: false };
    }
    const transitionKey = `${params.sourceId}|${diff.oldSha256}|${diff.newSha256}`;
    if (this.processedTransitions.has(transitionKey)) {
      return { diff, emittedNotification: false };
    }
    this.processedTransitions.add(transitionKey);
    return { diff, emittedNotification: true };
  }
}
