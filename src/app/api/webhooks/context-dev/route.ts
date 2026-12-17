import { NextResponse } from "next/server";
import {
  IdempotentEmailDispatcher,
  LocalEmailProvider,
} from "@/adapters/email";
import {
  InMemoryBaselineStore,
  createContextDevWebhookHandler,
} from "@/application/change-pipeline";
import { loadConfig } from "@/config";

export const runtime = "nodejs";

const defaultBaselineStore = new InMemoryBaselineStore();
const defaultSeenDeliveryIds = new Set<string>();

export async function POST(request: Request): Promise<NextResponse> {
  const config = loadConfig();
  if (!config.demoMode)
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  const webhookSecret = config.contextDevWebhookSecret ?? "";

  const emailProvider = new LocalEmailProvider();
  const handler = createContextDevWebhookHandler({
    webhookSecret,
    baselineStore: defaultBaselineStore,
    emailDispatcher: new IdempotentEmailDispatcher(emailProvider),
    emailProvider,
    appBaseUrl: config.appBaseUrl,
    seenDeliveryIds: defaultSeenDeliveryIds,
  });

  const result = await handler(request);
  return NextResponse.json(result.body, { status: result.status });
}
