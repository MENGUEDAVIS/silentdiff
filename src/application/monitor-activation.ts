import { ProviderError } from "@/application/ports";
import type { AppConfig } from "@/config";
import { resolvePublicDocument } from "@/adapters/public-document";
import { readPublisherDocument } from "@/adapters/discovery-site";
import type { FetchedDocumentSnapshot } from "@/worker/run-monitors";
import { initializeActivatedMonitorBaseline } from "@/application/monitor-initialization";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import { randomBytes } from "node:crypto";
import {
  creationTag,
  monitorWebhookUrl,
  type ContextDevMonitorProvider,
} from "@/adapters/monitor-context-dev";
import { encryptMonitorWebhookSecret } from "@/application/monitor-secrets";
import {
  RepositoryError,
  type PostgresRepository,
  type UserSubscriptionRecord,
  type SubscribeUserToSourceInput,
  type SharedSourceRecord,
} from "@/db/repository";
import { UnsafeUrlError, validateAndNormalizePublicUrl } from "@/domain/url";

export interface MonitorActivationDocument {
  readonly companyName: string;
  readonly domain: string;
  readonly documentTitle: string;
  readonly category:
    "tos" | "privacy" | "pricing" | "api" | "licenses" | "other";
  readonly sourceUrl: string;
  readonly logoUrl?: string;
  readonly invertInDark?: boolean;
  readonly verifyPolicy?: boolean;
}

export interface MonitorActivationSuccess<T = UserSubscriptionRecord> {
  readonly sourceUrl: string;
  readonly subscription: T;
  readonly sourceId: string;
  readonly monitorId: string | null;
  readonly monitorCreated: boolean;
  readonly monitorResumed?: boolean;
}

export interface MonitorActivationFailure {
  readonly sourceUrl: string;
  readonly code: string;
}

export type MonitorActivationRepository = Pick<
  PostgresRepository,
  | "reserveMonitorCredits"
  | "endUnboundCreation"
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

interface ActivationOptions {
  readonly repository: MonitorActivationRepository;
  readonly provider: MonitorActivationProvider;
  readonly appBaseUrl: string;
  readonly applicationSecret: string;
  readonly useContextChanges?: boolean;
  readonly documents: readonly MonitorActivationDocument[];
  readonly now?: Date;
}

export function activateMonitorsForUser(
  params: ActivationOptions & { readonly userId: string },
) {
  return activate(params, (input) =>
    params.repository.subscribeUserToSource({
      ...input,
      userId: params.userId,
    }),
  );
}

// The caller already holds the URL and capacity locks. Creation, reservations
// and compensation are identical for both owners. Only the final write differs.
export function activateLibraryMonitor(
  params: ActivationOptions & { repository: PostgresRepository },
) {
  return activate(params, (input) =>
    params.repository.bindLibraryMonitor(input),
  );
}

