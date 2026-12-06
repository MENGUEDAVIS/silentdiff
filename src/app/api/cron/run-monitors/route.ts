import { NextResponse } from "next/server";
import { IdempotentEmailDispatcher } from "@/adapters/email";
import {
  InMemoryBaselineStore,
  createEmailProviderFromConfig,
  createExplainerFromConfig,
} from "@/application/change-pipeline";
import { loadConfig, type AppConfig } from "@/config";
import {
  createCronRunMonitorsHandler,
  runScheduledMonitorCycle,
} from "@/worker/run-monitors";

export const runtime = "nodejs";

type ConfigWithCronSecret = AppConfig & {
  readonly cronSecret?: string;
};

const defaultBaselineStore = new InMemoryBaselineStore();

export async function POST(request: Request): Promise<NextResponse> {
  const config = loadConfig() as ConfigWithCronSecret;
  const cronSecret = config.cronSecret ?? "";

  const emailProvider = createEmailProviderFromConfig(config);
  const handler = createCronRunMonitorsHandler({
    cronSecret,
    runCycle: () =>
      runScheduledMonitorCycle({
        baselineStore: defaultBaselineStore,
        explainer: createExplainerFromConfig(config),
        emailDispatcher: new IdempotentEmailDispatcher(emailProvider),
        emailProvider,
        appBaseUrl: config.appBaseUrl,
      }),
  });

  const result = await handler(request);
  return NextResponse.json(result.body, { status: result.status });
}
