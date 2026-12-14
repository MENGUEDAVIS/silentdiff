import { readWebhookBody } from "@/application/webhook-body";
import { NextResponse, after } from "next/server";
import { deliverPendingChanges } from "@/application/deliver-changes";
import { processStoredEvent } from "@/worker/persisted-webhooks";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import { loadConfig } from "@/config";
import { getRuntimePostgresRepository } from "@/db/runtime";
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
  try {
    const rawBuffer = await readWebhookBody(request);
    if (!rawBuffer)
      return NextResponse.json({ error: "PAYLOAD_TOO_LARGE" }, { status: 400 });
    const result = await ingestContextWebhook({
      watchId,
      rawBody: rawBuffer,
      signatureHeader: request.headers.get("x-context-signature") ?? "",
      eventIdHeader: request.headers.get("x-context-id") ?? "",
      eventTypeHeader: request.headers.get("x-context-event") ?? "",
      nowSeconds: Math.floor(Date.now() / 1000),
      store: state,
    });

    if (result.status !== 204)
      return NextResponse.json(
        { error: result.error },
        { status: result.status },
      );
    // The signed inbox row is durable. Finish slow work after acknowledging the provider.
    // The scheduled worker also claims unfinished deliveries if this process exits.
    after(async () => {
      try {
        if (await processStoredEvent(repository, config, result.eventId)) {
          await deliverPendingChanges(repository, config, {
            sourceId: result.monitorId,
          });
        }
      } catch {
        console.error(
          "Webhook processing interrupted. Pending work will be retried.",
        );
      }
    });
    return new NextResponse(null, { status: 204 });
  } catch {
    return NextResponse.json({ error: "WEBHOOK_UNAVAILABLE" }, { status: 503 });
  }
}
