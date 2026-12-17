import { UnsafeUrlError } from "@/domain/url";
import { isSameOriginJson } from "@/application/http";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveCompanyIcon } from "@/adapters/brand-context-dev";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import {
  activateSelectedDocuments,
  type MonitorActivationDocument,
} from "@/application/monitor-activation";
import { requestSession } from "@/application/request-session";
import {
  addUserSubscription,
  getAdminSettings,
  listUserSubscriptions,
  mutateUserSubscription,
} from "@/application/runtime-state";
import {
  monitorProvider,
  updateSubscription,
} from "@/application/monitor-lifecycle";
import { loadConfig } from "@/config";
import { RepositoryError } from "@/db/repository";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { toLiveSubscription } from "@/application/subscription-view";

const CreateSubSchema = z.object({
  enableEmailAlerts: z.literal(true).optional(),
  companyName: z.string().trim().min(1).max(120),
  domain: z.string().trim().max(200).optional().default(""),
  documentTitle: z.string().trim().min(1).max(160),
  category: z
    .enum(["tos", "privacy", "pricing", "api", "licenses", "other"])
    .optional()
    .default("pricing"),
  sourceUrl: z.string().trim().url(),
});

const PatchSubSchema = z.object({
  id: z.string().min(1),
  action: z.enum(["renew", "cancel", "pause", "resume", "toggle_pause"]),
});

export async function GET(request: Request) {
  const session = await requestSession(loadConfig(), {
    request,
    checkAccount: true,
  });
  if (!session) {
    return NextResponse.json(
      { error: "UNAUTHORIZED", message: "Authentication is required." },
      { status: 401 },
    );
  }
  if (session.role !== "user") {
    return NextResponse.json(
      {
        error: "FORBIDDEN",
        message: "Admin sessions cannot access standard user workspace.",
      },
      { status: 403 },
    );
  }
  const config = loadConfig();
  if (!config.demoMode) {
    try {
      const repository = getRuntimePostgresRepository();
      const [subscriptions, settings] = await Promise.all([
        repository.listUserSubscriptions(session.userId),
        repository.getInstanceSettings(),
      ]);
      return NextResponse.json({
        userId: session.userId,
        subscriptions: subscriptions.map(toLiveSubscription),
        globalKillSwitch: settings.killSwitchActive,
      });
    } catch (error) {
      console.error("Could not load persisted user subscriptions.", error);
      return NextResponse.json(
        { error: "SUBSCRIPTIONS_UNAVAILABLE" },
        { status: 503 },
      );
    }
  }
  return NextResponse.json({
    userId: session.userId,
    subscriptions: listUserSubscriptions(session.userId),
    globalKillSwitch: getAdminSettings().killSwitchActive,
  });
}

