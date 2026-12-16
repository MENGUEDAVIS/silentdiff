import { describe, expect, it, vi } from "vitest";
import {
  activateMonitorsForUser,
  type MonitorActivationDocument,
  type MonitorActivationProvider,
  type MonitorActivationRepository,
} from "@/application/monitor-activation";
import {
  decryptMonitorWebhookSecret,
  encryptMonitorWebhookSecret,
} from "@/application/monitor-secrets";
import { RepositoryError, type UserSubscriptionRecord } from "@/db/repository";

const DOCUMENT: MonitorActivationDocument = {
  companyName: "LinkedIn",
  domain: "linkedin.com",
  documentTitle: "Career plans",
  category: "pricing",
  sourceUrl: "https://premium.linkedin.com/careers/compare-plans",
};

function makeSubscription(): UserSubscriptionRecord {
  return {
    id: "sub_1",
    userId: "user_1",
    sharedSourceId: "source_1",
    status: "active",
    expiresAt: "2027-01-07T00:00:00.000Z",
    createdAt: "2026-12-08T00:00:00.000Z",
    updatedAt: "2026-12-08T00:00:00.000Z",
  };
}

function makeRepository(
  overrides: Partial<MonitorActivationRepository> = {},
): MonitorActivationRepository {
  return {
    reserveMonitorCredits: async () => ({
      reservationId: "reservation-1",
      newlyReserved: true,
    }),
    endUnboundCreation: async () => {},
    getContextMonitorBinding: async () => ({
      pausedByAdmin: false,
      sourceId: null,
      monitorId: null,
      watchToken: null,
      encryptedWebhookSecret: null,
      state: "not_configured",
    }),
    assertContextMonitorCapacity: async () => {},
    setContextMonitorState: async () => {},
    subscribeUserToSource: async () => ({
      sharedSource: {
        id: "source_1",
        companyName: "LinkedIn",
        domain: "linkedin.com",
        logoUrl: "/logo.png",
        invertInDark: false,
        documentTitle: "Career plans",
        category: "pricing",
        canonicalUrl: DOCUMENT.sourceUrl,
        contextMonitorId: "monitor_1",
        status: "active",
        checkFrequency: "daily",
        lastCheckedAt: null,
        lastBaselineQuality: null,
        lastBaselineHash: null,
        lastBaselineText: null,
        createdAt: "2026-12-08T00:00:00.000Z",
        updatedAt: "2026-12-08T00:00:00.000Z",
      },
      subscription: makeSubscription(),
      reusedSharedSource: false,
    }),
    ...overrides,
  };
}

function makeProvider(
  overrides: Partial<MonitorActivationProvider> = {},
): MonitorActivationProvider {
  return {
    getActiveMonitorCount: async () => ({ used: 0, limit: 10 }),
    createMonitor: async () => ({
      provider: "context_dev",
      providerMonitorId: "monitor_1",
      webhookSecret: "whsec_test_secret",
      status: "active",
    }),
    resumeMonitor: async () => {},
    pauseMonitor: async () => {},
    deleteMonitor: async () => {},
    ...overrides,
  };
}

