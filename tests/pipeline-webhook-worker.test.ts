import { readWebhookBody, MAX_WEBHOOK_BYTES } from "@/application/webhook-body";
import { createHmac } from "node:crypto";
import { describe, expect, it, vi } from "vitest";
import { ByokChangeExplainer } from "@/adapters/ai-explainer";
import {
  IdempotentEmailDispatcher,
  LocalEmailProvider,
} from "@/adapters/email";
import { POST as cronPost } from "@/app/api/cron/run-monitors/route";
import { POST as webhookPost } from "@/app/api/webhooks/context-dev/route";
import {
  InMemoryBaselineStore,
  InMemorySubscriberDirectory,
  createContextDevWebhookHandler,
  processObservedDocumentCapture,
  type PipelineSourceDescriptor,
} from "@/application/change-pipeline";
import {
  createCronRunMonitorsHandler,
  expirePastDueSubscriptionsList,
  runScheduledMonitorCycle,
  type ExpirableSubscriptionRecord,
  type ScheduledMonitorSource,
} from "@/worker/run-monitors";

const PRICING_SOURCE: PipelineSourceDescriptor = {
  sourceId: "src_northstar_pricing",
  companyName: "Northstar Cloud",
  documentTitle: "Pricing Page",
  sourceUrl: "https://northstar.example/pricing",
  expectedMarkers: ["Starter", "Pro"],
};

const COMPLETE_V1_TEXT = [
  "Northstar Cloud Pricing Overview",
  "Starter Plan: $15 per seat per month with 100GB storage and standard email support.",
  "Pro Plan: $39 per seat per month with 1TB storage, SSO, and priority support.",
  "Enterprise Plan: Custom annual pricing with dedicated SLA.",
].join("\n");

const COMPLETE_V2_TEXT = [
  "Northstar Cloud Pricing Overview",
  "Starter Plan: $22 per seat per month with 100GB storage and standard email support.",
  "Pro Plan: $49 per seat per month with 1TB storage, SSO, and priority support.",
  "Enterprise Plan: Custom annual pricing with dedicated SLA.",
].join("\n");

function signContextWebhook(
  rawBody: string,
  secret: string,
  ts: number,
): string {
  const digest = createHmac("sha256", secret)
    .update(`${ts}.`)
    .update(Buffer.from(rawBody, "utf8"))
    .digest("hex");
  return `t=${ts},v1=${digest}`;
}