export async function POST(request: Request) {
  const session = await requestSession(loadConfig(), {
    request,
    checkAccount: true,
  });
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (session.role !== "user") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = CreateSubSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }

  try {
    const config = loadConfig();
    if (
      parsed.data.enableEmailAlerts &&
      !isSameOriginJson(request, config.appBaseUrl)
    )
      return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
    const icon = resolveCompanyIcon(parsed.data.sourceUrl);
    if (!config.demoMode) {
      if (!config.contextDevApiKey) {
        return NextResponse.json(
          { error: "CONTEXT_DEV_NOT_CONFIGURED" },
          { status: 503 },
        );
      }
      const document: MonitorActivationDocument = {
        companyName: parsed.data.companyName,
        domain: parsed.data.domain,
        documentTitle: parsed.data.documentTitle,
        category: parsed.data.category,
        sourceUrl: parsed.data.sourceUrl,
        ...icon,
      };
      const provider = new ContextDevMonitorProvider({
        apiKey: config.contextDevApiKey,
      });
      const repository = getRuntimePostgresRepository();
      const result = await activateSelectedDocuments({
        repository,
        provider,
        userId: session.userId,
        config,
        enableEmailAlerts: parsed.data.enableEmailAlerts,
        documents: [document],
      });
      const activated = result.activated[0];
      if (!activated) {
        return NextResponse.json(
          { error: result.failed[0]?.code ?? "MONITOR_ACTIVATION_FAILED" },
          { status: 502 },
        );
      }
      const subscription = await getRuntimePostgresRepository()
        .listUserSubscriptions(session.userId)
        .then((items) =>
          items.find((item) => item.id === activated.subscription.id),
        );
      if (!subscription) {
        throw new RepositoryError(
          "NOT_FOUND",
          "Activated subscription could not be reloaded.",
        );
      }
      return NextResponse.json(
        {
          subscription: toLiveSubscription(subscription),
          alertsEnabled: result.alertsEnabled,
        },
        { status: 201 },
      );
    }
    const created = addUserSubscription({
      userId: session.userId,
      companyName: parsed.data.companyName,
      domain: parsed.data.domain,
      documentTitle: parsed.data.documentTitle,
      category: parsed.data.category,
      sourceUrl: parsed.data.sourceUrl,
      ...icon,
    });
    if (!created)
      return NextResponse.json(
        { error: "KILL_SWITCH_ACTIVE" },
        { status: 423 },
      );
    return NextResponse.json({ subscription: created }, { status: 201 });
  } catch (err) {
    if (err instanceof RepositoryError) {
      if (err.code === "SUBSCRIPTION_LIMIT")
        return NextResponse.json({ error: err.code }, { status: 409 });
      const status =
        err.code === "EMAIL_VERIFICATION_REQUIRED"
          ? 403
          : err.code === "KILL_SWITCH_ACTIVE"
            ? 423
            : err.code === "BUDGET_EXCEEDED"
              ? 402
              : err.code === "INVALID_INPUT"
                ? 400
                : 503;
      return NextResponse.json({ error: err.code }, { status });
    }
    if (err instanceof UnsafeUrlError)
      return NextResponse.json(
        {
          error:
            err.code === "URL_FRAGMENT_ROUTE" ? err.code : "INVALID_SOURCE",
        },
        { status: 400 },
      );
    return NextResponse.json(
      { error: "MONITOR_ACTIVATION_FAILED" },
      { status: 503 },
    );
  }
}

export async function PATCH(request: Request) {
  const session = await requestSession(loadConfig(), {
    request,
    checkAccount: true,
  });
  if (!session) {
    return NextResponse.json({ error: "UNAUTHORIZED" }, { status: 401 });
  }
  if (session.role !== "user") {
    return NextResponse.json({ error: "FORBIDDEN" }, { status: 403 });
  }
  const body: unknown = await request.json().catch(() => null);
  const parsed = PatchSubSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "INVALID_INPUT" }, { status: 400 });
  }
  const config = loadConfig();
  if (!config.demoMode) {
    try {
      const updated = await updateSubscription({
        ...parsed.data,
        userId: session.userId,
        config,
        repository: getRuntimePostgresRepository(),
        provider: monitorProvider(config),
      });
      if (!updated) {
        return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      }
      return NextResponse.json({
        subscription: toLiveSubscription(updated),
      });
    } catch (error) {
      if (error instanceof RepositoryError) {
        if (error.code === "SUBSCRIPTION_LIMIT")
          return NextResponse.json({ error: error.code }, { status: 409 });
        const status =
          error.code === "KILL_SWITCH_ACTIVE"
            ? 423
            : error.code === "BUDGET_EXCEEDED"
              ? 402
              : error.code === "NOT_FOUND"
                ? 404
                : error.code === "EMAIL_VERIFICATION_REQUIRED"
                  ? 403
                  : error.code === "INVALID_INPUT"
                    ? 409
                    : 503;
        return NextResponse.json({ error: error.code }, { status });
      }
      console.error("Could not update persisted user subscription.", error);
      return NextResponse.json(
        { error: "SUBSCRIPTION_UPDATE_FAILED" },
        { status: 503 },
      );
    }
  }
  const current = listUserSubscriptions(session.userId).find(
    (s) => s.id === parsed.data.id,
  );
  const updated = mutateUserSubscription({
    id: parsed.data.id,
    userId: session.userId,
    action:
      parsed.data.action === "toggle_pause"
        ? current?.status === "paused"
          ? "resume"
          : "pause"
        : parsed.data.action,
  });
  if (!updated) {
    if (current?.monitoringStatus === "paused")
      return NextResponse.json(
        { error: "KILL_SWITCH_ACTIVE" },
        { status: 423 },
      );
    if (current)
      return NextResponse.json({ error: "MONITOR_INACTIVE" }, { status: 409 });
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ subscription: updated });
}
