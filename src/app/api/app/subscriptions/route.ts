import { cookies } from "next/headers";
import { NextResponse } from "next/server";
import { z } from "zod";
import { resolveCompanyIcon } from "@/adapters/brand-context-dev";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import {
  activateMonitorsForUser,
  type MonitorActivationDocument,
} from "@/application/monitor-activation";
import { SESSION_COOKIE_NAME, verifySessionToken } from "@/application/auth";
import {
  addUserSubscription,
  getAdminSettings,
  listUserSubscriptions,
  mutateUserSubscription,
} from "@/application/runtime-state";
import {
  initializeActivatedMonitorBaseline,
  initializeContextMonitorBaseline,
} from "@/application/monitor-initialization";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import { loadConfig } from "@/config";
import { RepositoryError } from "@/db/repository";
import { getRuntimePostgresRepository } from "@/db/runtime";
import { toLiveSubscription } from "@/application/subscription-view";

async function requireUser() {
  const cookieStore = await cookies();
  const rawToken = cookieStore.get(SESSION_COOKIE_NAME)?.value;
  const config = loadConfig();
  return verifySessionToken(
    rawToken,
    config.sessionSecret,
    Math.floor(Date.now() / 1000),
  );
}

const CreateSubSchema = z.object({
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
  action: z.enum(["renew", "cancel", "toggle_pause"]),
});

export async function GET() {
  const session = await requireUser();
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
  const session = await requireUser();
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
    if (!config.demoMode) {
      if (!config.contextDevApiKey) {
        return NextResponse.json(
          { error: "CONTEXT_DEV_NOT_CONFIGURED" },
          { status: 503 },
        );
      }
      const icon = await resolveCompanyIcon(
        parsed.data.domain || parsed.data.sourceUrl,
        config.contextDevApiKey,
      );
      const document: MonitorActivationDocument = {
        companyName: parsed.data.companyName,
        domain: parsed.data.domain,
        documentTitle: parsed.data.documentTitle,
        category: parsed.data.category,
        sourceUrl: parsed.data.sourceUrl,
        logoUrl: icon.logoUrl,
        invertInDark: icon.invertInDark,
      };
      const provider = new ContextDevMonitorProvider({
        apiKey: config.contextDevApiKey,
      });
      const repository = getRuntimePostgresRepository();
      const result = await activateMonitorsForUser({
        repository,
        provider,
        userId: session.userId,
        appBaseUrl: config.appBaseUrl,
        applicationSecret: config.sessionSecret,
        documents: [document],
      });
      const activated = result.activated[0];
      if (!activated) {
        return NextResponse.json(
          { error: result.failed[0]?.code ?? "MONITOR_ACTIVATION_FAILED" },
          { status: 502 },
        );
      }
      await initializeActivatedMonitorBaseline({
        repository,
        state: new PostgresMonitorState(repository, config.sessionSecret),
        provider,
        activation: activated,
        userId: session.userId,
        config,
      });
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
        { subscription: toLiveSubscription(subscription) },
        { status: 201 },
      );
    }
    const icon = await resolveCompanyIcon(
      parsed.data.domain || parsed.data.sourceUrl,
      config.contextDevApiKey,
    );
    const created = addUserSubscription({
      userId: session.userId,
      companyName: parsed.data.companyName,
      domain: parsed.data.domain,
      documentTitle: parsed.data.documentTitle,
      category: parsed.data.category,
      sourceUrl: parsed.data.sourceUrl,
      logoUrl: icon.logoUrl,
      invertInDark: icon.invertInDark,
    });
    return NextResponse.json({ subscription: created }, { status: 201 });
  } catch (err) {
    if (err instanceof RepositoryError) {
      const status =
        err.code === "KILL_SWITCH_ACTIVE"
          ? 423
          : err.code === "BUDGET_EXCEEDED"
            ? 402
            : err.code === "INVALID_INPUT"
              ? 400
              : 503;
      return NextResponse.json({ error: err.code }, { status });
    }
    return NextResponse.json(
      { error: err instanceof Error ? err.message : "FAILED" },
      { status: 409 },
    );
  }
}