async function activate<T>(
  params: ActivationOptions,
  save: (
    input: Omit<SubscribeUserToSourceInput, "userId">,
  ) => Promise<{ sharedSource: SharedSourceRecord; subscription: T }>,
) {
  const documents = params.documents.map((document) => ({
    ...document,
    sourceUrl: validateAndNormalizePublicUrl(document.sourceUrl).canonicalUrl,
  }));
  const uniqueDocuments = [
    ...new Map(
      documents.map((document) => [document.sourceUrl, document]),
    ).values(),
  ];

  const failed: MonitorActivationFailure[] = [];
  const bindings = [];
  for (const document of uniqueDocuments) {
    const binding = await params.repository.getContextMonitorBinding(
      document.sourceUrl,
    );
    if (binding.pausedByAdmin && uniqueDocuments.length > 1) {
      failed.push({
        sourceUrl: document.sourceUrl,
        code: "KILL_SWITCH_ACTIVE",
      });
      continue;
    }
    if (binding.pausedByAdmin)
      throw new RepositoryError(
        "KILL_SWITCH_ACTIVE",
        "This source is paused by an administrator.",
      );
    const useContextChanges =
      !binding.monitorId &&
      Boolean(binding.usesContextChanges || params.useContextChanges);
    bindings.push({ document, binding, useContextChanges });
  }
  const newMonitors = bindings.filter(({ binding, useContextChanges }) =>
    useContextChanges
      ? !(binding.usesContextChanges && binding.hasSubscribers)
      : !binding.monitorId || binding.state === "paused",
  );
  await params.repository.assertContextMonitorCapacity(newMonitors.length);

  const upstreamCount = newMonitors.filter(
    (item) => !item.useContextChanges,
  ).length;
  if (upstreamCount > 0) {
    const upstream = await params.provider.getActiveMonitorCount();
    if (upstream.used + upstreamCount > upstream.limit) {
      throw new RepositoryError(
        "BUDGET_EXCEEDED",
        "Context.dev has reached its active monitor limit.",
      );
    }
  }

  const activated: MonitorActivationSuccess<T>[] = [];
  for (const { document, binding, useContextChanges } of bindings) {
    let creation: { watchToken: string; newlyReserved: boolean } | undefined;
    let providerMonitorId: string | undefined;
    let resumedMonitorId: string | undefined;
    try {
      if (binding.monitorId && binding.state === "paused") {
        await params.repository.reserveMonitorCredits(
          document.sourceUrl,
          params.now ?? new Date(),
        );
      }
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
          resumedMonitorId = contextMonitorId;
          await params.provider.resumeMonitor(contextMonitorId);
          await params.repository.setContextMonitorState(
            binding.sourceId,
            "active",
          );
        }
      } else if (!useContextChanges) {
        watchToken = `watch_${randomBytes(24).toString("hex")}`;
        const reservation = await params.repository.reserveMonitorCredits(
          document.sourceUrl,
          params.now ?? new Date(),
          watchToken,
        );
        creation = {
          watchToken,
          newlyReserved: reservation.newlyReserved === true,
        };
        const monitor = await params.provider.createMonitor({
          name: `${document.companyName} · ${document.documentTitle}`,
          canonicalUrl: document.sourceUrl,
          webhookUrl: monitorWebhookUrl(params.appBaseUrl, watchToken),
          intervalDays: 1,
          tags: [
            "silentdiff",
            document.category,
            creationTag(reservation.reservationId),
          ],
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

      const result = await save({
        companyName: document.companyName,
        domain: document.domain,
        documentTitle: document.documentTitle,
        category: document.category,
        sourceUrl: document.sourceUrl,
        logoUrl: document.logoUrl,
        invertInDark: document.invertInDark,
        contextMonitorId: contextMonitorId ?? undefined,
        useContextChanges,
        contextWatchToken: watchToken ?? undefined,
        contextWebhookSecretEncrypted: encryptedWebhookSecret ?? undefined,
      });
      activated.push({
        sourceUrl: result.sharedSource.canonicalUrl,
        subscription: result.subscription,
        sourceId: result.sharedSource.id,
        monitorId: contextMonitorId,
        monitorCreated,
        monitorResumed: Boolean(resumedMonitorId),
      });
    } catch (error) {
      if (creation && providerMonitorId) {
        // A lost COMMIT response may hide a successful binding. Check it before cleanup.
        const persisted = await params.repository.getContextMonitorBinding(
          document.sourceUrl,
        );
        if (persisted.monitorId !== providerMonitorId) {
          try {
            await params.provider.deleteMonitor(providerMonitorId);
            await params.repository.endUnboundCreation(
              creation.watchToken,
              "uncertain",
            );
          } catch {
            console.error("Unconfirmed monitor retained for reconciliation.");
          }
        }
      } else if (
        creation &&
        error instanceof ProviderError &&
        [400, 401, 402, 403, 422].includes(error.statusCode ?? 0)
      ) {
        await params.repository.endUnboundCreation(
          creation.watchToken,
          creation.newlyReserved ? "refused" : "reused",
        );
      } else if (resumedMonitorId && binding.sourceId) {
        try {
          await params.provider.pauseMonitor(resumedMonitorId);
          await params.repository.setContextMonitorState(
            binding.sourceId,
            "paused",
          );
        } catch {
          await params.repository.setContextMonitorState(
            binding.sourceId,
            "failed",
          );
        }
      }
      if (error instanceof RepositoryError && uniqueDocuments.length === 1)
        throw error;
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
}

// Keep source ownership through first capture and compensation. A second
// subscriber must see the final binding, including a failed initialization.
export async function activateSelectedDocuments(params: {
  repository: PostgresRepository;
  provider: MonitorActivationProvider;
  userId: string;
  config: AppConfig;
  enableEmailAlerts?: true;
  documents: readonly MonitorActivationDocument[];
}) {
  const { config, userId, provider } = params;
  await params.repository.assertVerifiedUser(userId);
  if ((await params.repository.getInstanceSettings()).killSwitchActive)
    throw new RepositoryError("KILL_SWITCH_ACTIVE", "Monitoring is paused.");
  const verified = new Map<string, FetchedDocumentSnapshot>();
  const resolved = await Promise.allSettled(
    params.documents.map(async (document) => {
      if (!document.verifyPolicy) {
        await resolvePublicDocument(document.sourceUrl);
        return true;
      }
      const result = await readPublisherDocument(
        document.domain,
        document.sourceUrl,
        document.category,
        document.documentTitle,
      );
      if (!result.document) return false;
      verified.set(document.sourceUrl, result.page);
      return true;
    }),
  );
  const unavailable: MonitorActivationFailure[] = [];
  const documents = params.documents.filter((document, index) => {
    const outcome = resolved[index];
    if (outcome?.status === "fulfilled" && outcome.value) return true;
    const reason: unknown =
      outcome?.status === "rejected" ? outcome.reason : null;
    if (params.documents.length === 1 && !document.verifyPolicy) throw reason;
    unavailable.push({
      sourceUrl: document.sourceUrl,
      code:
        reason instanceof UnsafeUrlError
          ? "INVALID_SOURCE"
          : "SOURCE_UNAVAILABLE",
    });
    return false;
  });
  if (!documents.length)
    return { activated: [], failed: unavailable, alertsEnabled: undefined };
  return params.repository.withContextMonitorLocks(
    documents.map((document) => document.sourceUrl),
    async (repository) => {
      await repository.assertUserCapacity(
        userId,
        documents.map((doc) => doc.sourceUrl),
      );
      const result = await activateMonitorsForUser({
        repository,
        provider,
        userId,
        documents,
        appBaseUrl: config.appBaseUrl,
        applicationSecret: config.sessionSecret,
        useContextChanges: config.flags.enableContextChanges,
      });
      const state = new PostgresMonitorState(repository, config.sessionSecret);
      const activated: MonitorActivationSuccess[] = [];
      const failed = [...unavailable, ...result.failed];
      for (const activation of result.activated) {
        try {
          await initializeActivatedMonitorBaseline({
            repository,
            state,
            provider,
            activation,
            userId,
            snapshot: verified.get(activation.sourceUrl),
          });
          activated.push(activation);
        } catch (error) {
          console.error("Initial monitor capture failed.", error);
          failed.push({
            sourceUrl: activation.sourceUrl,
            code: "INITIAL_BASELINE_UNAVAILABLE",
          });
        }
      }
      // Only an explicit opt-in with a usable baseline may update the profile.
      // Keep a successful watch if the preference could not be saved.
      let alertsEnabled: boolean | undefined;
      if (params.enableEmailAlerts && activated.length) {
        try {
          const profile = await repository.updateUserProfile({
            userId,
            emailAlertsEnabled: true,
          });
          alertsEnabled = profile?.emailAlertsEnabled === true;
        } catch {
          alertsEnabled = false;
          console.warn(
            "Monitoring is active but email opt-in could not be confirmed.",
          );
        }
      }
      return { activated, failed, alertsEnabled };
    },
  );
}