describe("End-to-end change detection pipeline", () => {
  it("NEVER overwrites an established baseline on an incomplete capture and sends 0 emails", async () => {
    const baselineStore = new InMemoryBaselineStore();
    const subscriberDirectory = new InMemorySubscriberDirectory();
    const emailProvider = new LocalEmailProvider();
    const nowUtc = new Date("2026-12-06T12:00:00Z");

    subscriberDirectory.setSubscribers(PRICING_SOURCE.sourceId, [
      {
        subscriptionId: "sub_en_1",
        userId: "usr_1",
        email: "alice@example.com",
        alertLanguage: "en",
        emailAlertsEnabled: true,
        status: "active",
        expiresAtUtc: new Date("2027-01-05T12:00:00Z"),
      },
    ]);

    // 1. Initialize reliable baseline from a complete capture
    const initResult = await processObservedDocumentCapture({
      source: PRICING_SOURCE,
      versionId: "v1_complete",
      capturedAtIso: "2026-12-05T12:00:00Z",
      httpStatus: 200,
      rawHtml: `<html><body>${COMPLETE_V1_TEXT}</body></html>`,
      extractedText: COMPLETE_V1_TEXT,
      provenance: "context_dev_monitor",
      baselineStore,
      subscriberDirectory,
      emailProvider,
      nowUtc,
    });

    expect(initResult.status).toBe("initialized_baseline");
    expect(emailProvider.sent).toHaveLength(0);

    // 2. Subsequent capture is a JS-shell / incomplete capture
    const degradedResult = await processObservedDocumentCapture({
      source: PRICING_SOURCE,
      versionId: "v2_js_shell",
      capturedAtIso: "2026-12-06T12:00:00Z",
      httpStatus: 200,
      rawHtml:
        "<html><body><noscript>Please enable JavaScript to view pricing.</noscript></body></html>",
      extractedText: "Please enable JavaScript",
      provenance: "live_raw_html",
      baselineStore,
      subscriberDirectory,
      emailProvider,
      nowUtc,
    });

    expect(degradedResult.status).toBe("preserved_baseline");
    expect(degradedResult.quality).toBe("dynamic_content_unavailable");
    expect(degradedResult.diagnostics.length).toBeGreaterThan(0);

    // Baseline MUST still point to v1_complete, and ZERO emails may be sent
    const storedBaseline = await baselineStore.getBaseline(
      PRICING_SOURCE.sourceId,
    );
    expect(storedBaseline?.versionId).toBe("v1_complete");
    expect(emailProvider.sent).toHaveLength(0);
  });

  it("triggers diff, verified AI explanation, and bilingual subscriber email fan-out on material change", async () => {
    const baselineStore = new InMemoryBaselineStore();
    const subscriberDirectory = new InMemorySubscriberDirectory();
    const emailProvider = new LocalEmailProvider();
    const emailDispatcher = new IdempotentEmailDispatcher(emailProvider);
    const nowUtc = new Date("2026-12-06T12:00:00Z");

    subscriberDirectory.setSubscribers(PRICING_SOURCE.sourceId, [
      {
        subscriptionId: "sub_en_active",
        userId: "usr_en",
        email: "english@example.com",
        alertLanguage: "en",
        emailAlertsEnabled: true,
        status: "active",
        expiresAtUtc: new Date("2027-01-05T12:00:00Z"),
      },
      {
        subscriptionId: "sub_fr_active",
        userId: "usr_fr",
        email: "francais@example.com",
        alertLanguage: "fr",
        emailAlertsEnabled: true,
        status: "active",
        expiresAtUtc: new Date("2027-01-05T12:00:00Z"),
      },
      {
        subscriptionId: "sub_muted",
        userId: "usr_muted",
        email: "muted@example.com",
        alertLanguage: "en",
        emailAlertsEnabled: false,
        status: "active",
        expiresAtUtc: new Date("2027-01-05T12:00:00Z"),
      },
      {
        subscriptionId: "sub_expired",
        userId: "usr_expired",
        email: "expired@example.com",
        alertLanguage: "fr",
        emailAlertsEnabled: true,
        status: "active",
        expiresAtUtc: new Date("2026-12-01T00:00:00Z"),
      },
    ]);

    // Initialize baseline
    await processObservedDocumentCapture({
      source: PRICING_SOURCE,
      versionId: "v1",
      httpStatus: 200,
      rawHtml: `<html><body>${COMPLETE_V1_TEXT}</body></html>`,
      extractedText: COMPLETE_V1_TEXT,
      provenance: "context_dev_monitor",
      baselineStore,
      subscriberDirectory,
      emailDispatcher,
      nowUtc,
    });

    const explainer = new ByokChangeExplainer({
      provider: "openai",
      callModel: async (prompt) => {
        const parsed = JSON.parse(prompt) as { language: "en" | "fr" };
        if (parsed.language === "fr") {
          return JSON.stringify({
            summary: "Les tarifs Starter et Pro ont augmenté.",
            potentialImpact: "high",
            claims: [
              {
                title: "Hausse du plan Starter",
                detail: "Le plan Starter passe de $15 à $22 par siège.",
                oldQuote:
                  "Starter Plan: $15 per seat per month with 100GB storage and standard email support.",
                newQuote:
                  "Starter Plan: $22 per seat per month with 100GB storage and standard email support.",
              },
            ],
            uncertainties: ["La date d'entrée en vigueur n'est pas précisée."],
            recommendedReview: "Vérifiez la page officielle de tarification.",
            language: "fr",
          });
        }
        return JSON.stringify({
          summary: "Starter and Pro monthly seat prices increased.",
          potentialImpact: "high",
          claims: [
            {
              title: "Starter Plan price increase",
              detail: "Starter Plan increased from $15 to $22 per seat.",
              oldQuote:
                "Starter Plan: $15 per seat per month with 100GB storage and standard email support.",
              newQuote:
                "Starter Plan: $22 per seat per month with 100GB storage and standard email support.",
            },
          ],
          uncertainties: [
            "Effective date for existing customers is not stated.",
          ],
          recommendedReview: "Verify directly on the publisher pricing page.",
          language: "en",
        });
      },
    });

    const result = await processObservedDocumentCapture({
      source: PRICING_SOURCE,
      versionId: "v2",
      httpStatus: 200,
      rawHtml: `<html><body>${COMPLETE_V2_TEXT}</body></html>`,
      extractedText: COMPLETE_V2_TEXT,
      provenance: "context_dev_monitor",
      appBaseUrl: "https://silentdiff.example",
      baselineStore,
      subscriberDirectory,
      explainer,
      emailDispatcher,
      nowUtc,
    });

    expect(result.status).toBe("change_detected");
    if (result.status !== "change_detected") {
      throw new Error("Expected change_detected");
    }

    expect(result.diff.hasChanges).toBe(true);
    expect(result.diff.addedCount).toBe(2);
    expect(result.diff.removedCount).toBe(2);
    expect(result.explanation.analysisStatus).toBe("completed");
    expect(result.explanationsByLocale.fr?.analysisStatus).toBe("completed");

    // Only the 2 active, non-expired, emailAlertsEnabled subscribers receive emails
    expect(result.deliveryReport.attempted).toBe(4);
    expect(result.deliveryReport.sent).toBe(2);
    expect(result.deliveryReport.skipped).toBe(2);
    expect(result.deliveryReport.failed).toBe(0);
    expect(emailProvider.sent).toHaveLength(2);

    const enMail = emailProvider.sent.find(
      (m) => m.to === "english@example.com",
    );
    const frMail = emailProvider.sent.find(
      (m) => m.to === "francais@example.com",
    );
    expect(enMail?.locale).toBe("en");
    expect(enMail?.subject).toContain("Observed change");
    expect(enMail?.unsubscribeUrl).toContain("/api/unsubscribe?token=");
    expect(enMail?.text).toContain("$15");
    expect(enMail?.text).toContain("$22");
    expect(enMail?.text).toContain(
      "Starter and Pro monthly seat prices increased.",
    );

    expect(frMail?.locale).toBe("fr");
    expect(frMail?.subject).toContain("Changement observé");
    expect(frMail?.unsubscribeUrl).toContain("/api/unsubscribe?token=");
    expect(frMail?.unsubscribeUrl).not.toEqual(enMail?.unsubscribeUrl);
    expect(frMail?.text).toContain("Les tarifs Starter et Pro ont augmenté.");

    // Baseline advanced to v2
    const stored = await baselineStore.getBaseline(PRICING_SOURCE.sourceId);
    expect(stored?.versionId).toBe("v2");
  });
});