export async function PATCH(request: Request) {
  const session = await requireUser();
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
      const repository = getRuntimePostgresRepository();
      const current = (await repository.listUserSubscriptions(session.userId))
        .map(toLiveSubscription)
        .find((subscription) => subscription.id === parsed.data.id);
      if (!current) {
        return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      }
      const updated = await repository.withContextMonitorLocks(
        [current.sourceUrl],
        async () => {
          const binding = await repository.getContextMonitorBinding(
            current.sourceUrl,
          );
          const mutation = await repository.mutateUserSubscription({
            id: parsed.data.id,
            userId: session.userId,
            action: parsed.data.action,
          });
          if (!mutation) return null;
          if (!binding.monitorId) {
            if (
              parsed.data.action === "cancel" ||
              (parsed.data.action === "toggle_pause" &&
                current.status === "active" &&
                mutation.status === "paused")
            ) {
              return mutation;
            }
            await repository.restoreUserSubscription({
              id: current.id,
              userId: session.userId,
              status: current.status,
              expiresAt: current.expiresAt,
            });
            throw new RepositoryError(
              "NOT_FOUND",
              "No Context.dev monitor is bound to this subscription.",
            );
          }
          const monitorId = binding.monitorId;
          if (binding.state === "not_configured") {
            await repository.restoreUserSubscription({
              id: current.id,
              userId: session.userId,
              status: current.status,
              expiresAt: current.expiresAt,
            });
            throw new RepositoryError(
              "INTERNAL_ERROR",
              "Context.dev monitor state is unavailable.",
            );
          }
          const originalMonitorState = binding.state;

          const activeSubscribers =
            await repository.countActiveMonitorSubscribers(
              mutation.sharedSourceId,
            );
          const shouldBeActive = activeSubscribers > 0;
          let provider: ContextDevMonitorProvider | undefined;
          let providerTransitionedToActive: boolean | undefined;
          try {
            if (shouldBeActive && binding.state === "failed") {
              throw new RepositoryError(
                "INTERNAL_ERROR",
                "The Context.dev monitor has failed and cannot be resumed.",
              );
            }
            if (
              binding.monitorId &&
              (shouldBeActive || binding.state === "active") &&
              !config.contextDevApiKey
            ) {
              throw new RepositoryError(
                "NOT_FOUND",
                "Context.dev is not configured for monitor lifecycle changes.",
              );
            }

            if (
              shouldBeActive &&
              binding.state === "paused" &&
              config.contextDevApiKey
            ) {
              provider = new ContextDevMonitorProvider({
                apiKey: config.contextDevApiKey,
              });
              await repository.assertContextMonitorCapacity(1);
              const limits = await provider.getActiveMonitorCount();
              if (limits.used >= limits.limit) {
                throw new RepositoryError(
                  "BUDGET_EXCEEDED",
                  "Context.dev has reached its active monitor limit.",
                );
              }
              await provider.resumeMonitor(monitorId);
              providerTransitionedToActive = true;
              const baseline = await repository.getSharedSourceBaseline(
                mutation.sharedSourceId,
              );
              if (
                !baseline ||
                baseline.quality !== "complete_capture" ||
                !baseline.contentHash ||
                baseline.normalizedText === null
              ) {
                await initializeContextMonitorBaseline({
                  repository,
                  state: new PostgresMonitorState(
                    repository,
                    config.sessionSecret,
                  ),
                  sourceId: mutation.sharedSourceId,
                  config,
                });
              }
              await repository.setContextMonitorState(
                mutation.sharedSourceId,
                "active",
              );
            } else if (
              !shouldBeActive &&
              binding.state === "active" &&
              config.contextDevApiKey
            ) {
              provider = new ContextDevMonitorProvider({
                apiKey: config.contextDevApiKey,
              });
              await provider.pauseMonitor(monitorId);
              providerTransitionedToActive = false;
              await repository.setContextMonitorState(
                mutation.sharedSourceId,
                "paused",
              );
            }
          } catch (error) {
            if (provider && providerTransitionedToActive !== undefined) {
              try {
                if (providerTransitionedToActive) {
                  await provider.pauseMonitor(monitorId);
                } else {
                  await provider.resumeMonitor(monitorId);
                }
                await repository.setContextMonitorState(
                  mutation.sharedSourceId,
                  originalMonitorState,
                );
              } catch (cleanupError) {
                console.error(
                  "Could not restore Context.dev monitor state after a failed subscription update.",
                  cleanupError,
                );
              }
            }
            try {
              await repository.restoreUserSubscription({
                id: current.id,
                userId: session.userId,
                status: current.status,
                expiresAt: current.expiresAt,
              });
            } catch (cleanupError) {
              console.error(
                "Could not restore subscription state after a failed monitor update.",
                cleanupError,
              );
            }
            throw error;
          }
          return mutation;
        },
      );
      if (!updated) {
        return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
      }
      return NextResponse.json({
        subscription: toLiveSubscription(updated),
      });
    } catch (error) {
      if (error instanceof RepositoryError) {
        const status =
          error.code === "KILL_SWITCH_ACTIVE"
            ? 423
            : error.code === "BUDGET_EXCEEDED"
              ? 402
              : error.code === "NOT_FOUND"
                ? 404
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
  const updated = mutateUserSubscription({
    id: parsed.data.id,
    userId: session.userId,
    action: parsed.data.action,
  });
  if (!updated) {
    return NextResponse.json({ error: "NOT_FOUND" }, { status: 404 });
  }
  return NextResponse.json({ subscription: updated });
}
