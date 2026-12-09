import { randomBytes } from "node:crypto";
import type { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import { encryptMonitorWebhookSecret } from "@/application/monitor-secrets";
import {
  RepositoryError,
  type PostgresRepository,
  type UserSubscriptionRecord,
} from "@/db/repository";
import { validateAndNormalizePublicUrl } from "@/domain/url";

export interface MonitorActivationDocument {
  readonly companyName: string;
  readonly domain: string;
  readonly documentTitle: string;
  readonly category:
    "tos" | "privacy" | "pricing" | "api" | "licenses" | "other";
  readonly sourceUrl: string;
  readonly logoUrl?: string;
  readonly invertInDark?: boolean;
}

export interface MonitorActivationSuccess {
  readonly sourceUrl: string;
  readonly subscription: UserSubscriptionRecord;
  readonly sourceId: string;
  readonly monitorId: string;
  readonly monitorCreated: boolean;
}

export interface MonitorActivationFailure {
  readonly sourceUrl: string;
  readonly code: string;
}

export type MonitorActivationRepository = Pick<
  PostgresRepository,
  | "withContextMonitorLocks"
  | "getContextMonitorBinding"
  | "assertContextMonitorCapacity"
  | "subscribeUserToSource"
  | "setContextMonitorState"
>;

export type MonitorActivationProvider = Pick<
  ContextDevMonitorProvider,
  | "getActiveMonitorCount"
  | "createMonitor"
  | "resumeMonitor"
  | "pauseMonitor"
  | "deleteMonitor"
>;

export async function activateMonitorsForUser(params: {
  readonly repository: MonitorActivationRepository;
  readonly provider: MonitorActivationProvider;
  readonly userId: string;
  readonly appBaseUrl: string;
  readonly applicationSecret: string;
  readonly documents: readonly MonitorActivationDocument[];
}): Promise<{
  readonly activated: readonly MonitorActivationSuccess[];
  readonly failed: readonly MonitorActivationFailure[];
}> {
  const documents = params.documents.map((document) => ({
    ...document,
    sourceUrl: validateAndNormalizePublicUrl(document.sourceUrl).canonicalUrl,
  }));
  const uniqueDocuments = [
    ...new Map(
      documents.map((document) => [document.sourceUrl, document]),
    ).values(),
  ];

  return params.repository.withContextMonitorLocks(
    uniqueDocuments.map((document) => document.sourceUrl),
    async () => {
      const bindings = await Promise.all(
        uniqueDocuments.map(async (document) => ({
          document,
          binding: await params.repository.getContextMonitorBinding(
            document.sourceUrl,
          ),
        })),
      );
      const newMonitorCount = bindings.filter(
        ({ binding }) =>
          binding.monitorId === null || binding.state === "paused",
      ).length;
      await params.repository.assertContextMonitorCapacity(newMonitorCount);

      if (newMonitorCount > 0) {
        const upstream = await params.provider.getActiveMonitorCount();
        if (upstream.used + newMonitorCount > upstream.limit) {
          throw new RepositoryError(
            "BUDGET_EXCEEDED",
            "Context.dev has reached its active monitor limit.",
          );
        }
      }

      const activated: MonitorActivationSuccess[] = [];
      const failed: MonitorActivationFailure[] = [];
      for (const { document, binding } of bindings) {
        let providerMonitorId: string | undefined;
        let resumedMonitorId: string | undefined;
        try {
          let contextMonitorId = binding.monitorId;
          let watchToken = binding.watchToken;
          let encryptedWebhookSecret = binding.encryptedWebhookSecret;
          let monitorCreated = false;

          if (contextMonitorId) {
            if (
              !["active", "paused"].includes(binding.state) ||
              !watchToken ||
              !encryptedWebhookSecret
            ) {
              throw new RepositoryError(
                "INTERNAL_ERROR",
                "Stored Context.dev monitor binding is incomplete.",
              );
            }
            if (binding.state === "paused") {
              if (!binding.sourceId) {
                throw new RepositoryError(
                  "INTERNAL_ERROR",
                  "Stored Context.dev monitor has no local source.",
                );
              }
              await params.provider.resumeMonitor(contextMonitorId);
              resumedMonitorId = contextMonitorId;
              await params.repository.setContextMonitorState(
                binding.sourceId,
                "active",
              );
            }
          } else {
            watchToken = `watch_${randomBytes(24).toString("hex")}`;
            const monitor = await params.provider.createMonitor({
              name: `${document.companyName} · ${document.documentTitle}`,
              canonicalUrl: document.sourceUrl,
              webhookUrl: `${params.appBaseUrl.replace(/\/+$/, "")}/api/webhooks/context/${watchToken}`,
              intervalDays: 1,
              tags: ["silentdiff", document.category],
            });
            providerMonitorId = monitor.providerMonitorId;
            if (monitor.status !== "active") {
              throw new RepositoryError(
                "INTERNAL_ERROR",
                "Context.dev created the monitor in a non-active state.",
              );
            }
            contextMonitorId = monitor.providerMonitorId;
            encryptedWebhookSecret = encryptMonitorWebhookSecret(
              monitor.webhookSecret,
              params.applicationSecret,
              watchToken,
            );
            monitorCreated = true;
          }

          const result = await params.repository.subscribeUserToSource({
            userId: params.userId,
            companyName: document.companyName,
            domain: document.domain,
            documentTitle: document.documentTitle,
            category: document.category,
            sourceUrl: document.sourceUrl,
            logoUrl: document.logoUrl,
            invertInDark: document.invertInDark,
            contextMonitorId,
            contextWatchToken: watchToken ?? undefined,
            contextWebhookSecretEncrypted: encryptedWebhookSecret ?? undefined,
          });
          activated.push({
            sourceUrl: result.sharedSource.canonicalUrl,
            subscription: result.subscription,
            sourceId: result.sharedSource.id,
            monitorId: contextMonitorId,
            monitorCreated,
          });
        } catch (error) {
          if (providerMonitorId) {
            try {
              await params.provider.deleteMonitor(providerMonitorId);
            } catch (cleanupError) {
              console.error(
                "Failed to clean up an unbound Context.dev monitor.",
                cleanupError,
              );
            }
          } else if (resumedMonitorId && binding.sourceId) {
            try {
              await params.provider.pauseMonitor(resumedMonitorId);
              await params.repository.setContextMonitorState(
                binding.sourceId,
                "paused",
              );
            } catch (cleanupError) {
              console.error(
                "Failed to restore a paused Context.dev monitor.",
                cleanupError,
              );
            }
          }
          failed.push({
            sourceUrl: document.sourceUrl,
            code:
              error instanceof RepositoryError
                ? error.code
                : "MONITOR_ACTIVATION_FAILED",
          });
        }
      }
      return { activated, failed };
    },
  );
}
