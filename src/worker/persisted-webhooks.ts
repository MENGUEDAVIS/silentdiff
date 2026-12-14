import { checkSource } from "@/application/check-source";
import type { AppConfig } from "@/config";
import type { PostgresRepository } from "@/db/repository";
import type { FetchedDocumentSnapshot } from "@/worker/run-monitors";
import { ContextWebhookEnvelopeSchema } from "@/worker/webhook-processor";

export async function processStoredEvent(
  repository: PostgresRepository,
  config: AppConfig,
  deliveryId: string,
  read?: (url: string) => Promise<FetchedDocumentSnapshot>,
) {
  const event = await repository.claimContextWebhookEvent(deliveryId);
  if (!event)
    return (
      (await repository.getContextWebhookEventStatus(deliveryId)) ===
      "processed"
    );
  try {
    const envelope = ContextWebhookEnvelopeSchema.parse(event.payloadJson);
    const changed =
      event.eventType === "change.detected" || envelope.data.change;
    if (
      !changed &&
      envelope.data.run?.status &&
      envelope.data.run.status !== "completed"
    ) {
      await repository.completeContextWebhookEvent(deliveryId);
      return true;
    }
    const result = await checkSource(repository, config, event.sourceId, {
      trigger: changed ? "change" : "heartbeat",
      read,
    });
    if (!result && changed) {
      await repository.deferContextWebhookEvent(deliveryId);
      return true;
    }
    if (result?.status === "preserved_baseline") {
      await repository.failContextWebhookEvent(deliveryId, result.quality);
      return false;
    }
    // A change and every pending email are already durable before acknowledgement.
    await repository.completeContextWebhookEvent(deliveryId);
    return true;
  } catch {
    await repository.failContextWebhookEvent(
      deliveryId,
      "Monitoring attempt failed.",
    );
    return false;
  }
}