describe("Context.dev webhook route security & deduplication", () => {
  const secret = "whsec_test_pipeline_secret_123456";
  const nowSec = 1796571000;

  it("rejects invalid or missing HMAC signatures with 401", async () => {
    const baselineStore = new InMemoryBaselineStore();
    const handler = createContextDevWebhookHandler({
      webhookSecret: secret,
      baselineStore,
      nowSeconds: () => nowSec,
    });

    const body = JSON.stringify({
      delivery_id: "del_forged_1",
      event: "change.detected",
      data: {
        source_id: PRICING_SOURCE.sourceId,
        source_url: PRICING_SOURCE.sourceUrl,
        extracted_text: COMPLETE_V1_TEXT,
      },
    });

    const forgedRequest = new Request(
      "https://silentdiff.example/api/webhooks/context-dev",
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Context-Signature": `t=${nowSec},v1=${"0".repeat(64)}`,
        },
        body,
      },
    );

    const forgedResponse = await handler(forgedRequest);
    expect(forgedResponse.status).toBe(401);
    expect(forgedResponse.body.error).toBe("INVALID_SIGNATURE");

    // Also verify the Next.js route entrypoint fails closed (401) on unsigned requests
    const routeRes = await webhookPost(
      new Request("https://silentdiff.example/api/webhooks/context-dev", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body,
      }),
    );
    expect(routeRes.status).toBe(401);
  });

  it("deduplicates duplicate webhook delivery_id and sends 0 duplicate emails", async () => {
    const baselineStore = new InMemoryBaselineStore();
    const subscriberDirectory = new InMemorySubscriberDirectory();
    const emailProvider = new LocalEmailProvider();
    const emailDispatcher = new IdempotentEmailDispatcher(emailProvider);
    const nowUtc = new Date("2026-12-06T12:00:00Z");

    subscriberDirectory.setSubscribers(PRICING_SOURCE.sourceId, [
      {
        subscriptionId: "sub_dedup_1",
        userId: "usr_dedup",
        email: "dedup@example.com",
        alertLanguage: "en",
        emailAlertsEnabled: true,
        status: "active",
        expiresAtUtc: new Date("2027-01-05T12:00:00Z"),
      },
    ]);

    // Seed initial baseline v1
    await processObservedDocumentCapture({
      source: PRICING_SOURCE,
      versionId: "v1",
      httpStatus: 200,
      rawHtml: `<html><body>${COMPLETE_V1_TEXT}</body></html>`,
      extractedText: COMPLETE_V1_TEXT,
      provenance: "context_dev_monitor",
      baselineStore,
      subscriberDirectory,
      emailDispatcher,
      nowUtc,
    });

    const seenExternal = new Set<string>();
    const handler = createContextDevWebhookHandler({
      webhookSecret: secret,
      baselineStore,
      subscriberDirectory,
      emailDispatcher,
      emailProvider,
      nowSeconds: () => nowSec,
      nowUtc: () => nowUtc,
      isDuplicateDelivery: (deliveryId) => {
        if (seenExternal.has(deliveryId)) return true;
        seenExternal.add(deliveryId);
        return false;
      },
    });

    const rawBody = JSON.stringify({
      delivery_id: "del_unique_42",
      event: "change.detected",
      created_at: "2026-12-06T12:00:00Z",
      data: {
        source_id: PRICING_SOURCE.sourceId,
        source_url: PRICING_SOURCE.sourceUrl,
        company_name: PRICING_SOURCE.companyName,
        document_title: PRICING_SOURCE.documentTitle,
        http_status: 200,
        raw_html: `<html><body>${COMPLETE_V2_TEXT}</body></html>`,
        extracted_text: COMPLETE_V2_TEXT,
      },
    });
    const sig = signContextWebhook(rawBody, secret, nowSec);

    const makeReq = () =>
      new Request("https://silentdiff.example/api/webhooks/context-dev", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          "X-Context-Signature": sig,
        },
        body: rawBody,
      });

    const firstRes = await handler(makeReq());
    expect(firstRes.status).toBe(200);
    expect(firstRes.body.deduplicated).toBe(false);
    expect(emailProvider.sent).toHaveLength(1);

    const duplicateRes = await handler(makeReq());
    expect(duplicateRes.status).toBe(200);
    expect(duplicateRes.body).toEqual({
      ok: true,
      deduplicated: true,
      deliveryId: "del_unique_42",
    });
    // Still exactly 1 email sent — 0 duplicate emails!
    expect(emailProvider.sent).toHaveLength(1);
  });
});

