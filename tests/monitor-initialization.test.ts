import { beforeEach, describe, expect, it, vi } from "vitest";
import { initializeActivatedMonitorBaseline } from "@/application/monitor-initialization";
import type { UserSubscriptionWithSourceRecord } from "@/db/repository";
import type { MonitorActivationSuccess } from "@/application/monitor-activation";
import { fetchPublicDocumentSafely } from "@/worker/run-monitors";

vi.mock("@/worker/run-monitors", () => ({
  fetchPublicDocumentSafely: vi.fn(),
}));

const source = {
  id: "source_1",
  companyName: "Example",
  domain: "example.com",
  logoUrl: "",
  invertInDark: false,
  documentTitle: "Terms",
  category: "tos" as const,
  canonicalUrl: "https://example.com/terms",
  contextMonitorId: "monitor_1",
  status: "active" as const,
  checkFrequency: "daily" as const,
  lastCheckedAt: null,
  lastBaselineQuality: null,
  lastBaselineHash: null,
  lastBaselineText: null,
  createdAt: "2026-12-08T00:00:00.000Z",
  updatedAt: "2026-12-08T00:00:00.000Z",
};

const subscription: UserSubscriptionWithSourceRecord = {
  id: "sub_1",
  userId: "user_1",
  sharedSourceId: source.id,
  status: "paused",
  expiresAt: "2027-01-07T00:00:00.000Z",
  createdAt: "2026-12-08T00:00:00.000Z",
  updatedAt: "2026-12-08T00:00:00.000Z",
  companyName: source.companyName,
  domain: source.domain,
  logoUrl: source.logoUrl,
  invertInDark: source.invertInDark,
  documentTitle: source.documentTitle,
  category: source.category,
  canonicalUrl: source.canonicalUrl,
  sourceStatus: "paused",
  lastCheckedAt: null,
  lastFailedAt: null,
  recheckAt: null,
  checkFrequency: "daily",
};

describe("Context.dev monitor baseline initialization", () => {
  beforeEach(() => {
    vi.mocked(fetchPublicDocumentSafely).mockResolvedValue({
      httpStatus: 403,
      rawHtml: "",
      extractedText: "",
      provenance: "live_raw_html",
    });
  });

  it.each(["created", "resumed", "shared"])(
    "isolates an incomplete first capture for a %s monitor",
    async (kind) => {
      const pauseMonitor = vi.fn(async () => {});
      const setContextMonitorState = vi.fn(async () => {});
      const mutateUserSubscription = vi.fn(async () => subscription);
      const state = {
        getBaseline: vi.fn(async () => null),
        saveBaseline: vi.fn(async () => {}),
        markLastChecked: vi.fn(async () => {}),
        listSubscribersForSource: vi.fn(async () => []),
      };
      const repository = {
        getSharedSource: async () => source,
        getSharedSourceBaseline: async () => null,
        setContextMonitorState,
        mutateUserSubscription,
      };
      const activation: MonitorActivationSuccess = {
        sourceUrl: source.canonicalUrl,
        subscription,
        sourceId: source.id,
        monitorId: "monitor_1",
        monitorCreated: kind === "created",
        monitorResumed: kind === "resumed",
      };

      await expect(
        initializeActivatedMonitorBaseline({
          repository,
          state,
          provider: { pauseMonitor },
          activation,
          userId: subscription.userId,
        }),
      ).rejects.toThrow("A complete baseline could not be established");

      if (kind !== "shared") {
        expect(pauseMonitor).toHaveBeenCalledWith("monitor_1");
        expect(setContextMonitorState).toHaveBeenCalledWith(
          source.id,
          "paused",
        );
      } else {
        expect(pauseMonitor).not.toHaveBeenCalled();
        expect(setContextMonitorState).not.toHaveBeenCalled();
      }
      expect(mutateUserSubscription).toHaveBeenCalledWith({
        id: subscription.id,
        userId: subscription.userId,
        action: "pause",
      });
    },
  );
});
