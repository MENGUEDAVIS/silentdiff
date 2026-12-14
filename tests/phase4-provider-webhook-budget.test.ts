import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import { FixtureMonitorProvider } from "@/adapters/monitor-fixture";
import { AtomicBudgetLedger, BudgetExceededError } from "@/application/budget";
import { SharedMonitorCoordinator } from "@/application/monitor-coordinator";
import { ProviderError } from "@/application/ports";
import { loadVerifiedFixture } from "@/fixtures/registry";
import {
  IdempotentChangeWorker,
  ingestContextWebhook,
  type InboxEventRecord,
  type WebhookInboxStore,
} from "@/worker/webhook-processor";

describe("AtomicBudgetLedger & quota protection", () => {
  it("fails closed when kill switch is active or budget state is unknown", () => {
    const killed = new AtomicBudgetLedger({
      monthlyCreditCap: 1000,
      maxActiveMonitors: 50,
      killSwitchActive: true,
    });
    expect(() => killed.reserve({ credits: 1 })).toThrow(BudgetExceededError);

    const unknown = new AtomicBudgetLedger({
      monthlyCreditCap: 1000,
      maxActiveMonitors: 50,
      killSwitchActive: false,
      budgetStateKnown: false,
    });
    expect(() => unknown.reserve({ credits: 1 })).toThrow(BudgetExceededError);
  });

  it("enforces credit cap, active monitor cap, and 50/80/95% threshold alerts", () => {
    const ledger = new AtomicBudgetLedger({
      monthlyCreditCap: 10,
      maxActiveMonitors: 2,
      killSwitchActive: false,
    });

    const r1 = ledger.reserve({ credits: 5, addsMonitor: true });
    expect(r1.thresholdAlert?.thresholdPercent).toBe(50);

    const r2 = ledger.reserve({ credits: 3, addsMonitor: true });
    expect(r2.thresholdAlert?.thresholdPercent).toBe(80);

    // 3rd monitor exceeds maxActiveMonitors=2
    expect(() => ledger.reserve({ credits: 1, addsMonitor: true })).toThrow(
      BudgetExceededError,
    );

    // Non-monitor credit reservation hits 95%+ alert
    const r3 = ledger.reserve({ credits: 2, addsMonitor: false });
    expect(r3.thresholdAlert?.thresholdPercent).toBe(95);

    // Exceeds monthly credit cap
    expect(() => ledger.reserve({ credits: 1 })).toThrow(BudgetExceededError);
  });
});

describe("SharedMonitorCoordinator concurrency", () => {
  it("creates exactly ONE upstream monitor and ONE budget reservation under concurrent requests for the same URL", async () => {
    const provider = new FixtureMonitorProvider(10);
    const createSpy = vi.spyOn(provider, "createMonitor");
    const budget = new AtomicBudgetLedger({
      monthlyCreditCap: 100,
      maxActiveMonitors: 10,
      killSwitchActive: false,
    });
    const coordinator = new SharedMonitorCoordinator(
      provider,
      budget,
      "https://silentdiff.example",
    );

    const [first, second] = await Promise.all([
      coordinator.ensureMonitorForUrl({
        rawUrl: "https://Example.com/pricing#top",
        displayName: "Example Pricing",
      }),
      coordinator.ensureMonitorForUrl({
        rawUrl: "https://example.com/pricing",
        displayName: "Example Pricing",
      }),
    ]);

    expect(createSpy).toHaveBeenCalledTimes(1);
    expect(first.binding.providerMonitor.providerMonitorId).toBe(
      second.binding.providerMonitor.providerMonitorId,
    );
    expect(budget.getSnapshot().usedCredits).toBe(1);
    expect(budget.getSnapshot().activeMonitors).toBe(1);
  });
});

describe("ContextDevMonitorProvider contract & error handling", () => {
  it.each(["run_1", null])(
    "accepts initial_run_id %s and handles HTTP 402",
    async (runId) => {
      const mockFetch = vi
        .fn<typeof fetch>()
        .mockResolvedValueOnce(
          new Response(
            JSON.stringify({
              id: "mon_live_1",
              status: "active",
              initial_run_id: runId,
              webhook: { secret: "whsec_real_secret_123456" },
            }),
            { status: 200, headers: { "Content-Type": "application/json" } },
          ),
        )
        .mockResolvedValueOnce(
          new Response(JSON.stringify({ error_code: "USAGE_EXCEEDED" }), {
            status: 402,
          }),
        );

      const adapter = new ContextDevMonitorProvider({
        apiKey: "ctx_test_key",
        fetchImpl: mockFetch,
      });

      const created = await adapter.createMonitor({
        name: "A".repeat(199) + "🌍 Terms",
        canonicalUrl: "https://stripe.com/pricing",
        webhookUrl: "https://silentdiff.example/api/webhooks/context/watch_1",
        intervalDays: 1,
      });
      expect(created.providerMonitorId).toBe("mon_live_1");
      expect(created.initialRunId).toBe(runId ?? undefined);
      expect(
        JSON.parse(String(mockFetch.mock.calls[0]?.[1]?.body)),
      ).toMatchObject({
        name: "A".repeat(199) + "🌍",
        target: { url: "https://stripe.com/pricing" },
      });
      expect(created.webhookSecret).toBe("whsec_real_secret_123456");

      await expect(adapter.getActiveMonitorCount()).rejects.toThrow(
        ProviderError,
      );
    },
  );
});

