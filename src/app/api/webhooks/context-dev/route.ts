import { NextResponse } from "next/server";
import { IdempotentEmailDispatcher } from "@/adapters/email";
import {
  InMemoryBaselineStore,
  createContextDevWebhookHandler,
  createEmailProviderFromConfig,
  createExplainerFromConfig,
} from "@/application/change-pipeline";
import { loadConfig, type AppConfig } from "@/config";

export const runtime = "nodejs";

type ConfigWithWebhookSecret = AppConfig & {
  readonly contextDevWebhookSecret?: string;
};

const defaultBaselineStore = new InMemoryBaselineStore();
const defaultSeenDeliveryIds = new Set<string>();

export async function POST(request: Request): Promise<NextResponse> {
  const config = loadConfig() as ConfigWithWebhookSecret;
  const webhookSecret = config.contextDevWebhookSecret ?? "";

  const emailProvider = createEmailProviderFromConfig(config);
  const handler = createContextDevWebhookHandler({
    webhookSecret,
    baselineStore: defaultBaselineStore,
    explainer: createExplainerFromConfig(config),
    emailDispatcher: new IdempotentEmailDispatcher(emailProvider),
    emailProvider,
    appBaseUrl: config.appBaseUrl,
    seenDeliveryIds: defaultSeenDeliveryIds,
  });

  const result = await handler(request);
  return NextResponse.json(result.body, { status: result.status });
}
