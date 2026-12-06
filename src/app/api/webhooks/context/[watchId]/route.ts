import { NextResponse } from "next/server";
import {
  ingestContextWebhook,
  type WebhookInboxStore,
} from "@/worker/webhook-processor";

// Placeholder store until PostgreSQL repository wiring is connected in Phase 4b.
// Always fails closed (404) for unknown watchIds.
const defaultInboxStore: WebhookInboxStore = {
  async lookupByWatchId() {
    return null;
  },
  async persistEventOnce() {
    return { duplicate: false };
  },
};

export async function POST(
  request: Request,
  context: { params: Promise<{ watchId: string }> },
) {
  const { watchId } = await context.params;
  // Read raw request bytes BEFORE any JSON parsing (required for HMAC-SHA256 verification).
  const rawBuffer = Buffer.from(await request.arrayBuffer());

  const result = await ingestContextWebhook({
    watchId,
    rawBody: rawBuffer,
    signatureHeader: request.headers.get("x-context-signature") ?? "",
    eventIdHeader: request.headers.get("x-context-id") ?? "",
    eventTypeHeader: request.headers.get("x-context-event") ?? "",
    nowSeconds: Math.floor(Date.now() / 1000),
    store: defaultInboxStore,
  });

  if (result.status === 204) {
    return new NextResponse(null, { status: 204 });
  }

  return NextResponse.json({ error: result.error }, { status: result.status });
}
