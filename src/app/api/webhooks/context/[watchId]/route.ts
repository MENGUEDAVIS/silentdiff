import { NextResponse } from "next/server";
import { IdempotentEmailDispatcher } from "@/adapters/email";
import {
  createEmailProviderFromConfig,
  createExplainerFromConfig,
  processObservedDocumentCapture,
} from "@/application/change-pipeline";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";
import { ingestContextWebhook } from "@/worker/webhook-processor";

export const runtime = "nodejs";

export async function POST(
  request: Request,
  context: { params: Promise<{ watchId: string }> },
) {
  const { watchId } = await context.params;
  const config = loadConfig();
  if (config.demoMode) {
    return NextResponse.json(
      { error: "MONITORING_DISABLED_IN_DEMO" },
      { status: 503 },
    );
  }
  const repository = getRuntimePostgresRepository();
  const state = new PostgresMonitorState(repository, config.sessionSecret);
  // Read raw request bytes BEFORE any JSON parsing (required for HMAC-SHA256 verification).
  const rawBuffer = Buffer.from(await request.arrayBuffer());

  const result = await ingestContextWebhook({
    watchId,
    rawBody: rawBuffer,
    signatureHeader: request.headers.get("x-context-signature") ?? "",
    eventIdHeader: request.headers.get("x-context-id") ?? "",
    eventTypeHeader: request.headers.get("x-context-event") ?? "",
    nowSeconds: Math.floor(Date.now() / 1000),
    store: state,
  });

  if (result.status === 204) {
    if (result.duplicate) {
      const currentStatus = await repository.getContextWebhookEventStatus(
        result.eventId,
      );
      if (currentStatus === "processed") {
        return new NextResponse(null, { status: 204 });
      }
    }

    const event = await repository.claimContextWebhookEvent(result.eventId);
    if (!event) {
      const currentStatus = await repository.getContextWebhookEventStatus(
        result.eventId,
      );
      if (currentStatus === "processed") {
        return new NextResponse(null, { status: 204 });
      }
      return NextResponse.json(
        { error: "WEBHOOK_PROCESSING_BUSY" },
        { status: 503 },
      );
    }
    try {
      if (event.eventType === "change.detected") {
        const source = await repository.getSharedSource(event.sourceId);
        if (!source) {
          throw new Error("Context.dev event references a missing source.");
        }
        if (source.status === "active") {
          await repository.withContextMonitorLocks(
            [source.canonicalUrl],
            async (locked) => {
              const state = new PostgresMonitorState(
                locked,
                config.sessionSecret,
              );
              if ((await locked.getInstanceSettings()).killSwitchActive) {
                throw new Error("Monitoring suspended.");
              }
              const snapshot = await fetchPublicDocumentSafely(
                source.canonicalUrl,
              );
              const emailProvider = createEmailProviderFromConfig(config);
              const outcome = await processObservedDocumentCapture({
                source: {
                  sourceId: source.id,
                  companyName: source.companyName,
                  documentTitle: source.documentTitle,
                  sourceUrl: source.canonicalUrl,
                },
                httpStatus: snapshot.httpStatus,
                rawHtml: snapshot.rawHtml,
                extractedText: snapshot.extractedText,
                provenance: snapshot.provenance,
                extractionConfig: {
                  javascriptRendered: snapshot.javascriptRendered ?? false,
                  browserActionsUsed: false,
                },
                baselineStore: state,
                subscriberDirectory: state,
                explainer: createExplainerFromConfig(config),
                emailDispatcher: new IdempotentEmailDispatcher(emailProvider),
                emailProvider,
                appBaseUrl: config.appBaseUrl,
              });
              if (
                outcome.status === "change_detected" &&
                outcome.deliveryReport.failed > 0
              ) {
                await state.saveBaseline(source.id, outcome.previousBaseline);
                throw new Error(
                  "One or more change alerts failed; Context.dev should retry this event.",
                );
              }
            },
            { reserveCapacityLock: false },
          );
        }
      }
      await repository.completeContextWebhookEvent(result.eventId);
      return new NextResponse(null, { status: 204 });
    } catch (error) {
      const message =
        error instanceof Error
          ? error.message
          : "Unknown webhook processing error.";
      await repository.failContextWebhookEvent(result.eventId, message);
      console.error("Context.dev monitor event processing failed.", error);
      return NextResponse.json(
        { error: "WEBHOOK_PROCESSING_FAILED" },
        { status: 503 },
      );
    }
  }

  return NextResponse.json({ error: result.error }, { status: result.status });
}