describe("selected-document Context.dev activation", () => {
  it("creates one shared monitor, encrypts its webhook secret, and persists the subscription", async () => {
    const createMonitor = vi.fn(makeProvider().createMonitor);
    const subscribeUserToSource = vi.fn(makeRepository().subscribeUserToSource);
    const result = await activateMonitorsForUser({
      repository: makeRepository({ subscribeUserToSource }),
      provider: makeProvider({ createMonitor }),
      userId: "user_1",
      appBaseUrl: "https://silentdiff.example",
      applicationSecret: "test-application-secret",
      documents: [DOCUMENT, DOCUMENT],
    });

    expect(result.activated).toHaveLength(1);
    expect(result.failed).toHaveLength(0);
    expect(createMonitor).toHaveBeenCalledTimes(1);
    expect(subscribeUserToSource).toHaveBeenCalledTimes(1);
    const input = subscribeUserToSource.mock.calls[0]?.[0];
    expect(input?.contextMonitorId).toBe("monitor_1");
    const webhookUrl = createMonitor.mock.calls[0]?.[0].webhookUrl;
    const watchToken = webhookUrl?.split("/").at(-1);
    expect(watchToken).toMatch(/^watch_[a-f0-9]{48}$/);
    expect(
      decryptMonitorWebhookSecret(
        input?.contextWebhookSecretEncrypted ?? "",
        "test-application-secret",
        watchToken ?? "",
      ),
    ).toBe("whsec_test_secret");
  });

  it("activates only eligible documents when a different source in the batch is suspended", async () => {
    const repository = makeRepository();
    const lookup = repository.getContextMonitorBinding;
    const blocked = "https://example.org/blocked";
    const createMonitor = vi.fn(makeProvider().createMonitor);
    const result = await activateMonitorsForUser({
      repository: {
        ...repository,
        getContextMonitorBinding: async (url) => ({
          ...(await lookup(url)),
          pausedByAdmin: url === blocked,
        }),
      },
      provider: makeProvider({ createMonitor }),
      userId: "user_1",
      appBaseUrl: "https://silentdiff.example",
      applicationSecret: "test-application-secret",
      documents: [{ ...DOCUMENT, sourceUrl: blocked }, DOCUMENT],
    });
    expect(result.failed).toEqual([
      { sourceUrl: blocked, code: "KILL_SWITCH_ACTIVE" },
    ]);
    expect(result.activated.map((item) => item.sourceUrl)).toEqual([
      DOCUMENT.sourceUrl,
    ]);
    expect(createMonitor).toHaveBeenCalledOnce();
    expect(createMonitor.mock.calls[0]?.[0].canonicalUrl).toBe(
      DOCUMENT.sourceUrl,
    );
  });

  it("resumes a paused shared monitor instead of creating another", async () => {
    const resumeMonitor = vi.fn<MonitorActivationProvider["resumeMonitor"]>();
    const createMonitor = vi.fn<MonitorActivationProvider["createMonitor"]>();
    const setContextMonitorState =
      vi.fn<MonitorActivationRepository["setContextMonitorState"]>();
    const result = await activateMonitorsForUser({
      repository: makeRepository({
        getContextMonitorBinding: async () => ({
          pausedByAdmin: false,
          sourceId: "source_1",
          monitorId: "monitor_existing",
          watchToken: "watch_existing",
          encryptedWebhookSecret: "ciphertext",
          state: "paused",
        }),
        setContextMonitorState,
      }),
      provider: makeProvider({ resumeMonitor, createMonitor }),
      useContextChanges: true,
      userId: "user_1",
      appBaseUrl: "https://silentdiff.example",
      applicationSecret: "test-application-secret",
      documents: [DOCUMENT],
    });

    expect(result.activated).toHaveLength(1);
    expect(result.activated[0]?.monitorCreated).toBe(false);
    expect(result.activated[0]?.monitorResumed).toBe(true);
    expect(resumeMonitor).toHaveBeenCalledWith("monitor_existing");
    expect(setContextMonitorState).toHaveBeenCalledWith("source_1", "active");
    expect(createMonitor).not.toHaveBeenCalled();
  });

  it("blocks a paid activation when the monthly budget is exhausted", async () => {
    const createMonitor = vi.fn(makeProvider().createMonitor);
    await expect(
      activateMonitorsForUser({
        repository: makeRepository({
          reserveMonitorCredits: async () => {
            throw new RepositoryError("BUDGET_EXCEEDED", "limit");
          },
        }),
        provider: makeProvider({ createMonitor }),
        userId: "user_1",
        appBaseUrl: "https://silentdiff.example",
        applicationSecret: "test-application-secret",
        documents: [DOCUMENT],
      }),
    ).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect(createMonitor).not.toHaveBeenCalled();
  });

  it("deletes an upstream monitor if persisting its subscription fails", async () => {
    const deleteMonitor = vi.fn<MonitorActivationProvider["deleteMonitor"]>();
    const result = await activateMonitorsForUser({
      repository: makeRepository({
        subscribeUserToSource: async () => {
          throw new Error("database write failed");
        },
      }),
      provider: makeProvider({ deleteMonitor }),
      userId: "user_1",
      appBaseUrl: "https://silentdiff.example",
      applicationSecret: "test-application-secret",
      documents: [DOCUMENT],
    });

    expect(result.activated).toHaveLength(0);
    expect(result.failed).toEqual([
      {
        sourceUrl: DOCUMENT.sourceUrl,
        code: "MONITOR_ACTIVATION_FAILED",
      },
    ]);
    expect(deleteMonitor).toHaveBeenCalledWith("monitor_1");
  });

  it("rejects encrypted secrets altered or bound to another watch route", () => {
    const encrypted = encryptMonitorWebhookSecret(
      "whsec_test_secret",
      "test-application-secret",
      "watch_one",
    );
    expect(() =>
      decryptMonitorWebhookSecret(
        encrypted,
        "test-application-secret",
        "watch_two",
      ),
    ).toThrow();
    expect(() =>
      decryptMonitorWebhookSecret(
        `${encrypted.slice(0, -2)}xx`,
        "test-application-secret",
        "watch_one",
      ),
    ).toThrow();
  });
});
