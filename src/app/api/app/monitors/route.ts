import { requestSession } from "@/application/request-session";
import { isSameOriginJson } from "@/application/http";
import { NextResponse } from "next/server";
import { z } from "zod";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import { relatedPolicy } from "@/adapters/discovery-context-dev";
import { eligibleSavedDocument } from "@/application/saved-candidates";
import {
  activateSelectedDocuments,
  type MonitorActivationDocument,
} from "@/application/monitor-activation";
import {
  addUserSubscription,
  demoCatalogueSources,
  getAdminSettings,
} from "@/application/runtime-state";
import { loadConfig } from "@/config";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { RepositoryError } from "@/db/repository";
import { getRuntimePostgresRepository } from "@/db/runtime";

const RequestSchema = z.object({
  enableEmailAlerts: z.literal(true).optional(),
  documentIds: z
    .array(z.string().trim().min(1).max(128))
    .min(1)
    .max(3)
    .refine((ids) => new Set(ids).size === ids.length),
});

export async function POST(request: Request): Promise<NextResponse> {
  const config = loadConfig();
  const session = await requestSession(config, { request, checkAccount: true });
  if (!session || session.role !== "user") {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  if (
    parsed.data.enableEmailAlerts &&
    !isSameOriginJson(request, config.appBaseUrl)
  )
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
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
  if (config.demoMode)
    for (const source of demoCatalogueSources())
      staticById.set(source.id, source);
  const unknownIds = parsed.data.documentIds.filter(
    (id) => !staticById.has(id),
  );
  if (config.demoMode) {
    if (unknownIds.length)
      return NextResponse.json(
        { error: "DISCOVERY_CANDIDATE_NOT_FOUND" },
        { status: 404 },
      );
    if (getAdminSettings().killSwitchActive)
      return NextResponse.json(
        { error: "KILL_SWITCH_ACTIVE" },
        { status: 423 },
      );
    const failed: { sourceUrl: string; code: string }[] = [];
    const activated = parsed.data.documentIds.flatMap((id) => {
      const doc = staticById.get(id);
      if (!doc) return [];
      const subscription = addUserSubscription({
        ...doc,
        userId: session.userId,
      });
      if (!subscription) {
        failed.push({ sourceUrl: doc.sourceUrl, code: "KILL_SWITCH_ACTIVE" });
        return [];
      }
      return [{ sourceUrl: subscription.sourceUrl, subscription }];
    });
    return NextResponse.json(
      { activated, failed, simulated: true },
      { status: failed.length ? 207 : 201 },
    );
  }
  if (!config.contextDevApiKey)
    return NextResponse.json(
      { error: "CONTEXT_DEV_NOT_CONFIGURED" },
      { status: 503 },
    );
  const repository = getRuntimePostgresRepository();
  try {
    const discovered = unknownIds.length
      ? await repository.getDiscoveredDocumentsByIds(unknownIds)
      : [];
    const discoveredById = new Map(
      discovered.filter(eligibleSavedDocument).map((document) => [
        document.id,
        {
          companyName: document.companyName,
          domain: document.domain,
          documentTitle: document.documentTitle,
          category: document.category,
          sourceUrl: document.canonicalUrl,
          verifyPolicy:
            !document.curated &&
            !document.direct &&
            !!relatedPolicy(document.category),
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
    const result = await activateSelectedDocuments({
      repository,
      provider,
      userId: session.userId,
      config,
      enableEmailAlerts: parsed.data.enableEmailAlerts,
      documents: documents.filter(
        (document): document is MonitorActivationDocument =>
          document !== undefined,
      ),
    });

    const { activated, failed } = result;
    return NextResponse.json(
      { activated, failed, alertsEnabled: result.alertsEnabled },
      {
        status: failed.length > 0 ? 207 : 201,
      },
    );
  } catch (error) {
    if (error instanceof RepositoryError) {
      if (error.code === "SUBSCRIPTION_LIMIT")
        return NextResponse.json({ error: error.code }, { status: 409 });
      const status =
        error.code === "EMAIL_VERIFICATION_REQUIRED"
          ? 403
          : error.code === "INVALID_INPUT"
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
        error: "MONITOR_ACTIVATION_FAILED",
      },
      { status: 502 },
    );
  }
}