describe("Scheduled monitor worker & cron endpoint", () => {
  it("aborts immediately with 0 fetches when killSwitchActive is true", async () => {
    const fetchSpy = vi.fn<typeof fetch>();
    const snapshotSpy = vi.fn();

    const summary = await runScheduledMonitorCycle({
      killSwitchActive: true,
      nowUtc: new Date("2026-12-06T12:00:00Z"),
      listSources: () => [
        {
          sourceId: PRICING_SOURCE.sourceId,
          companyName: PRICING_SOURCE.companyName,
          documentTitle: PRICING_SOURCE.documentTitle,
          sourceUrl: PRICING_SOURCE.sourceUrl,
          status: "active",
          checkFrequency: "daily",
          lastCheckedAtIso: null,
        },
      ],
      fetchSourceSnapshot: snapshotSpy,
      fetchImpl: fetchSpy,
    });

    expect(summary.skippedByKillSwitch).toBe(true);
    expect(summary.checked).toBe(0);
    expect(summary.changesDetected).toBe(0);
    expect(snapshotSpy).not.toHaveBeenCalled();
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("expires past-due subscriptions and checks only due active sources", async () => {
    const nowUtc = new Date("2026-12-06T12:00:00Z");
    const baselineStore = new InMemoryBaselineStore();
    const subs: ExpirableSubscriptionRecord[] = [
      {
        id: "sub_past",
        status: "active",
        expiresAtIso: "2026-12-05T00:00:00Z",
      },
      {
        id: "sub_future",
        status: "active",
        expiresAtIso: "2026-12-20T00:00:00Z",
      },
    ];

    const sources: ScheduledMonitorSource[] = [
      {
        sourceId: "src_due",
        companyName: "Northstar Cloud",
        documentTitle: "Pricing",
        sourceUrl: "https://northstar.example/pricing",
        status: "active",
        checkFrequency: "daily",
        lastCheckedAtIso: "2026-12-04T00:00:00Z",
      },
      {
        sourceId: "src_paused",
        companyName: "Paused Co",
        documentTitle: "Terms",
        sourceUrl: "https://paused.example/terms",
        status: "paused",
        checkFrequency: "daily",
        lastCheckedAtIso: null,
      },
      {
        sourceId: "src_fresh",
        companyName: "Fresh Co",
        documentTitle: "Privacy",
        sourceUrl: "https://fresh.example/privacy",
        status: "active",
        checkFrequency: "daily",
        lastCheckedAtIso: "2026-12-06T10:00:00Z",
      },
    ];

    const fetchedIds: string[] = [];
    const summary = await runScheduledMonitorCycle({
      nowUtc,
      killSwitchActive: false,
      baselineStore,
      listSources: () => sources,
      expirePastDueSubscriptions: (now) =>
        expirePastDueSubscriptionsList(subs, now),
      fetchSourceSnapshot: async (src) => {
        fetchedIds.push(src.sourceId);
        return {
          httpStatus: 200,
          rawHtml: `<html><body>${COMPLETE_V1_TEXT}</body></html>`,
          extractedText: COMPLETE_V1_TEXT,
          provenance: "live_raw_html",
        };
      },
    });

    expect(summary.skippedByKillSwitch).toBe(false);
    expect(summary.expiredSubscriptions).toBe(1);
    expect(subs[0]?.status).toBe("expired");
    expect(subs[1]?.status).toBe("active");
    expect(fetchedIds).toEqual(["src_due"]);
    expect(summary.checked).toBe(1);
    expect(summary.initializedBaselines).toBe(1);
  });

  it("reports an incomplete check to the cron caller when the publisher rate limits the worker", async () => {
    const runCycle = () =>
      runScheduledMonitorCycle({
        killSwitchActive: false,
        baselineStore: new InMemoryBaselineStore(),
        listSources: () => [
          {
            ...PRICING_SOURCE,
            status: "active",
            checkFrequency: "daily",
            lastCheckedAtIso: null,
          },
        ],
        fetchSourceSnapshot: async () => ({
          httpStatus: 429,
          rawHtml: "",
          extractedText: "",
          provenance: "live_raw_html",
        }),
      });
    const handler = createCronRunMonitorsHandler({
      cronSecret: "test",
      runCycle,
    });
    const result = await handler(
      new Request("https://silentdiff.example/api/cron/run-monitors", {
        method: "POST",
        headers: { Authorization: "Bearer test" },
      }),
    );
    expect(result).toMatchObject({
      status: 503,
      body: {
        ok: false,
        summary: { preservedBaselines: 1, changesDetected: 0 },
      },
    });
  });

  it("protects POST /api/cron/run-monitors with constant-time Bearer CRON_SECRET", async () => {
    const runCycleSpy = vi.fn().mockResolvedValue({
      ranAtIso: "2026-12-06T12:00:00Z",
      checked: 2,
      changesDetected: 0,
      preservedBaselines: 0,
      initializedBaselines: 2,
      unchanged: 0,
      expiredSubscriptions: 0,
      skippedByKillSwitch: false,
      errors: [],
    });

    const handler = createCronRunMonitorsHandler({
      cronSecret: "cron_super_secret_token_999",
      runCycle: runCycleSpy,
    });

    const missingAuth = await handler(
      new Request("https://silentdiff.example/api/cron/run-monitors", {
        method: "POST",
      }),
    );
    expect(missingAuth.status).toBe(401);

    const wrongAuth = await handler(
      new Request("https://silentdiff.example/api/cron/run-monitors", {
        method: "POST",
        headers: { Authorization: "Bearer wrong_secret" },
      }),
    );
    expect(wrongAuth.status).toBe(401);
    expect(runCycleSpy).not.toHaveBeenCalled();

    const validAuth = await handler(
      new Request("https://silentdiff.example/api/cron/run-monitors", {
        method: "POST",
        headers: { Authorization: "Bearer cron_super_secret_token_999" },
      }),
    );
    expect(validAuth.status).toBe(200);
    expect(runCycleSpy).toHaveBeenCalledTimes(1);
    expect(runCycleSpy).toHaveBeenLastCalledWith(false);

    const refresh = (method: string, value: string) =>
      handler(
        new Request("https://silentdiff.example/api/cron/run-monitors", {
          method,
          headers: {
            Authorization: "Bearer cron_super_secret_token_999",
            "x-silentdiff-refresh": value,
          },
        }),
      );
    expect((await refresh("GET", "active")).status).toBe(400);
    expect((await refresh("POST", "all")).status).toBe(400);
    expect(runCycleSpy).toHaveBeenCalledTimes(1);
    expect((await refresh("POST", "active")).status).toBe(200);
    expect(runCycleSpy).toHaveBeenLastCalledWith(true);

    // Also verify the Next.js route fails closed (401) when unauthenticated
    const routeRes = await cronPost(
      new Request("https://silentdiff.example/api/cron/run-monitors", {
        method: "POST",
      }),
    );
    expect(routeRes.status).toBe(401);
  });
});

it("bounds unsigned webhook bodies and preserves exact bytes at the limit", async () => {
  const post = (length: number) =>
    new Request("https://example.org", {
      method: "POST",
      body: new Uint8Array(length).fill(255),
    });
  expect(
    (await readWebhookBody(post(MAX_WEBHOOK_BYTES)))?.equals(
      Buffer.alloc(MAX_WEBHOOK_BYTES, 255),
    ),
  ).toBe(true);
  expect(await readWebhookBody(post(MAX_WEBHOOK_BYTES + 1))).toBeNull();
});
