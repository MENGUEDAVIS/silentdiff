import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import {
  activateMonitorsForUser,
  type MonitorActivationDocument,
} from "@/application/monitor-activation";
import { initializeActivatedMonitorBaseline } from "@/application/monitor-initialization";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import { loadConfig } from "@/config";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { RepositoryError } from "@/db/repository";
import { getRuntimePostgresRepository } from "@/db/runtime";

const RequestSchema = z.object({
  documentIds: z
    .array(z.string().trim().min(1).max(128))
    .min(1)
    .max(3)
    .refine((ids) => new Set(ids).size === ids.length),
});

export async function POST(request: Request): Promise<NextResponse> {
  const config = loadConfig();
  const cookieStore = await cookies();
  const session = verifySessionToken(
    cookieStore.get(SESSION_COOKIE_NAME)?.value,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
  if (!session || session.role !== "user") {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (config.demoMode) {
    return NextResponse.json(
      { error: "MONITORING_DISABLED_IN_DEMO" },
      { status: 503 },
    );
  }
  if (!config.contextDevApiKey) {
    return NextResponse.json(
      { error: "CONTEXT_DEV_NOT_CONFIGURED" },
      { status: 503 },
    );
  }

  const body: unknown = await request.json().catch(() => null);
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  const repository = getRuntimePostgresRepository();
  const staticById = new Map<string, MonitorActivationDocument>();
  for (const company of PUBLIC_CATALOGUE_COMPANIES) {
    for (const document of company.documents) {
      staticById.set(document.id, {
        companyName: company.name,
        domain: company.domain,
        documentTitle: document.title,
        category: document.category,
        sourceUrl: document.officialUrl,
        logoUrl: company.logoUrl,
        invertInDark: company.invertInDark,
      });
    }
  }
  const unknownIds = parsed.data.documentIds.filter(
    (id) => !staticById.has(id),
  );
  try {
    const discovered = unknownIds.length
      ? await repository.getDiscoveredDocumentsByIds(unknownIds)
      : [];
    const discoveredById = new Map(
      discovered.map((document) => [
        document.id,
        {
          companyName: document.companyName,
          domain: document.domain,
          documentTitle: document.documentTitle,
          category: document.category,
          sourceUrl: document.canonicalUrl,
        } satisfies MonitorActivationDocument,
      ]),
    );
    const documents = parsed.data.documentIds.map(
      (id) => staticById.get(id) ?? discoveredById.get(id),
    );
    if (documents.some((document) => !document)) {
      return NextResponse.json(
        { error: "DISCOVERY_CANDIDATE_NOT_FOUND" },
        { status: 404 },
      );
    }

    const provider = new ContextDevMonitorProvider({
      apiKey: config.contextDevApiKey,
    });
    const result = await activateMonitorsForUser({
      repository,
      provider,
      userId: session.userId,
      appBaseUrl: config.appBaseUrl,
      applicationSecret: config.sessionSecret,
      documents: documents.filter(
        (document): document is MonitorActivationDocument =>
          document !== undefined,
      ),
    });

    const state = new PostgresMonitorState(repository, config.sessionSecret);
    const activated = [];
    const failed = [...result.failed];
    for (const activation of result.activated) {
      try {
        await initializeActivatedMonitorBaseline({
          repository,
          state,
          provider,
          activation,
          userId: session.userId,
          config,
        });
        activated.push(activation);
      } catch (error) {
        console.error(
          "Initial baseline capture failed for a selected monitor.",
          error,
        );
        failed.push({
          sourceUrl: activation.sourceUrl,
          code: "INITIAL_BASELINE_UNAVAILABLE",
        });
      }
    }

    return NextResponse.json(
      { activated, failed },
      {
        status: failed.length > 0 ? 207 : 201,
      },
    );
  } catch (error) {
    if (error instanceof RepositoryError) {
      const status =
        error.code === "INVALID_INPUT"
          ? 400
          : error.code === "BUDGET_EXCEEDED"
            ? 402
            : error.code === "KILL_SWITCH_ACTIVE"
              ? 423
              : error.code === "NOT_FOUND"
                ? 503
                : 500;
      return NextResponse.json({ error: error.code }, { status });
    }
    console.error("Context.dev monitor activation failed.", error);
    return NextResponse.json(
      {
        error:
          error instanceof Error ? error.message : "MONITOR_ACTIVATION_FAILED",
      },
      { status: 502 },
    );
  }
}