describe("Webhook ingestion & IdempotentChangeWorker", () => {
  const secret = "whsec_fixture";
  const now = 1796571000;

  function makeStore(): {
    store: WebhookInboxStore;
    events: Map<string, InboxEventRecord>;
  } {
    const events = new Map<string, InboxEventRecord>();
    const store: WebhookInboxStore = {
      async lookupByWatchId(watchId) {
        if (watchId !== "watch_valid") return null;
        return {
          monitorId: "local_mon_1",
          providerMonitorId: "mon_ctx_1",
          webhookSecret: secret,
        };
      },
      async persistEventOnce(record) {
        if (events.has(record.providerEventId)) {
          return { duplicate: true };
        }
        events.set(record.providerEventId, record);
        return { duplicate: false };
      },
    };
    return { store, events };
  }

  function sign(raw: Buffer, ts: number): string {
    const hex = createHmac("sha256", secret)
      .update(`${ts}.`)
      .update(raw)
      .digest("hex");
    return `t=${ts},v1=${hex}`;
  }

  it("verifies signature, persists once, deduplicates retries, and rejects forged/unknown/mismatched webhooks", async () => {
    const { store, events } = makeStore();
    const raw = Buffer.from(
      JSON.stringify({
        id: "evt_999",
        event: "change.detected",
        created_at: "2026-12-06T15:00:00Z",
        data: { monitor_id: "mon_ctx_1", change: { id: "chg_1" } },
      }),
      "utf8",
    );
    const sig = sign(raw, now);

    for (const data of [
      {},
      { monitor_id: "mon_ctx_1", change: { id: "chg_1", monitor_id: "other" } },
    ]) {
      const body = Buffer.from(
        JSON.stringify({
          id: "evt_999",
          event: "change.detected",
          created_at: "2026-12-06T15:00:00Z",
          data,
        }),
      );
      expect(
        await ingestContextWebhook({
          watchId: "watch_valid",
          rawBody: body,
          signatureHeader: sign(body, now),
          eventIdHeader: "evt_999",
          eventTypeHeader: "change.detected",
          nowSeconds: now,
          store,
        }),
      ).toMatchObject({ status: 401, error: "MONITOR_ID_MISMATCH" });
    }
    expect(events.size).toBe(0);
    // First delivery succeeds
    const r1 = await ingestContextWebhook({
      watchId: "watch_valid",
      rawBody: raw,
      signatureHeader: sig,
      eventIdHeader: "evt_999",
      eventTypeHeader: "change.detected",
      nowSeconds: now,
      store,
    });
    expect(r1).toEqual({
      status: 204,
      duplicate: false,
      eventId: "evt_999",
      eventType: "change.detected",
      monitorId: "local_mon_1",
    });

    // Duplicate retry returns 204 idempotently without duplicating inbox row
    const r2 = await ingestContextWebhook({
      watchId: "watch_valid",
      rawBody: raw,
      signatureHeader: sig,
      eventIdHeader: "evt_999",
      eventTypeHeader: "change.detected",
      nowSeconds: now,
      store,
    });
    expect(r2).toEqual({
      status: 204,
      duplicate: true,
      eventId: "evt_999",
      eventType: "change.detected",
      monitorId: "local_mon_1",
    });
    expect(events.size).toBe(1);

    // Unknown watchId rejected 404
    const unknown = await ingestContextWebhook({
      watchId: "watch_unknown",
      rawBody: raw,
      signatureHeader: sig,
      eventIdHeader: "evt_999",
      eventTypeHeader: "change.detected",
      nowSeconds: now,
      store,
    });
    expect(unknown.status).toBe(404);

    // Forged signature rejected 401
    const forged = await ingestContextWebhook({
      watchId: "watch_valid",
      rawBody: raw,
      signatureHeader: "t=1796571000,v1=" + "0".repeat(64),
      eventIdHeader: "evt_999",
      eventTypeHeader: "change.detected",
      nowSeconds: now,
      store,
    });
    expect(forged.status).toBe(401);
  });

  it("emits at most one notification per unique snapshot transition", () => {
    const v1 = loadVerifiedFixture("northstar-pricing-v1");
    const v2 = loadVerifiedFixture("northstar-pricing-v2");
    const worker = new IdempotentChangeWorker();

    const first = worker.processSnapshotPair({
      sourceId: "src_1",
      oldText: v1.content,
      newText: v2.content,
    });
    const retry = worker.processSnapshotPair({
      sourceId: "src_1",
      oldText: v1.content,
      newText: v2.content,
    });

    expect(first.emittedNotification).toBe(true);
    expect(retry.emittedNotification).toBe(false);
  });
});
