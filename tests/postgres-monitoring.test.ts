import {
  verifiedPolicy,
  collectSuppliedReading,
  type StoredReading,
} from "@/application/supplied-reading";
import { unavailableReadingUrls } from "@/application/reading-access";
import { normalizeDocumentText } from "@/domain/diff";
import { PUBLIC_CATALOGUE_COMPANIES } from "@/data/catalogue";
import { POPULAR_SOURCES } from "@/data/popular-sources";
import { toLiveSubscription } from "@/application/subscription-view";
import {
  importPopularSources,
  publicCatalogue,
} from "@/application/popular-catalogue";
import {
  deliverAccountMail,
  requestAccountMail,
} from "@/application/account-mail";
import { runPersistentMonitorCycle } from "@/worker/persistent-cycle";
import { ContextDevMonitorProvider } from "@/adapters/monitor-context-dev";
import {
  reconcileMonitor,
  reconcileMonitors,
} from "@/application/reconcile-monitors";
import { updateSubscription } from "@/application/monitor-lifecycle";
import { activateSelectedDocuments } from "@/application/monitor-activation";
import type { SubscriptionAction } from "@/domain/subscription";
import { checkSource } from "@/application/check-source";
import * as monitors from "@/worker/run-monitors";
import { processStoredEvent } from "@/worker/persisted-webhooks";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { LocalEmailProvider, type EmailMessage } from "@/adapters/email";
import { ByokChangeExplainer } from "@/adapters/ai-explainer";
import { recordObservedDocument } from "@/application/change-pipeline";
import {
  deliverMonitorNotices,
  sendAlertTest,
} from "@/application/monitor-notices";
import { deliverPendingChanges } from "@/application/deliver-changes";
import { PostgresMonitorState } from "@/application/postgres-monitor-state";
import { hashSingleUseToken } from "@/application/tokens";
import { loadConfig } from "@/config";
import { testDatabaseUrl } from "@/config/test-database";
import { runMigrations } from "@/db/migrate";
import { createDbPool, type DbPool } from "@/db/pool";
import { PostgresRepository } from "@/db/repository";
import { loadVerifiedFixture } from "@/fixtures/registry";

const database = testDatabaseUrl();
vi.mock("node:dns/promises", () => ({
  lookup: async () => [{ address: "93.184.216.34", family: 4 }],
}));
const config = loadConfig({
  NODE_ENV: "test",
  APP_BASE_URL: "https://silentdiff.example",
});
const v1 = loadVerifiedFixture("northstar-pricing-v1"),
  v2 = loadVerifiedFixture("northstar-pricing-v2");

describe.skipIf(!database)("PostgreSQL monitoring", () => {
  let pool: DbPool, repo: PostgresRepository;

  beforeAll(async () => {
    if (!database) throw new Error("Missing test database.");
    const schema = `sd_${randomUUID().replaceAll("-", "")}`;
    const admin = createDbPool(database);
    try {
      await admin.query(`CREATE SCHEMA ${schema}`);
    } finally {
      await admin.end();
    }
    const url = new URL(database);
    url.searchParams.set("options", `-csearch_path=${schema}`);
    expect((await runMigrations(url.href)).length).toBeGreaterThan(0);
    expect(await runMigrations(url.href)).toEqual([]);
    pool = createDbPool(url.href);
    repo = new PostgresRepository(pool);
  });
  afterAll(async () => {
    await pool?.end();
  });

  it("claims weekly tips once, independently of monitoring alerts, with revocable consent", async () => {
    const verified = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
    });
    const pending = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: false,
    });
    const store = repo.readingProfiles.weeklyTips;
    expect(await store.get(verified.id)).toEqual({
      enabled: false,
      language: null,
      consentedAt: null,
    });
    expect(await store.set(pending.id, "en")).toBe(false);
    await pool.query(
      "UPDATE users SET email_alerts_enabled=false WHERE id=$1",
      [verified.id],
    );
    expect(await store.set(verified.id, "fr")).toBe(true);
    const another = new PostgresRepository(pool).readingProfiles.weeklyTips;
    const saved = await another.get(verified.id);
    expect(saved).toMatchObject({ enabled: true, language: "fr" });
    expect(saved.consentedAt).toBeTruthy();
    const makeDue = async () =>
      pool.query(
        "UPDATE weekly_tips SET consented_at=now()-interval '8 days',next_due=now()-interval '1 minute' WHERE user_id=$1",
        [verified.id],
      );
    expect(await store.due()).toEqual([]);
    await makeDue();
    const [id] = await store.due();
    if (!id) throw Error("Expected a due tip");
    const digest = hashSingleUseToken(randomUUID());
    const claimed = await Promise.all([
      store.claim(id, digest),
      another.claim(id, digest),
    ]);
    expect(claimed.filter(Boolean)).toHaveLength(1);
    expect(await store.due()).toEqual([]);
    expect(await store.unsubscribe(digest)).toBe(true);
    expect(await another.unsubscribe(digest)).toBe(false);
    expect((await another.get(verified.id)).enabled).toBe(false);
    expect(await store.set(verified.id, "en")).toBe(true);
    await makeDue();
    expect(await store.claim(id, digest)).toBeUndefined();
    expect(await store.unsubscribe(digest)).toBe(false);
    expect((await another.get(verified.id)).enabled).toBe(true);
    await store.set(verified.id, null);
    expect(
      (
        await pool.query("SELECT email_alerts_enabled FROM users WHERE id=$1", [
          verified.id,
        ])
      ).rows[0],
    ).toEqual({ email_alerts_enabled: false });
  });
  it("persists and clears reading preferences for the active owner only", async () => {
    const a = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
    });
    const b = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
    });
    const profile = {
      country: "CM",
      activity: "creator" as const,
      concerns: [],
      services: ["example.org"],
    };
    const empty = await repo.readingProfiles.get(a.id);
    await repo.readingProfiles.set(a.id, profile);
    const otherSession = new PostgresRepository(pool);
    expect(await otherSession.readingProfiles.get(a.id)).toEqual(profile);
    expect(await otherSession.readingProfiles.get(b.id)).toEqual(empty);
    await otherSession.readingProfiles.set(a.id, empty);
    expect(await repo.readingProfiles.get(a.id)).toEqual(empty);
    expect(
      (
        await pool.query(
          "SELECT user_id FROM reading_profiles WHERE user_id=$1",
          [a.id],
        )
      ).rowCount,
    ).toBe(0);
  });

  it("limits saved answers to their account across sessions and removes a single copy", async () => {
    const a = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
    });
    const b = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
    });
    const createdAt = new Date().toISOString();
    const id = randomUUID();
    const save = (id: string) =>
      repo.savePersonalReading({
        id,
        ownerUserId: a.id,
        createdAt,
        pagesJson: "[]",
        findingsJson: JSON.stringify({ format: "answer-v1", title: "Example" }),
      });
    await Promise.all([save(id), save(id), save(randomUUID())]);
    const other = new PostgresRepository(pool);
    expect(await other.listSavedAnswers(b.id)).toEqual([]);
    expect(await other.exportSavedAnswers(b.id)).toEqual([]);
    expect(await other.exportSavedAnswers(a.id)).toHaveLength(2);
    expect(await other.loadPersonalReading(b.id, id)).toBeNull();
    await other.removeSavedAnswer(b.id, id);
    expect(await other.listSavedAnswers(a.id)).toHaveLength(2);
    expect(await other.loadPersonalReading(a.id, id)).not.toBeNull();
    await other.removeSavedAnswer(a.id, id);
    expect(await repo.listSavedAnswers(a.id)).toHaveLength(1);
    expect(await repo.loadPersonalReading(a.id, id)).toBeNull();
  });
  it("counts one helpful reader per browser over seven days and resists replay", async () => {
    const id = "00000000-0000-4000-8000-000000000001";
    await Promise.all([
      repo.recordReadingFeedback(id, "a".repeat(64), true),
      repo.recordReadingFeedback(id, "a".repeat(64), true),
    ]);
    await repo.recordReadingFeedback(id, "b".repeat(64), false);
    await repo.recordReadingFeedback(
      id.slice(0, -1) + "2",
      "a".repeat(64),
      true,
    );
    await repo.recordReadingFeedback(
      id.slice(0, -1) + "3",
      "c".repeat(64),
      false,
    );
    await pool.query(
      "INSERT INTO reading_feedback VALUES ($1,$2,true,now()-interval '8 days')",
      [id.slice(0, -1) + "4", "d".repeat(64)],
    );
    expect(
      (await repo.getAdminOverview()).readingUsage.usefulBrowsersWeek,
    ).toBe(1);
    expect((await pool.query("SELECT * FROM reading_feedback")).rowCount).toBe(
      4,
    );
  });
  it("atomically limits concurrent Bedrock reservations across readers", async () => {
    expect(await repo.reserveReadingModelCall(0)).toBe(false);
    const reserved = await Promise.all(
      Array.from({ length: 12 }, () => repo.reserveReadingModelCall(3)),
    );
    expect(reserved.filter(Boolean)).toHaveLength(3);
    expect(await repo.reserveReadingModelCall(3)).toBe(false);
  });

  it("counts browsers separately and preserves the newest complete page without monitoring it", async () => {
    const before = await repo.getAdminOverview();
    const url = "https://example.org/legal";
    const page = {
      versionId: "b".repeat(32),
      canonicalUrl: url + "?private=test",
      title: "Terms",
      observedAt: "2026-03-01T00:00:00Z",
      quality: "complete_capture" as const,
      ...normalizeDocumentText(v2.content),
    };
    const usage = {
      readerHash: "a".repeat(64),
      question: "refund",
      pages: [page],
      bedrockAttempts: 1,
      bedrockSuccesses: 1,
      fetches: 1,
      createdAt: page.observedAt,
    };
    await Promise.all([
      repo.recordReadingUsage(usage),
      repo.recordReadingUsage({
        ...usage,
        createdAt: "2026-02-01T00:00:00Z",
        pages: [{ ...page, ...normalizeDocumentText(v1.content) }],
      }),
    ]);
    await repo.recordReadingUsage({
      ...usage,
      readerHash: "b".repeat(64),
      question: "overview",
      createdAt: "2026-04-01T00:00:00Z",
      pages: [{ ...page, quality: "access_restricted", normalizedText: "" }],
      bedrockAttempts: 0,
      bedrockSuccesses: 0,
    });
    await expect(
      repo.recordReadingUsage({
        ...usage,
        readerHash: "c".repeat(64),
        bedrockSuccesses: 2,
      }),
    ).rejects.toThrow();
    const after = await repo.getAdminOverview();
    expect(after.sharedSources).toEqual(before.sharedSources);
    expect(after.analytics.totalActiveSubscriptions).toBe(
      before.analytics.totalActiveSubscriptions,
    );
    expect(after.readingUsage).toMatchObject({
      measured: 3,
      successful: 2,
      distribution: [{ question: "refund", requests: 2 }],
      browsers: 1,
      questions: 2,
      requests: 3,
      fetches: 3,
      attempts: 2,
      successes: 2,
      pages: 1,
      archived: 1,
      topPages: [{ url, attempts: 3, captures: 2 }],
    });
    expect(
      (
        await pool.query(
          "SELECT display_url, normalized_text FROM reading_pages",
        )
      ).rows,
    ).toEqual([{ display_url: url, normalized_text: page.normalizedText }]);
  });

  it("versions public policies without refreshing the capture time on reuse", async () => {
    const url = "https://example.org/privacy";
    const record = (content: string, at: string, reused = false) =>
      repo.recordReadingUsage({
        readerHash: "c".repeat(64),
        question: "overview",
        bedrockAttempts: 0,
        bedrockSuccesses: 0,
        fetches: reused ? 0 : 1,
        createdAt: at,
        pages: [
          {
            canonicalUrl: url,
            versionId: "c".repeat(32),
            title: "Privacy",
            observedAt: at,
            quality: "complete_capture",
            ...normalizeDocumentText(content),
            reused,
          },
        ],
      });
    await Promise.all([
      record(v2.content, "2026-12-18T09:00:00Z"),
      record(v1.content, "2026-12-18T08:00:00Z"),
    ]);
    await record(v2.content, "2026-12-18T22:00:00Z", true);
    const now = new Date("2026-12-18T23:00:00Z");
    const word = normalizeDocumentText(v2.content).normalizedText.match(
      /[a-z]{4,}/i,
    )?.[0];
    if (!word) throw new Error("missing term");
    expect(
      await repo.searchPublicPolicies("https://example.org/", word, now),
    ).toEqual([url]);
    expect(
      await repo.searchPublicPolicies(
        "https://example.org.invalid/",
        word,
        now,
      ),
    ).toEqual([]);
    const row = await repo.latestPublicPolicy(url, now);
    expect(verifiedPolicy(url, row)).toMatchObject({
      observedAt: "2026-12-18T09:00:00.000Z",
      normalizedText: normalizeDocumentText(v2.content).normalizedText,
      reused: true,
    });
    expect(
      verifiedPolicy(url, { ...Object(row), normalizedText: "tampered" }),
    ).toBeNull();
    expect(await repo.latestPublicPolicy(url + "?private=1", now)).toBeNull();
    expect(
      await repo.latestPublicPolicy(url, new Date("2026-12-19T09:00:01Z")),
    ).toBeNull();
    expect(
      (await pool.query("SELECT sha256 FROM reading_versions")).rows,
    ).toHaveLength(2);
  });

  it("refreshes a changed price after expiry while preserving dated answers and watch consent", async () => {
    const rawUrl = "https://northstar.example.org/pricing";
    const before = await repo.getAdminOverview();
    const start = Date.parse("2026-12-01T00:00:00Z");
    const hour = 3600000;
    const read = vi.fn(async (content: string) => ({
      httpStatus: content ? 200 : 503,
      rawHtml: "",
      extractedText: content,
      provenance: "live_raw_html" as const,
    }));
    async function inspect(
      offset: number,
      content: string,
      previous?: StoredReading,
    ) {
      const result = await collectSuppliedReading({
        rawUrl,
        question: "price",
        holderId: "test",
        ownerKey: "owner",
        ipHash: "test",
        now: new Date(start + offset * hour),
        previous,
        lookup: (url, now) => repo.latestPublicPolicy(url, now),
        reserve: () => true,
        read: () => read(content),
        store: {
          load: async () => null,
          save: async (reading) =>
            repo.recordReadingUsage({
              readerHash: "d".repeat(64),
              question: "price",
              pages: reading.pages,
              createdAt: reading.createdAt,
              bedrockAttempts: 0,
              bedrockSuccesses: 0,
              fetches: reading.pages[0]?.reused ? 0 : 1,
            }),
        },
      });
      if (!result.ok) throw new Error("Expected a price reading");
      return result.reading;
    }
    const quote = (r: StoredReading) =>
      r.findings.find((f) => f.questionId === "price")?.evidence[0];
    const first = await inspect(0, v1.content);
    expect(quote(first)?.excerpt).toContain("$9 per seat");
    const cached = await inspect(1, v2.content);
    expect(quote(cached)).toEqual(quote(first));
    expect(read).toHaveBeenCalledTimes(1);
    const updated = await inspect(25, v2.content);
    expect(quote(updated)?.excerpt).toContain("$19 per seat");
    expect(quote(updated)?.versionId).not.toBe(quote(first)?.versionId);
    expect(
      await repo.searchPublicPolicies(
        "https://northstar.example.org/",
        "roll",
        new Date(start + 25 * hour),
      ),
    ).toEqual([]);
    expect(
      await repo.searchPublicPolicies(
        "https://northstar.example.org/",
        "expire",
        new Date(start + 25 * hour),
      ),
    ).toEqual([rawUrl]);
    expect(quote(await inspect(26, v2.content, first))).toEqual(quote(first));
    expect(read).toHaveBeenCalledTimes(2);
    expect(quote(await inspect(50, ""))).toBeUndefined();
    expect(quote(await inspect(51, v2.content))?.versionId).toBe(
      quote(updated)?.versionId,
    );
    expect(quote(await inspect(76, v1.content))?.excerpt).toContain(
      "$9 per seat",
    );
    expect(read).toHaveBeenCalledTimes(5);
    const versions = await pool.query(
      "SELECT v.sha256 FROM reading_versions v JOIN reading_pages p USING(url_hash) WHERE p.display_url=$1",
      [rawUrl],
    );
    expect(versions.rows).toHaveLength(2);
    const after = await repo.getAdminOverview();
    expect(after.sharedSources).toEqual(before.sharedSources);
    expect(after.analytics.totalActiveSubscriptions).toBe(
      before.analytics.totalActiveSubscriptions,
    );
  });

  it("aggregates visits and provider counts independently, including partial usage", async () => {
    const ai = {
      provider: "bedrock",
      model: "test",
      scope: "reading" as const,
      inputTokens: 11,
      outputTokens: 5,
    };
    const initial = (await repo.getAdminOverview()).readingUsage;
    await Promise.all([
      ...Array.from({ length: 5 }, () => repo.recordReadingVisit()),
      repo.recordAiUsage(ai),
      repo.recordAiUsage({ ...ai, outputTokens: null }),
      repo.recordAiUsage({
        ...ai,
        scope: "monitoring",
        inputTokens: null,
        outputTokens: null,
      }),
      repo.recordAiUsage({ ...ai, scope: "admin", provider: "grok" }),
    ]);
    await expect(
      repo.recordAiUsage({ ...ai, inputTokens: -1 }),
    ).rejects.toThrow();
    const usage = (await repo.getAdminOverview()).readingUsage;
    expect(usage.visits).toBe(initial.visits + 5);
    expect(usage.requests).toBe(initial.requests);
    expect(usage.ai).toEqual([
      {
        provider: "grok",
        model: "test",
        scope: "admin",
        calls: 1,
        inputTokens: "11",
        outputTokens: "5",
        missingInput: 0,
        missingOutput: 0,
      },
      {
        provider: "bedrock",
        model: "test",
        scope: "monitoring",
        calls: 1,
        inputTokens: "0",
        outputTokens: "0",
        missingInput: 1,
        missingOutput: 1,
      },
      {
        provider: "bedrock",
        model: "test",
        scope: "reading",
        calls: 2,
        inputTokens: "22",
        outputTokens: "5",
        missingInput: 0,
        missingOutput: 1,
      },
    ]);
  });

  async function setup() {
    const sourceId = randomUUID(),
      userId = randomUUID(),
      other = randomUUID(),
      unverified = randomUUID();
    const source = {
      sourceId,
      companyName: v1.companyName,
      documentTitle: "Pricing",
      sourceUrl: `${v1.sourceUrl}/${sourceId}`,
    };
    await pool.query(
      `INSERT INTO shared_sources (id,company_name,domain,document_title,category,canonical_url)
      VALUES ($1,$2,'example.com','Pricing','pricing',$3)`,
      [sourceId, source.companyName, source.sourceUrl],
    );
    for (const id of [userId, other, unverified]) {
      await pool.query(
        `INSERT INTO users(id,email_normalized,email_verified,email_verified_at,email_alerts_enabled)
         VALUES ($1,$2,$3,CASE WHEN $3 THEN NOW() END,true)`,
        [id, `${id}@example.com`, id !== unverified],
      );
      await pool.query(
        `INSERT INTO user_subscriptions(user_id,shared_source_id,expires_at) VALUES ($1,$2,NOW()+INTERVAL '7 days')`,
        [id, sourceId],
      );
    }
    const baselineStore = new PostgresMonitorState(repo, config.sessionSecret);
    const capture = (text: string, httpStatus = 200) =>
      recordObservedDocument({
        source,
        baselineStore,
        httpStatus,
        rawHtml: "",
        extractedText: text,
        provenance: "live_raw_html",
      });
    expect((await capture(v1.content)).status).toBe("initialized_baseline");
    return {
      sourceId,
      userId,
      other,
      unverified,
      baselineStore,
      capture,
      sourceUrl: source.sourceUrl,
    };
  }

  it("refreshes each active watch once, preserving pauses, pending retries and recent checks", async () => {
    const active = await setup(),
      paused = await setup(),
      waiting = await setup(),
      inactive = await setup(),
      recent = await setup();
    await pool.query(
      "UPDATE shared_sources SET last_checked_at=NOW()-interval '1 hour', uses_context_changes=true WHERE id=ANY($1::uuid[])",
      [[active.sourceId, paused.sourceId, waiting.sourceId, inactive.sourceId]],
    );
    await repo.setAdminSourcePause(paused.sourceId, true);
    await pool.query(
      "UPDATE user_subscriptions SET status='paused' WHERE shared_source_id=$1",
      [inactive.sourceId],
    );
    const now = new Date();
    const retry = new Date(now.getTime() + 3600000);
    await pool.query("UPDATE shared_sources SET recheck_at=$2 WHERE id=$1", [
      waiting.sourceId,
      retry,
    ]);
    await repo.updateInstanceSettings({ killSwitchActive: true });
    try {
      expect(await repo.requestActiveRechecks(now)).toBe(0);
    } finally {
      await repo.updateInstanceSettings({ killSwitchActive: false });
    }
    const cfg = loadConfig({
      NODE_ENV: "test",
      CONTEXT_DEV_API_KEY: "test",
      ENABLE_CONTEXT_CHANGES: "true",
    });
    const read = vi.fn(async () => ({
      httpStatus: 200,
      rawHtml: "",
      extractedText: v1.content,
      provenance: "live_raw_html" as const,
    }));
    const network = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected network request"));
    try {
      const run = () =>
        runPersistentMonitorCycle(repo, cfg, {
          now,
          refreshActive: true,
          read,
        });
      const results = await Promise.all([run(), run()]);
      expect(results.map((r) => r.requested).sort()).toEqual([0, 1]);
      expect(results.map((r) => r.unchanged).sort()).toEqual([0, 1]);
      expect(await run()).toMatchObject({
        requested: 0,
        checked: 0,
        errors: [],
      });
      expect(read).toHaveBeenCalledExactlyOnceWith(active.sourceUrl);
      expect(network).not.toHaveBeenCalled();
      expect((await repo.getSharedSource(waiting.sourceId))?.recheckAt).toBe(
        retry.toISOString(),
      );
      expect(
        (await repo.getSharedSource(recent.sourceId))?.recheckAt,
      ).toBeNull();
    } finally {
      network.mockRestore();
    }
  });

  it("lists only curated and domain-discovered pages and accepts a single operator insert", async () => {
    const domain = `${randomUUID()}.example.com`;
    const source = {
      companyName: "Atelier",
      domain,
      documentTitle: "Offres",
      category: "pricing" as const,
      sourceUrl: `https://${domain}/offres`,
    };
    const search = () =>
      repo.listDiscoveredDocuments({ domain, categories: ["pricing"] });
    await repo.upsertSharedSource({
      ...source,
      sourceUrl: `https://${domain}/private`,
    });
    await repo.upsertDiscoveredDocuments(
      [{ ...source, sourceUrl: `https://${domain}/direct` }],
      "direct",
    );
    await pool.query(
      `INSERT INTO discovered_documents (company_name, domain, document_title, category, canonical_url) VALUES ('Atelier', $1,'Pricing','pricing',$2)`,
      [domain, `https://${domain}/legacy`],
    );
    expect(await search()).toEqual([]);
    const results = await Promise.all([
      repo.addAdminSource(source),
      repo.addAdminSource({
        ...source,
        sourceUrl: source.sourceUrl + "#plans",
      }),
    ]);
    expect(results.sort()).toEqual([false, true]);
    const [curated] = await search();
    if (!curated) throw new Error("Missing operator entry");
    expect(curated).toMatchObject({
      curated: true,
      canonicalUrl: source.sourceUrl,
    });
    expect(await repo.getDiscoveredDocumentsByIds([curated.id])).toEqual([
      curated,
    ]);
    expect(await repo.getContextMonitorBinding(source.sourceUrl)).toMatchObject(
      { monitorId: null, state: "not_configured" },
    );
    expect(
      (await repo.listMonitorTargets()).some(
        (source) => source.sourceId === curated.id,
      ),
    ).toBe(false);
    const found = await repo.upsertDiscoveredDocuments(
      [{ ...source, sourceUrl: `https://${domain}/prices` }],
      "domain",
    );
    expect(await search()).toEqual([curated, ...found]);
    await pool.query(
      "UPDATE shared_sources SET paused_by_admin=true WHERE id=$1",
      [curated.id],
    );
    expect(await search()).toEqual(found);
    expect(await repo.getDiscoveredDocumentsByIds([curated.id])).toEqual([]);
  });

  it("keeps ambiguous creation charges and pauses only the provider match after a lost response", async () => {
    const url = `https://example.com/${randomUUID()}`;
    const now = new Date();
    const first = await repo.reserveMonitorCredits(url, now, "refused");
    await repo.endUnboundCreation("refused", "refused");
    const second = await repo.reserveMonitorCredits(url, now, "waiting");
    expect(second.reservationId).not.toEqual(first.reservationId);
    await expect(
      repo.reserveMonitorCredits(url, now, "duplicate"),
    ).rejects.toMatchObject({ code: "MONITOR_CONFIRMATION_PENDING" });
    const paused: string[] = [];
    let webhook = "unknown";
    const provider = new ContextDevMonitorProvider({
      apiKey: "local",
      fetchImpl: async (input, init) => {
        const request = new URL(String(input));
        if (init?.method === "PATCH") {
          paused.push(request.pathname);
          return Response.json({});
        }
        const tag = `sd-${second.reservationId}`;
        if (request.searchParams.get("tags") !== tag)
          throw new Error("Missing creation filter.");
        return Response.json({
          data: [
            {
              id: "mon_lost",
              tags: [tag],
              status: "failed",
              target: { url },
              webhook: {
                url: `${config.appBaseUrl}/api/webhooks/context/${webhook}`,
              },
            },
          ],
          next_cursor: null,
        });
      },
    });
    const due = () =>
      pool.query("UPDATE pending_monitor_creations SET next_attempt_at=NOW()");
    await due();
    expect(await reconcileMonitors(repo, config, { provider })).toContain(
      "unconfirmed",
    );
    expect(paused).toEqual([]);
    webhook = "waiting";
    await due();
    expect(await reconcileMonitors(repo, config, { provider })).toEqual([]);
    expect(paused).toEqual(["/v1/monitors/mon_lost"]);
    expect(
      (
        await pool.query(
          "SELECT status,reference_id FROM budget_ledger WHERE id=$1",
          [second.reservationId],
        )
      ).rows[0],
    ).toMatchObject({ status: "reserved", reference_id: null });
    expect(
      (await repo.reserveMonitorCredits(url, now)).reservationId,
    ).not.toEqual(second.reservationId);
  });

  it("rolls back a failed enqueue and retains both documents for the right subscribers after restart", async () => {
    const { sourceId, userId, other, unverified, baselineStore, capture } =
      await setup();
    await expect(
      pool.query(
        `INSERT INTO user_subscriptions(user_id,shared_source_id,expires_at) VALUES ($1,$2,NOW())`,
        [userId, sourceId],
      ),
    ).rejects.toMatchObject({ code: "23505" });
    expect((await capture(v2.content, 503)).status).toBe("preserved_baseline");
    vi.spyOn(repo.changes, "enqueue").mockRejectedValueOnce(
      new Error("Unavailable"),
    );
    await expect(capture(v2.content)).rejects.toThrow("Unavailable");
    expect((await baselineStore.getBaseline(sourceId))?.contentHash).toBe(
      v1.sha256,
    );
    expect(
      (
        await pool.query(
          "SELECT id FROM document_snapshots WHERE shared_source_id=$1",
          [sourceId],
        )
      ).rowCount,
    ).toBe(1);
    expect((await capture(v2.content)).status).toBe("change_detected");
    expect((await capture(v2.content)).status).toBe("no_change");
    const changes = new PostgresRepository(pool).changes;
    const [change] = await changes.listForUser(userId);
    if (!change) throw new Error("Expected an archived change");
    expect(await changes.listForUser(other)).toEqual([change]);
    expect(change.summary).toContain("$19 instead of $9");
    expect((await changes.listForUser(userId, "fr"))[0]?.summary).toContain(
      "$19 au lieu de $9",
    );
    expect(await changes.findForUser(other, change.id)).toMatchObject({
      oldText: v1.content,
      newText: v2.content,
      diff: { oldSha256: v1.sha256, newSha256: v2.sha256 },
    });
    expect(await changes.findForUser(unverified, change.id)).toBeNull();
    expect(await changes.findForUser(randomUUID(), change.id)).toBeNull();
    expect(await changes.findForUser(userId, "invalid")).toBeNull();
    expect(await changes.findForUser(userId, randomUUID())).toBeNull();
    expect((await capture(v1.content)).status).toBe("change_detected");
    expect(await changes.listForUser(other)).toHaveLength(2);
  });
  it("keeps history while excluding unrelated countries before explanation and rechecking before send", async () => {
    const { sourceId, userId, other, capture } = await setup();
    const profile = await repo.readingProfiles.get(userId);
    await repo.readingProfiles.set(userId, { ...profile, country: "CM" });
    await repo.readingProfiles.set(other, { ...profile, country: "CA" });
    expect(
      (await capture(v1.content + "\nCanada: The price is $21.")).status,
    ).toBe("change_detected");
    const [change] = await repo.changes.listForUser(userId);
    if (!change) throw Error("Expected an archived change");
    expect(change.areas).toEqual(["CA"]);
    const batch = await repo.changes.leaseBatch(change.id);
    if (!batch?.change) throw Error("Expected a verified comparison");
    expect(batch.recipients).toHaveLength(1);
    const [recipient] = batch.recipients;
    if (!recipient) throw Error("Missing recipient");
    await repo.readingProfiles.set(other, { ...profile, country: "FR" });
    expect(
      await repo.changes.claimSend(
        change.id,
        recipient.subscriptionId,
        recipient.leaseId,
        hashSingleUseToken(randomUUID()),
        batch.excludedCountries,
      ),
    ).toBeUndefined();
    const rows = await pool.query(
      "SELECT state,lease_id FROM change_recipients WHERE change_id=$1",
      [change.id],
    );
    expect(rows.rows).toEqual([
      { state: "skipped", lease_id: null },
      { state: "skipped", lease_id: null },
    ]);
    expect((await repo.changes.findForUser(userId, change.id))?.areas).toEqual([
      "CA",
    ]);
    const email = new LocalEmailProvider();
    await repo.readingProfiles.set(other, profile);
    await capture(v1.content + "\nCanada: The price is $35.");
    expect(
      await deliverPendingChanges(repo, config, { sourceId, email }),
    ).toEqual({ sent: 1, failed: 0 });
    expect(email.sent.map((item) => item.to)).toEqual([other + "@example.com"]);
    await capture(
      v1.content + "\nCanada: The price is $45.\nFees changed for all users.",
    );
    expect(
      await deliverPendingChanges(repo, config, { sourceId, email }),
    ).toEqual({ sent: 2, failed: 0 });
  });
  it("checks consent again after a lost acknowledgement and concurrent restarts", async () => {
    const { userId, other, sourceId, capture } = await setup();
    await capture(v2.content);
    const [change] = await repo.changes.listForUser(userId);
    const mail = new LocalEmailProvider();
    const email = {
      providerName: mail.providerName,
      send: async (message: EmailMessage) => {
        await mail.send(message);
        throw new Error("Acknowledgement lost");
      },
    };
    expect(
      await deliverPendingChanges(repo, config, { sourceId, email }),
    ).toEqual({ failed: 2, sent: 0 });
    const previous = mail.sent.find(
      (message) => message.to === other + "@example.com",
    );
    expect(previous?.notificationKey).toBeTruthy();
    await repo.updateUserProfile({ userId, emailAlertsEnabled: false });
    await pool.query(
      "UPDATE change_recipients SET next_attempt_at=NOW() WHERE change_id=$1",
      [change?.id],
    );
    const retry = new LocalEmailProvider();
    const resume = () =>
      deliverPendingChanges(repo, config, { sourceId, email: retry });
    await Promise.all([resume(), resume()]);
    expect(retry.sent).toEqual([previous]);
  });

  it("retries only failed recipients with the same message and a single-use opt-out link", async () => {
    const { sourceId, userId, capture } = await setup();
    await capture(v2.content);
    const mail = new LocalEmailProvider();
    const attempts: EmailMessage[] = [];
    const email = {
      providerName: mail.providerName,
      send: async (message: EmailMessage) => {
        attempts.push(message);
        if (attempts.length === 1) throw new Error("Temporary outage");
        return mail.send(message);
      },
    };
    const callModel = vi.fn(async () =>
      JSON.stringify({
        language: "fr",
        summary: "Le tarif passe de $9 à $19.",
        potentialImpact: "high",
        recommendedReview: "Vérifiez votre prochaine facture.",
        claims: [
          {
            title: "Tarif",
            detail: "Nouveau prix.",
            oldQuote: "$9",
            newQuote: "$19",
          },
        ],
        uncertainties: [],
      }),
    );
    const explainer = new ByokChangeExplainer({
      provider: "bedrock",
      callModel,
    });
    const send = () =>
      deliverPendingChanges(repo, config, { sourceId, email, explainer });
    await Promise.all([send(), send(), send()]);
    expect(attempts).toHaveLength(2);
    const [change] = await repo.changes.listForUser(userId);
    expect(attempts[0]?.text).toContain(`/fr/app/changes/${change?.id}`);
    expect(attempts[0]?.text).toContain("$9");
    expect(attempts[0]?.text).toContain("$19");
    await pool.query(
      "UPDATE change_recipients SET next_attempt_at=NOW() WHERE change_id=$1",
      [change?.id],
    );
    await pool.query(
      "UPDATE users SET alert_language='en' WHERE email_normalized=$1",
      [attempts[0]?.to],
    );
    expect(await send()).toEqual({ sent: 1, failed: 0 });
    expect(attempts[2]).toEqual(attempts[0]);
    expect(callModel).toHaveBeenCalledTimes(1);
    expect(attempts[2]?.html).toContain("Vérifiez votre prochaine facture.");
    expect(attempts[2]?.text).toContain("Le tarif passe de $9 à $19.");
    const url = new URL(attempts[2]?.unsubscribeUrl ?? "");
    expect(url.pathname).toBe("/api/unsubscribe");
    const hash = hashSingleUseToken(url.searchParams.get("token") ?? "");
    const consume = () =>
      repo.consumeAuthToken(hash, "unsubscribe", new Date().toISOString());
    expect(await consume()).toBeTruthy();
    expect(await consume()).toBeNull();
  });

  it("checks consent and language again after analysis and pauses deliveries during a global stop", async () => {
    const { sourceId, userId, other, capture } = await setup();
    await capture(v2.content);
    const email = new LocalEmailProvider();
    const explain = vi.fn(async () => {
      await pool.query(
        "UPDATE users SET email_alerts_enabled=false WHERE id=$1",
        [userId],
      );
      await pool.query("UPDATE users SET alert_language='en' WHERE id=$1", [
        other,
      ]);
      throw new Error("Use deterministic fallback");
    });
    const send = () =>
      deliverPendingChanges(repo, config, {
        sourceId,
        email,
        explainer: { providerName: "openai", explain },
      });
    await repo.updateInstanceSettings({ killSwitchActive: true });
    expect(await send()).toEqual({ sent: 0, failed: 0 });
    expect(explain).not.toHaveBeenCalled();
    await repo.updateInstanceSettings({ killSwitchActive: false });
    expect(await send()).toEqual({ sent: 1, failed: 0 });
    expect(explain).toHaveBeenCalledTimes(2);
    expect(email.sent.map((message) => message.locale)).toEqual(["en"]);
    expect(await repo.changes.listForUser(userId)).toHaveLength(1);
  });

  it("does not publish a change from a damaged baseline", async () => {
    const { sourceId, userId, capture } = await setup();
    await pool.query(
      "UPDATE shared_sources SET last_baseline_text=$2 WHERE id=$1",
      [sourceId, v2.content],
    );
    await expect(capture(v1.content)).rejects.toThrow("integrity check");
    expect(await repo.changes.listForUser(userId)).toEqual([]);
  });

  it("keeps the daily check due after a heartbeat and honors run-level changes once per subscriber", async () => {
    const { sourceId, userId, other } = await setup();
    const email = new LocalEmailProvider();
    const read = vi.fn(async () => ({
      httpStatus: 200,
      rawHtml: "",
      extractedText: v2.content,
      provenance: "live_raw_html" as const,
    }));
    const complete = async (changed: boolean) => {
      const deliveryId = randomUUID();
      await repo.persistContextWebhookEvent({
        deliveryId,
        eventType: "run.completed",
        sourceId,
        watchToken: "local",
        payloadSha256: v1.sha256,
        payloadJson: {
          id: deliveryId,
          event: "run.completed",
          created_at: v1.observedAtUtc,
          data: {
            change: null,
            run: {
              id: randomUUID(),
              status: "completed",
              change_detected: changed,
              change_id: changed ? randomUUID() : null,
            },
          },
        },
      });
      return processStoredEvent(repo, config, deliveryId, read);
    };
    await pool.query(
      "UPDATE shared_sources SET last_checked_at=NOW()-INTERVAL '23 hours' WHERE id=$1",
      [sourceId],
    );
    const last = (await repo.getSharedSource(sourceId))?.lastCheckedAt;
    expect(await complete(false)).toBe(true);
    expect(read).not.toHaveBeenCalled();
    expect((await repo.getSharedSource(sourceId))?.lastCheckedAt).toBe(last);
    expect(
      await deliverPendingChanges(repo, config, { sourceId, email }),
    ).toEqual({ sent: 0, failed: 0 });
    await Promise.all([complete(true), complete(true)]);
    expect(await repo.changes.listForUser(userId)).toHaveLength(1);
    await deliverPendingChanges(repo, config, { sourceId, email });
    await deliverPendingChanges(repo, config, { sourceId, email });
    expect(email.sent.map(({ to }) => to).sort()).toEqual(
      [`${userId}@example.com`, `${other}@example.com`].sort(),
    );
  });

  it("replays incomplete webhooks safely and shares a baseline with manual checks", async () => {
    const { sourceId, userId, unverified } = await setup();
    const save = async (
      deliveryId: string,
      eventType: "change.detected" | "run.completed",
    ) =>
      repo.persistContextWebhookEvent({
        deliveryId,
        eventType,
        sourceId,
        watchToken: "local",
        payloadSha256: v1.sha256,
        payloadJson: {
          id: deliveryId,
          event: eventType,
          created_at: v1.observedAtUtc,
          data: { run: { id: randomUUID() } },
        },
      });
    const read = vi.fn(async () => ({
      httpStatus: 503,
      rawHtml: "",
      extractedText: v2.content,
      provenance: "live_raw_html" as const,
    }));
    const id = randomUUID();
    expect(await save(id, "change.detected")).toEqual({ duplicate: false });
    expect(await processStoredEvent(repo, config, id, read)).toBe(false);
    expect(await repo.pendingWebhookIds()).toContain(id);
    await repo.updateInstanceSettings({ killSwitchActive: true });
    for (let attempt = 0; attempt < 6; attempt++)
      await processStoredEvent(repo, config, id, read);
    expect(await repo.getContextWebhookEventStatus(id)).toBe("received");
    expect(read).toHaveBeenCalledTimes(1);
    await repo.updateInstanceSettings({ killSwitchActive: false });
    expect(await repo.changes.listForUser(userId)).toHaveLength(0);
    read.mockResolvedValue({
      httpStatus: 200,
      rawHtml: "",
      extractedText: v2.content,
      provenance: "live_raw_html",
    });
    expect(await processStoredEvent(repo, config, id, read)).toBe(true);
    expect(await processStoredEvent(repo, config, id, read)).toBe(true);
    expect(await repo.pendingWebhookIds()).not.toContain(id);
    expect(await repo.changes.listForUser(userId)).toHaveLength(1);
    expect(read).toHaveBeenCalledTimes(2);
    const heartbeat = randomUUID();
    await save(heartbeat, "run.completed");
    await pool.query(
      "UPDATE shared_sources SET last_checked_at=NOW()-INTERVAL '1 day' WHERE id=$1",
      [sourceId],
    );
    const last = (await repo.getSharedSource(sourceId))?.lastCheckedAt;
    expect(await processStoredEvent(repo, config, heartbeat, read)).toBe(true);
    expect((await repo.getSharedSource(sourceId))?.lastCheckedAt).not.toBe(
      last,
    );
    expect(
      await checkSource(repo, config, sourceId, {
        trigger: "manual",
        userId: unverified,
        read,
      }),
    ).toBeNull();
    expect(read).toHaveBeenCalledTimes(3);
    read.mockResolvedValue({
      httpStatus: 200,
      rawHtml: "",
      extractedText: v1.content,
      provenance: "live_raw_html",
    });
    expect(
      await checkSource(repo, config, sourceId, {
        trigger: "manual",
        userId,
        read,
      }),
    ).toMatchObject({ status: "change_detected" });
    expect(await repo.changes.listForUser(userId)).toHaveLength(2);
  });

  it("keeps one policy for both publishers without letting a direct submission modify it", async () => {
    const domain = randomUUID() + ".example.org";
    const host = "legal." + domain;
    const page = {
      domain,
      companyName: "Example",
      documentTitle: "Terms of service",
      sourceUrl: "https://" + host + "/legal",
      category: "tos" as const,
    };
    const [original] = await repo.upsertDiscoveredDocuments([page], "domain");
    const search = (site: string) =>
      repo.listDiscoveredDocuments({
        domain: site,
        categories: ["tos", "privacy"],
      });
    const personal = {
      ...page,
      domain: host,
      category: "privacy" as const,
      documentTitle: "Privacy",
    };
    await repo.upsertDiscoveredDocuments([personal], "direct");
    expect(await search(host)).toEqual([]);
    expect(await search(domain)).toEqual([original]);
    await Promise.all([
      repo.upsertDiscoveredDocuments([{ ...page, domain: host }], "domain"),
      repo.upsertDiscoveredDocuments([personal], "direct"),
      repo.upsertDiscoveredDocuments([{ ...page, domain: host }], "domain"),
    ]);
    expect(await search(domain)).toEqual([original]);
    expect(await search(host)).toEqual([original]);
  });

  it("pauses once, respects other subscribers, and renews from the later date", async () => {
    const { sourceId, userId, other } = await setup();
    await pool.query(
      "UPDATE shared_sources SET context_monitor_id=$1::uuid::text,context_monitor_state='active' WHERE id=$1::uuid",
      [sourceId],
    );
    const provider = {
      getActiveMonitorCount: async () => ({ used: 0, limit: 10 }),
      pauseMonitor: vi.fn(async () => {}),
      resumeMonitor: vi.fn(async () => {}),
    };
    const update = async (owner: string, action: SubscriptionAction) => {
      const [sub] = await repo.listUserSubscriptions(owner);
      if (!sub) throw new Error("Missing subscription");
      return updateSubscription({
        repository: repo,
        config,
        provider,
        id: sub.id,
        userId: owner,
        action,
      });
    };
    await Promise.all([update(userId, "pause"), update(userId, "pause")]);
    expect(provider.pauseMonitor).not.toHaveBeenCalled();
    const count = vi
      .spyOn(PostgresRepository.prototype, "countActiveMonitorSubscribers")
      .mockRejectedValueOnce(new Error("Unavailable"));
    await expect(update(other, "pause")).rejects.toThrow("Unavailable");
    count.mockRestore();
    expect((await repo.listUserSubscriptions(other))[0]?.status).toBe("active");
    expect(await update(other, "pause")).toMatchObject({
      status: "paused",
      sourceStatus: "paused",
    });
    await update(other, "pause");
    expect(provider.pauseMonitor).toHaveBeenCalledTimes(1);
    const resumed = await update(other, "resume");
    expect(resumed).toMatchObject({ status: "active", sourceStatus: "active" });
    await update(other, "resume");
    expect(provider.resumeMonitor).toHaveBeenCalledTimes(1);
    await repo.updateInstanceSettings({ defaultWindowDays: 7 });
    const renewed = await update(other, "renew");
    expect(
      Date.parse(renewed?.expiresAt ?? "") -
        Date.parse(resumed?.expiresAt ?? ""),
    ).toBe(7 * 86400000);
    await pool.query(
      "UPDATE user_subscriptions SET expires_at=NOW()-INTERVAL '2 days' WHERE user_id=$1",
      [userId],
    );
    await expect(update(userId, "resume")).rejects.toMatchObject({
      code: "INVALID_INPUT",
    });
    const later = await update(userId, "renew");
    expect(
      Math.abs(Date.parse(later?.expiresAt ?? "") - Date.now() - 7 * 86400000),
    ).toBeLessThan(5000);
    await repo.updateInstanceSettings({ defaultWindowDays: 30 });
  });

  it("checks only due sources and expires subscriptions even while monitoring is stopped", async () => {
    const { sourceId, userId, other } = await setup();
    await pool.query(
      "UPDATE shared_sources SET last_checked_at=NOW()-INTERVAL '3 days',context_monitor_id=id::text,context_monitor_state='active' WHERE id=$1",
      [sourceId],
    );
    await pool.query(
      "UPDATE user_subscriptions SET expires_at=NOW()-INTERVAL '1 hour' WHERE shared_source_id=$1",
      [sourceId],
    );
    const read = vi.fn(async () => ({
      httpStatus: 200,
      rawHtml: "",
      extractedText: v2.content,
      provenance: "live_raw_html" as const,
    }));
    const provider = {
      getActiveMonitorCount: async () => ({ used: 0, limit: 10 }),
      pauseMonitor: vi.fn(async () => {}),
      resumeMonitor: vi.fn(async () => {}),
    };
    const run = () =>
      runPersistentMonitorCycle(repo, config, { provider, read });
    const first = await run();
    expect(first).toMatchObject({
      expiredSubscriptions: 3,
      checked: 1,
      changesDetected: 1,
      errors: [],
    });
    expect((await run()).checked).toBe(0);
    expect(await repo.changes.listForUser(userId)).toHaveLength(0);
    expect(read).toHaveBeenCalledTimes(1);
    expect(provider.pauseMonitor).not.toHaveBeenCalledWith(sourceId);
    await pool.query(
      "UPDATE user_subscriptions SET expires_at=NOW()-INTERVAL '25 hours' WHERE shared_source_id=$1",
      [sourceId],
    );
    await run();
    expect(provider.pauseMonitor).toHaveBeenCalledWith(sourceId);
    await pool.query(
      "UPDATE user_subscriptions SET status='active' WHERE user_id=$1",
      [other],
    );
    await repo.updateInstanceSettings({ killSwitchActive: true });
    expect(await run()).toMatchObject({
      checked: 0,
      expiredSubscriptions: 1,
      skippedByKillSwitch: true,
    });
    await repo.updateInstanceSettings({ killSwitchActive: false });
  });

  it("suspends remote monitors and keeps an administrator pause after global restart", async () => {
    const { sourceId } = await setup();
    await pool.query(
      "UPDATE shared_sources SET context_monitor_id=id::text,context_monitor_state='active' WHERE id=$1",
      [sourceId],
    );
    const source = await repo.getSharedSource(sourceId);
    if (!source) throw new Error("Missing source");
    const provider = {
      getActiveMonitorCount: async () => ({ used: 0, limit: 10 }),
      pauseMonitor: vi.fn(async () => {}),
      resumeMonitor: vi.fn(async () => {}),
    };
    const sync = (pauseByAdmin?: boolean) =>
      reconcileMonitor(repo, config, source.canonicalUrl, {
        provider,
        pauseByAdmin,
      });
    await repo.updateInstanceSettings({ killSwitchActive: true });
    await sync();
    expect(provider.pauseMonitor).toHaveBeenCalledWith(sourceId);
    await sync(true);
    await repo.updateInstanceSettings({ killSwitchActive: false });
    await sync();
    expect(provider.resumeMonitor).not.toHaveBeenCalled();
    await sync(false);
    expect(provider.resumeMonitor).toHaveBeenCalledWith(sourceId);
    expect((await repo.getSharedSource(sourceId))?.status).toBe("active");
    await repo.updateInstanceSettings({ monthlyCreditCap: 0 });
    await expect(sync()).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect((await repo.getSharedSource(sourceId))?.status).toBe("paused");
    await repo.updateInstanceSettings({ monthlyCreditCap: 10000 });
  });

  it("retries account mail without a second registration and atomically applies one-click links", async () => {
    const { unverified, userId } = await setup();
    const mail = new LocalEmailProvider();
    const attempts: EmailMessage[] = [];
    const provider = {
      providerName: mail.providerName,
      send: async (message: EmailMessage) => {
        attempts.push(message);
        if (attempts.length === 1) throw new Error("Outage");
        return mail.send(message);
      },
    };
    const settings = { ...config, demoMode: false };
    const request = () =>
      requestAccountMail(
        settings,
        {
          userId: unverified,
          email: `${unverified}@example.com`,
          purpose: "verify_email",
          locale: "fr",
        },
        repo.accountMail,
        provider,
      );
    const results = await Promise.all([request(), request()]);
    expect(results.sort()).toEqual(["limited", "queued"]);
    await pool.query(
      "UPDATE auth_tokens SET delivery_after=NOW() WHERE user_id=$1 AND purpose='verify_email'",
      [unverified],
    );
    const [id] = await repo.accountMail.pendingIds();
    if (!id) throw new Error("No pending account verification.");
    expect(
      await deliverAccountMail(
        settings,
        new PostgresRepository(pool).accountMail,
        id,
        provider,
      ),
    ).toBe("sent");
    expect(attempts[1]).toEqual(attempts[0]);
    expect(await repo.accountMail.pendingIds()).toHaveLength(0);
    const token = attempts[1]?.text.match(/verify-email\?token=([\w-]+)/)?.[1];
    if (!token) throw new Error("Missing verification URL");
    const verify = (user: string) =>
      repo.accountMail.apply(hashSingleUseToken(token), "verify_email", user);
    expect(await verify(userId)).toBe(false);
    expect(await verify(unverified)).toBe(true);
    expect(await verify(unverified)).toBe(false);
    expect((await repo.findUserById(unverified))?.emailVerified).toBe(true);
    expect(attempts[1]?.unsubscribeUrl).toBeUndefined();
    const unsubscribe = randomUUID();
    await repo.storeAuthToken({
      userId: unverified,
      tokenHash: hashSingleUseToken(unsubscribe),
      purpose: "unsubscribe",
      expiresAtIso: new Date(Date.now() + 60_000).toISOString(),
    });
    expect(
      await repo.accountMail.apply(
        hashSingleUseToken(unsubscribe),
        "unsubscribe",
      ),
    ).toBe(true);
    expect((await repo.findUserById(unverified))?.emailAlertsEnabled).toBe(
      false,
    );
  });

  it("hides monitors and denies stale writes when an account is suspended", async () => {
    const { userId } = await setup();
    const active = (await repo.listUserSubscriptions(userId))[0];
    if (!active) throw new Error("Missing test subscription.");
    const snapshot = await repo.findUserById(userId);
    await pool.query("UPDATE users SET status='suspended' WHERE id=$1", [
      userId,
    ]);
    expect(await repo.listUserSubscriptions(userId)).toHaveLength(0);
    expect(
      await repo.updateUserProfile({ userId, displayName: "Not allowed" }),
    ).toBeNull();
    await expect(
      repo.mutateUserSubscription({ id: active.id, userId, action: "cancel" }),
    ).rejects.toMatchObject({ code: "INVALID_INPUT" });
    expect((await repo.findUserById(userId))?.displayName).toBe(
      snapshot?.displayName,
    );
    expect(
      (
        await pool.query("SELECT status FROM user_subscriptions WHERE id=$1", [
          active.id,
        ])
      ).rows[0]?.status,
    ).toBe("active");
  });

  it("binds only a verified identity and respects disabled signups", async () => {
    const { unverified } = await setup();
    const identity = {
      subject: randomUUID(),
      email: `${randomUUID()}@example.com`,
      locale: "fr" as const,
      displayName: "Example",
    };
    expect(
      await repo.authenticateContextUser({
        ...identity,
        email: `${unverified}@example.com`,
      }),
    ).toBeNull();
    const [first, second] = await Promise.all([
      repo.authenticateContextUser(identity),
      repo.authenticateContextUser(identity),
    ]);
    expect(first?.emailVerified).toBe(true);
    expect(first?.id).toBe(second?.id);
    expect(
      await repo.authenticateContextUser({
        ...identity,
        subject: randomUUID(),
      }),
    ).toBeNull();
    await repo.updateInstanceSettings({ allowPublicSignups: false });
    expect(
      await repo.authenticateContextUser({
        ...identity,
        subject: randomUUID(),
        email: "closed@example.com",
      }),
    ).toBeNull();
    expect((await repo.authenticateContextUser(identity))?.id).toBe(first?.id);
    await repo.updateInstanceSettings({ allowPublicSignups: true });
  });

  it("counts site reads and paid searches together without charging for native reads", async () => {
    const user = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
    });
    const { rows: before } = await pool.query(
      "SELECT count(*) FROM budget_ledger",
    );
    const calls = await Promise.allSettled(
      Array.from({ length: 6 }, () => repo.beginSiteDiscovery(user.id)),
    );
    expect(calls.filter((c) => c.status === "fulfilled")).toHaveLength(5);
    expect(calls.find((c) => c.status === "rejected")).toMatchObject({
      reason: { code: "RATE_LIMITED" },
    });
    await expect(
      repo.reserveDiscoveryCredits(1, user.id),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
    expect(
      (await pool.query("SELECT count(*) FROM budget_ledger")).rows,
    ).toEqual(before);
  });

  it("skips AI for unchanged pages and shares one explanation across batches after a change", async () => {
    const { sourceId, capture } = await setup();
    await pool.query(
      `WITH added AS (
      INSERT INTO users(email_normalized,email_verified,email_verified_at,email_alerts_enabled)
      SELECT gen_random_uuid()::text || '@example.com',TRUE,NOW(),TRUE FROM generate_series(1,9) RETURNING id
    ) INSERT INTO user_subscriptions(user_id,shared_source_id,expires_at)
      SELECT id,$1,NOW()+INTERVAL '1 day' FROM added`,
      [sourceId],
    );
    const email = new LocalEmailProvider();
    const explain = vi.fn(async () => {
      throw new Error("Use fallback");
    });
    const deliver = () =>
      deliverPendingChanges(repo, config, {
        sourceId,
        email,
        explainer: { providerName: "bedrock", explain },
      });
    expect((await capture(v1.content)).status).toBe("no_change");
    expect(await deliver()).toEqual({ sent: 0, failed: 0 });
    expect(email.sent).toHaveLength(0);
    expect(explain).not.toHaveBeenCalled();
    await capture(v2.content);
    await Promise.all([deliver(), deliver()]);
    expect(new Set(email.sent.map((message) => message.to)).size).toBe(11);
    expect(explain).toHaveBeenCalledTimes(1);
  });

  it("enforces deduplicated per-account limits under concurrent additions", async () => {
    const user = await repo.createUser({
      email: `${randomUUID()}@example.com`,
      emailVerified: true,
    });
    const subscribe = (sourceUrl: string) =>
      repo.subscribeUserToSource({
        userId: user.id,
        companyName: "Example",
        documentTitle: "Plans",
        sourceUrl,
        category: "pricing",
      });
    const additions = await Promise.allSettled(
      Array.from({ length: 4 }, () =>
        subscribe(`https://example.com/${randomUUID()}`),
      ),
    );
    expect(additions.filter((r) => r.status === "fulfilled")).toHaveLength(3);
    expect(additions.find((r) => r.status === "rejected")).toMatchObject({
      reason: { code: "SUBSCRIPTION_LIMIT" },
    });
    const operatorUrl = `https://example.com/${randomUUID()}`;
    await repo.addAdminSource({
      companyName: "Example",
      domain: "example.com",
      documentTitle: "Plans",
      category: "pricing",
      sourceUrl: operatorUrl,
    });
    await subscribe(operatorUrl);
    expect(await repo.listUserSubscriptions(user.id)).toHaveLength(4);
    const catalogue = PUBLIC_CATALOGUE_COMPANIES.flatMap((c) => c.documents);
    await Promise.allSettled(catalogue.map((d) => subscribe(d.officialUrl)));
    expect(await repo.listUserSubscriptions(user.id)).toHaveLength(10);
    const [existing] = await repo.listUserSubscriptions(user.id);
    if (!existing) throw new Error("Missing subscription");
    await subscribe(existing.canonicalUrl);
    expect(await repo.listUserSubscriptions(user.id)).toHaveLength(10);
  });

  it("keeps account mail and alerts retryable when production has only an in-memory inbox", async () => {
    const { sourceId, unverified, capture } = await setup();
    const settings = {
      ...config,
      nodeEnv: "production" as const,
      demoMode: false,
    };
    const status = await requestAccountMail(
      settings,
      {
        userId: unverified,
        email: unverified + "@example.com",
        purpose: "verify_email",
        locale: "fr",
      },
      repo.accountMail,
    );
    expect(status).toBe("unavailable");
    await capture(v2.content);
    expect(await deliverPendingChanges(repo, settings, { sourceId })).toEqual({
      sent: 0,
      failed: 2,
    });
    const { rows } = await pool.query<{ id: string }>(
      "UPDATE auth_tokens SET delivery_after=NOW() WHERE user_id=$1 AND delivery_after IS NOT NULL RETURNING id",
      [unverified],
    );
    const token = rows[0];
    if (!token) throw new Error("Missing account email");
    const email = new LocalEmailProvider();
    expect(
      await deliverAccountMail(settings, repo.accountMail, token.id, email),
    ).toBe("sent");
    await pool.query(
      "UPDATE change_recipients SET next_attempt_at=NOW() WHERE change_id IN (SELECT id FROM detected_changes WHERE shared_source_id=$1)",
      [sourceId],
    );
    expect(
      await deliverPendingChanges(repo, settings, { sourceId, email }),
    ).toEqual({ sent: 2, failed: 0 });
    expect(email.sent).toHaveLength(3);
  });

  it("rejects an operator limit below the number of running monitors", async () => {
    for (let i = 0; i < 2; i++) {
      const { sourceId } = await setup();
      await pool.query(
        "UPDATE shared_sources SET context_monitor_id=id::text,context_monitor_state='active' WHERE id=$1",
        [sourceId],
      );
    }
    const settings = await repo.getInstanceSettings();
    await expect(
      repo.updateInstanceSettings({ maxActiveMonitors: 1 }),
    ).rejects.toMatchObject({ code: "ACTIVE_MONITORS_EXCEED_LIMIT" });
    expect(await repo.getInstanceSettings()).toEqual(settings);
  });

  it("shares a scheduled changes source, keeps the operator quota and resumes without a second monitor", async () => {
    const { sourceId, userId, other, sourceUrl } = await setup();
    const remote = vi.fn(async (): Promise<never> => {
      throw new Error("Unexpected monitor API call");
    });
    const provider = {
      getActiveMonitorCount: remote,
      createMonitor: remote,
      resumeMonitor: remote,
      pauseMonitor: remote,
      deleteMonitor: remote,
    };
    const cfg = loadConfig({
      NODE_ENV: "test",
      CONTEXT_DEV_API_KEY: "test",
      ENABLE_CONTEXT_CHANGES: "true",
    });
    const activate = (owner: string, enableEmailAlerts?: true) =>
      activateSelectedDocuments({
        enableEmailAlerts,
        repository: repo,
        userId: owner,
        provider,
        config: cfg,
        documents: [
          {
            sourceUrl,
            domain: new URL(sourceUrl).hostname,
            companyName: v1.companyName,
            documentTitle: "Pricing",
            category: "pricing",
          },
        ],
      });
    await repo.updateUserProfile({ userId, emailAlertsEnabled: false });
    await repo.updateUserProfile({ userId: other, emailAlertsEnabled: false });
    const first = await activate(userId, true);
    const next = await activate(other);
    expect(first.alertsEnabled).toBe(true);
    expect((await repo.findUserById(userId))?.emailAlertsEnabled).toBe(true);
    expect((await repo.findUserById(other))?.emailAlertsEnabled).toBe(false);
    const one = first.activated[0],
      two = next.activated[0];
    if (!one || !two) throw new Error("Missing scheduled subscription");
    expect(one).toMatchObject({
      sourceId,
      monitorId: null,
      monitorCreated: false,
    });
    expect(two.sourceId).toBe(sourceId);
    expect(await repo.getContextMonitorBinding(sourceUrl)).toMatchObject({
      usesContextChanges: true,
      hasSubscribers: true,
      monitorId: null,
    });
    const set = (
      id: string,
      userId: string,
      action: SubscriptionAction,
      repository = repo,
    ) =>
      updateSubscription({
        repository,
        config: cfg,
        provider,
        id,
        userId,
        action,
      });
    await set(one.subscription.id, userId, "pause");
    expect(
      (await repo.listMonitorTargets()).some((t) => t.sourceId === sourceId),
    ).toBe(true);
    await set(two.subscription.id, other, "pause");
    expect(
      (await repo.listMonitorTargets()).some((t) => t.sourceId === sourceId),
    ).toBe(false);
    const { sourceId: active } = await setup();
    await pool.query(
      "UPDATE shared_sources SET context_monitor_id=id::text,context_monitor_state='active' WHERE id=$1",
      [active],
    );
    const capped = new PostgresRepository(pool, {
      maxActiveMonitors: 1,
      killSwitchActive: false,
    });
    await expect(
      set(one.subscription.id, userId, "resume", capped),
    ).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect((await set(one.subscription.id, userId, "resume"))?.status).toBe(
      "active",
    );
    expect(remote).not.toHaveBeenCalled();
  });

  it("checks provider signals against the publisher, charges once per day and sends only a confirmed change to consenting subscribers", async () => {
    const { sourceId, userId, other, sourceUrl } = await setup();
    await pool.query(
      "UPDATE users SET email_alerts_enabled=false WHERE id=$1",
      [other],
    );
    await pool.query(
      "UPDATE shared_sources SET uses_context_changes=TRUE WHERE id=$1",
      [sourceId],
    );
    const cfg = loadConfig({
      NODE_ENV: "test",
      CONTEXT_DEV_API_KEY: "test",
      ENABLE_CONTEXT_CHANGES: "true",
    });
    const start = Date.now() + 1000;
    const day = (n: number) => new Date(start + n * 86400000);
    const read = vi.fn(async () => ({
      httpStatus: 200,
      provenance: "live_raw_html" as const,
      rawHtml: "",
      extractedText: v1.content,
    }));
    const run = (now: Date, repository = repo) =>
      checkSource(repository, cfg, sourceId, {
        trigger: "scheduled",
        now,
        read,
      });
    const signal = (status: string, contentHash: string) =>
      Response.json(
        {
          changes: {
            requested: true,
            success: true,
            data: {
              status,
              contentHash,
              previousScrapeAt: status === "new" ? null : v1.observedAtUtc,
              diff: status === "changed" ? "- earlier\n+ updated" : null,
            },
          },
        },
        { headers: { "x-credits-used": "1" } },
      );
    const call = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("no live requests"))
      .mockResolvedValueOnce(signal("new", v1.sha256))
      .mockResolvedValueOnce(signal("unchanged", v1.sha256))
      .mockResolvedValueOnce(signal("changed", v2.sha256))
      .mockResolvedValueOnce(signal("unchanged", v2.sha256));
    try {
      const runs = await Promise.all([run(day(1)), run(day(1))]);
      expect(runs.filter(Boolean)).toHaveLength(1);
      expect(call).toHaveBeenCalledTimes(1);
      await expect(
        repo.reserveContextChangeCredits(sourceUrl, day(1)),
      ).rejects.toMatchObject({ code: "RATE_LIMITED" });
      expect((await run(day(2)))?.status).toBe("no_change");
      expect(read).toHaveBeenCalledTimes(2);
      expect((await run(day(3)))?.status).toBe("no_change");
      expect(read).toHaveBeenCalledTimes(3);
      expect(await repo.changes.listForUser(userId)).toHaveLength(0);
      const target = (await repo.listMonitorTargets()).find(
        (row) => row.sourceId === sourceId,
      );
      expect(target?.recheckAt).toBe(
        new Date(day(3).getTime() + 300000).toISOString(),
      );
      expect(
        (await repo.getAdminOverview()).sharedSources.find(
          (s) => s.id === sourceId,
        ),
      ).toMatchObject({
        monitorState: "scheduled",
        contextSignal: "changed",
        contextAdded: 1,
        contextRemoved: 1,
      });
      expect(await run(new Date(day(3).getTime() + 299999))).toBeNull();
      read.mockResolvedValue({
        httpStatus: 200,
        provenance: "live_raw_html",
        rawHtml: "",
        extractedText: v2.content,
      });
      expect((await run(new Date(day(3).getTime() + 300000)))?.status).toBe(
        "change_detected",
      );
      expect(call).toHaveBeenCalledTimes(3);
      expect((await repo.getSharedSource(sourceId))?.recheckAt).toBeNull();
      const email = new LocalEmailProvider();
      const deliver = () =>
        deliverPendingChanges(repo, cfg, { sourceId, email });
      expect(await deliver()).toEqual({ sent: 1, failed: 0 });
      expect(await deliver()).toEqual({ sent: 0, failed: 0 });
      expect(email.sent.map((m) => m.to)).toEqual([`${userId}@example.com`]);
      expect(await repo.changes.listForUser(other)).toHaveLength(1);
      // The provider still reports the second version. A return to the first
      // version visible at the publisher must appear in local history.
      read.mockResolvedValue({
        httpStatus: 200,
        provenance: "live_raw_html",
        rawHtml: "",
        extractedText: v1.content,
      });
      expect((await run(day(5)))?.status).toBe("change_detected");
      expect(await repo.changes.listForUser(userId)).toHaveLength(2);
      expect(await deliver()).toEqual({ sent: 1, failed: 0 });
      expect(read).toHaveBeenCalledTimes(5);
      const blocked = new PostgresRepository(pool, {
        monthlyCreditCap: 0,
        killSwitchActive: false,
      });
      expect((await run(day(6), blocked))?.status).toBe("no_change");
      expect(call).toHaveBeenCalledTimes(4);
      expect(read).toHaveBeenCalledTimes(6);
      expect((await run(day(7)))?.status).toBe("no_change");
      expect(call).toHaveBeenCalledTimes(5);
      expect(read).toHaveBeenCalledTimes(7);
      expect(
        (
          await checkSource(repo, config, sourceId, {
            trigger: "scheduled",
            now: day(8),
            read,
          })
        )?.status,
      ).toBe("no_change");
      expect(call).toHaveBeenCalledTimes(5);
      expect(read).toHaveBeenCalledTimes(8);
      const rows = await pool.query(
        "SELECT status,credits_actual,credits_reserved FROM budget_ledger WHERE operation='context_changes'",
      );
      expect(
        rows.rows.filter(
          (r) => r.status === "settled" && r.credits_actual === 1,
        ),
      ).toHaveLength(4);
      expect(
        rows.rows.filter(
          (r) => r.status === "reserved" && r.credits_reserved === 1,
        ),
      ).toHaveLength(1);
    } finally {
      call.mockRestore();
    }
  });

  it("confirms a stale webhook against the publisher once and never bills an existing monitor for a scrape", async () => {
    const { sourceId, userId } = await setup();
    await pool.query(
      "UPDATE shared_sources SET context_monitor_id=id::text,context_monitor_state='active' WHERE id=$1",
      [sourceId],
    );
    const deliveryId = randomUUID();
    await repo.persistContextWebhookEvent({
      deliveryId,
      eventType: "change.detected",
      sourceId,
      watchToken: "test",
      payloadSha256: v1.sha256,
      payloadJson: {
        id: deliveryId,
        event: "change.detected",
        created_at: v1.observedAtUtc,
        data: { change: { id: randomUUID() } },
      },
    });
    const cfg = loadConfig({
      NODE_ENV: "test",
      ENABLE_CONTEXT_CHANGES: "true",
      CONTEXT_DEV_API_KEY: "test",
    });
    const read = vi.fn(async () => ({
      httpStatus: 200,
      provenance: "live_raw_html" as const,
      rawHtml: "",
      extractedText: v1.content,
    }));
    const call = vi
      .spyOn(globalThis, "fetch")
      .mockRejectedValue(new Error("Unexpected paid check"));
    try {
      expect(await processStoredEvent(repo, cfg, deliveryId, read)).toBe(true);
      expect(await processStoredEvent(repo, cfg, deliveryId, read)).toBe(true);
      const pending = (await repo.getSharedSource(sourceId))?.recheckAt;
      if (!pending) throw new Error("No pending confirmation");
      expect(await repo.changes.listForUser(userId)).toHaveLength(0);
      expect(read).toHaveBeenCalledTimes(1);
      read.mockResolvedValue({
        httpStatus: 200,
        provenance: "live_raw_html",
        rawHtml: "",
        extractedText: v2.content,
      });
      read.mockResolvedValueOnce({
        httpStatus: 429,
        provenance: "live_raw_html",
        rawHtml: "",
        extractedText: "",
      });
      const check = (delay: number) =>
        checkSource(repo, cfg, sourceId, {
          trigger: "scheduled",
          now: new Date(Date.parse(pending) + delay),
          read,
        });
      expect((await check(0))?.status).toBe("preserved_baseline");
      expect(await check(299999)).toBeNull();
      expect((await check(300000))?.status).toBe("change_detected");
      expect(await check(300000)).toBeNull();
      expect((await repo.getSharedSource(sourceId))?.recheckAt).toBeNull();
      expect(await repo.changes.listForUser(userId)).toHaveLength(1);
      expect(read).toHaveBeenCalledTimes(3);
      expect(call).not.toHaveBeenCalled();
    } finally {
      call.mockRestore();
    }
  });

  it("isolates a corrupted comparison and bounds retries while a second change still reaches its subscribers", async () => {
    const { sourceId, userId, capture } = await setup();
    await capture(v2.content);
    const [bad] = await repo.changes.listForUser(userId);
    if (!bad) throw new Error("Missing first comparison");
    await capture(v1.content);
    await pool.query(
      "UPDATE document_snapshots SET normalized_text='damaged' WHERE id=(SELECT old_snapshot_id FROM detected_changes WHERE id=$1)",
      [bad.id],
    );
    const email = new LocalEmailProvider();
    const deliver = () =>
      deliverPendingChanges(repo, config, { sourceId, email });
    expect(await deliver()).toEqual({ failed: 2, sent: 2 });
    expect(await deliver()).toEqual({ failed: 0, sent: 0 });
    for (let attempt = 2; attempt <= 6; attempt++) {
      await pool.query(
        "UPDATE change_recipients SET next_attempt_at=NOW() WHERE change_id=$1",
        [bad.id],
      );
      expect(await deliver()).toEqual({
        failed: attempt <= 5 ? 2 : 0,
        sent: 0,
      });
    }
    expect(email.sent).toHaveLength(2);
    expect(
      (
        await pool.query(
          "SELECT 1 FROM change_recipients WHERE change_id=$1 AND state='failed' AND attempts=5",
          [bad.id],
        )
      ).rowCount,
    ).toBe(2);
  });

  it.each(["profile", "unsubscribe"])(
    "does not revive pending mail after re-enabling alerts from %s",
    async (mode) => {
      const { userId, other, sourceId, capture } = await setup();
      await capture(v2.content);
      if (mode === "profile") {
        await repo.updateUserProfile({ userId, emailAlertsEnabled: false });
      } else {
        const tokenHash = hashSingleUseToken(randomUUID());
        await repo.storeAuthToken({
          userId,
          tokenHash,
          purpose: "unsubscribe",
          expiresAtIso: new Date(Date.now() + 60_000).toISOString(),
        });
        expect(await repo.accountMail.apply(tokenHash, "unsubscribe")).toBe(
          true,
        );
      }
      await repo.updateUserProfile({ userId, emailAlertsEnabled: true });
      const email = new LocalEmailProvider();
      const deliver = () =>
        deliverPendingChanges(repo, config, { sourceId, email });
      expect(await deliver()).toEqual({ sent: 1, failed: 0 });
      expect(email.sent[0]?.to).toBe(`${other}@example.com`);
      expect(await repo.changes.listForUser(userId)).toHaveLength(1);
      await capture(v1.content);
      expect(await deliver()).toEqual({ sent: 2, failed: 0 });
    },
  );

  it("records actual overspend and blocks further charges for the affected period", async () => {
    const now = new Date("2034-03-01T12:00:00Z");
    const { reservationId } = await repo.reserveContextChangeCredits(
      "https://example.com/a",
      now,
    );
    await expect(repo.settleWebCredits(reservationId, 2)).rejects.toMatchObject(
      { code: "BUDGET_EXCEEDED" },
    );
    expect(
      (
        await pool.query(
          "SELECT status,credits_actual FROM budget_ledger WHERE id=$1",
          [reservationId],
        )
      ).rows,
    ).toEqual([{ status: "settled", credits_actual: 2 }]);
    await expect(
      repo.reserveContextChangeCredits("https://example.com/b", now),
    ).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
  });

  it("restores five-minute confirmation after prolonged failures and leaves a failed resume paused", async () => {
    const { sourceId, userId, sourceUrl } = await setup();
    const now = new Date();
    const read = vi.fn(async () => ({
      httpStatus: 200,
      provenance: "live_raw_html" as const,
      rawHtml: "",
      extractedText: v1.content,
    }));
    for (let n = 0; n < 5; n++)
      await repo.contextChecks.retryIncomplete(sourceId, now);
    expect((await repo.getSharedSource(sourceId))?.recheckAt).toBe(
      new Date(now.getTime() + 86_400_000).toISOString(),
    );
    await checkSource(repo, config, sourceId, { trigger: "change", read, now });
    expect((await repo.getSharedSource(sourceId))?.recheckAt).toBe(
      new Date(now.getTime() + 300000).toISOString(),
    );
    const newSource = await repo.subscribeUserToSource({
      userId,
      companyName: "Ex",
      documentTitle: "Pricing",
      category: "pricing",
      sourceUrl: sourceUrl + "/other",
      useContextChanges: true,
    });
    const id = newSource.subscription.id;
    await updateSubscription({
      repository: repo,
      config,
      userId,
      id,
      action: "pause",
    });
    const request = vi
      .spyOn(monitors, "fetchPublicDocumentSafely")
      .mockResolvedValue({
        httpStatus: 429,
        rawHtml: "",
        extractedText: "",
        provenance: "live_raw_html",
      });
    try {
      await expect(
        updateSubscription({
          repository: repo,
          config,
          userId,
          id,
          action: "resume",
        }),
      ).rejects.toThrow("complete baseline");
      expect(
        (await repo.listUserSubscriptions(userId)).find((s) => s.id === id)
          ?.status,
      ).toBe("paused");
      expect(request).toHaveBeenCalledTimes(1);
    } finally {
      request.mockRestore();
    }
  });

  it("shows legacy source icons to admins and subscribers without rewriting the source", async () => {
    const { sourceId, userId } = await setup();
    await pool.query(
      `UPDATE shared_sources SET domain='youtube.com', canonical_url=$2,
       logo_url='/logo.png', listed_by_admin=true WHERE id=$1`,
      [sourceId, `https://www.youtube.com/legacy/${sourceId}`],
    );
    const before = await repo.getSharedSource(sourceId);
    const admin = (await repo.getAdminOverview()).sharedSources.find(
      (s) => s.id === sourceId,
    );
    const subscriptions = (await repo.listUserSubscriptions(userId)).map(
      toLiveSubscription,
    );
    expect(admin?.logoUrl).toBe("/logos/youtube.com.png");
    expect(subscriptions).toMatchObject([
      { sharedSourceId: sourceId, logoUrl: admin?.logoUrl },
    ]);
    expect(before?.logoUrl).toBe("/logo.png");
    expect(await repo.getSharedSource(sourceId)).toEqual(before);
  });

  it("imports the popular catalogue once under contention and preserves private sources, pauses and provider state", async () => {
    const [privatePage, pausedPage] = POPULAR_SOURCES;
    if (!privatePage || !pausedPage) throw new Error("Missing public pages.");
    const privateSource = await repo.upsertSharedSource({
      ...privatePage,
      companyName: "Private submission",
    });
    await repo.addAdminSource(pausedPage);
    const [paused] = await repo.listCatalogueEntries([pausedPage.sourceUrl]);
    if (!paused) throw new Error("Missing listed source.");
    await repo.setAdminSourcePause(paused.id, true);
    const counters = async () =>
      (
        await pool.query(`SELECT
      (SELECT count(*) FROM user_subscriptions) AS subscriptions,
      (SELECT count(*) FROM budget_ledger) AS charges,
      (SELECT count(*) FROM shared_sources WHERE context_monitor_id IS NOT NULL) AS monitors`)
      ).rows;
    const before = await counters();
    const counts = await Promise.all([
      importPopularSources(repo),
      importPopularSources(repo),
    ]);
    expect(counts.sort()).toEqual([0, POPULAR_SOURCES.length - 2]);
    expect(await counters()).toEqual(before);
    expect(await repo.getSharedSource(privateSource.id)).toMatchObject({
      companyName: "Private submission",
    });
    expect(await repo.getSharedSource(paused.id)).toMatchObject({
      status: "paused",
    });
    const urls = POPULAR_SOURCES.map((p) => p.sourceUrl);
    const listed = (await repo.listCatalogueEntries(urls)).filter(
      (page) => !page.pausedByAdmin,
    );
    expect(listed).toHaveLength(urls.length - 2);
    expect(
      (await repo.listMonitorTargets()).filter((s) =>
        urls.includes(s.sourceUrl),
      ),
    ).toEqual([]);
    const catalogue = await publicCatalogue(repo);
    const documents = catalogue.flatMap((c) => c.documents);
    expect(
      documents.some(
        (d) =>
          d.officialUrl === privatePage.sourceUrl ||
          d.officialUrl === pausedPage.sourceUrl,
      ),
    ).toBe(false);
    const ids = listed.map((s) => s.id);
    expect(documents.filter((d) => ids.includes(d.id))).toHaveLength(
      ids.length,
    );
    expect(
      (await repo.getAdminOverview()).sharedSources.filter((s) =>
        urls.includes(s.sourceUrl),
      ),
    ).toHaveLength(urls.length);
    await repo.setAdminSourcePause(paused.id, false);
    expect(await repo.listCatalogueEntries([pausedPage.sourceUrl])).toEqual([
      paused,
    ]);
  });

  it("keeps the initial capture immediate and never opts in if every page fails", async () => {
    const { userId } = await setup();
    await repo.updateUserProfile({ userId, emailAlertsEnabled: false });
    const cfg = loadConfig({
      NODE_ENV: "test",
      CONTEXT_DEV_API_KEY: "test",
      ENABLE_CONTEXT_CHANGES: "true",
    });
    const remote = vi.fn(async (): Promise<never> => {
      throw new Error("No additional provider calls");
    });
    const provider = {
      getActiveMonitorCount: remote,
      createMonitor: remote,
      resumeMonitor: remote,
      pauseMonitor: remote,
      deleteMonitor: remote,
    };
    const activate = () =>
      activateSelectedDocuments({
        repository: repo,
        userId,
        provider,
        config: cfg,
        enableEmailAlerts: true,
        documents: [
          {
            companyName: "Northstar",
            documentTitle: "Terms",
            category: "tos",
            domain: "example.com",
            sourceUrl: `https://example.com/${randomUUID()}`,
          },
        ],
      });
    const read = vi
      .spyOn(monitors, "fetchPublicDocumentSafely")
      .mockResolvedValueOnce({
        httpStatus: 403,
        rawHtml: "",
        extractedText: "",
        provenance: "live_raw_html",
      })
      .mockResolvedValueOnce({
        httpStatus: 200,
        rawHtml: "",
        extractedText: v1.content,
        provenance: "live_raw_html",
      });
    const errors = vi
      .spyOn(console, "error")
      .mockImplementation(() => undefined);
    try {
      const first = await activate();
      expect(first.activated).toHaveLength(0);
      expect(first.failed[0]?.code).toBe("INITIAL_BASELINE_UNAVAILABLE");
      expect((await repo.findUserById(userId))?.emailAlertsEnabled).toBe(false);
      const success = await activate();
      const active = success.activated[0];
      if (!active) throw new Error("No watch created");
      const saved = await repo.getSharedSource(active.sourceId);
      expect(saved?.lastBaselineHash).toBeTruthy();
      expect(saved?.lastCheckedAt).toBeTruthy();
      expect(success.alertsEnabled).toBe(true);
      expect(await repo.changes.listForUser(userId)).toEqual([]);
      expect(read).toHaveBeenCalledTimes(2);
      expect(remote).not.toHaveBeenCalled();
    } finally {
      read.mockRestore();
      errors.mockRestore();
    }
  });

  it("allows one concurrent mailbox test per verified owner without altering consent", async () => {
    const { userId, other, unverified } = await setup();
    const email = new LocalEmailProvider();
    await repo.updateUserProfile({
      userId,
      emailAlertsEnabled: false,
      alertLanguage: "en",
    });
    const send = (id: string) => sendAlertTest(repo, config, id, email);
    expect(await send(unverified)).toBe("unverified");
    expect(await send(randomUUID())).toBe("unverified");
    expect((await Promise.all([send(userId), send(userId)])).sort()).toEqual([
      "limited",
      "local",
    ]);
    expect(email.sent).toHaveLength(1);
    expect(email.sent[0]).toMatchObject({
      to: `${userId}@example.com`,
      locale: "en",
      unsubscribeUrl: undefined,
    });
    expect(email.sent[0]?.text).toContain("no document change");
    expect((await repo.findUserById(userId))?.emailAlertsEnabled).toBe(false);
    expect(await send(other)).toBe("local");
    expect(email.sent[1]?.to).toBe(`${other}@example.com`);
    await pool.query(
      "UPDATE alert_test_requests SET requested_at=NOW()-interval '11 minutes' WHERE user_id=$1",
      [userId],
    );
    expect(await send(userId)).toBe("local");
    expect(await repo.changes.listForUser(userId)).toEqual([]);
  });

  it("coalesces a failed run and its change event into one failed interval while accepting early recovery", async () => {
    const { sourceId, userId } = await setup();
    const changeId = randomUUID();
    const read = vi.fn(async () => ({
      httpStatus: 429,
      rawHtml: "",
      extractedText: "",
      provenance: "live_raw_html" as const,
    }));
    const dispatch = async (event: "run.completed" | "change.detected") => {
      const id = randomUUID();
      await repo.persistContextWebhookEvent({
        deliveryId: id,
        eventType: event,
        sourceId,
        watchToken: "test",
        payloadSha256: v1.sha256,
        payloadJson: {
          id,
          event,
          created_at: v1.observedAtUtc,
          data:
            event === "run.completed"
              ? {
                  run: {
                    id: randomUUID(),
                    change_detected: true,
                    change_id: changeId,
                    status: "completed",
                  },
                }
              : { change: { id: changeId } },
        },
      });
      return processStoredEvent(repo, config, id, read);
    };
    expect(await dispatch("run.completed")).toBe(false);
    const after = await repo.getSharedSource(sourceId);
    expect(after?.lastFailedAt).toBeTruthy();
    expect(await dispatch("change.detected")).toBe(false);
    expect((await repo.getSharedSource(sourceId))?.recheckAt).toBe(
      after?.recheckAt,
    );
    expect(
      (
        await pool.query(
          "SELECT failed_checks AS n FROM shared_sources WHERE id=$1",
          [sourceId],
        )
      ).rows,
    ).toEqual([{ n: 1 }]);
    const email = new LocalEmailProvider();
    await deliverMonitorNotices(repo, config, email);
    expect(email.sent).toHaveLength(0);
    read.mockResolvedValueOnce({
      httpStatus: 200,
      rawHtml: "",
      extractedText: v2.content,
      provenance: "live_raw_html",
    });
    expect(await dispatch("change.detected")).toBe(true);
    expect(await repo.getSharedSource(sourceId)).toMatchObject({
      lastFailedAt: null,
      recheckAt: null,
    });
    expect(await repo.changes.listForUser(userId)).toHaveLength(1);
  });

  it("warns only after repeated automated failures, protects the last copy and clears the warning on recovery", async () => {
    const { sourceId, userId, other } = await setup();
    const original = await repo.getSharedSource(sourceId);
    if (!original?.lastCheckedAt) throw new Error("No baseline");
    await repo.updateUserProfile({ userId: other, emailAlertsEnabled: false });
    const email = new LocalEmailProvider();
    const start = Date.parse(original.lastCheckedAt) + 86400000;
    const when = (n: number) => new Date(start + n * 60000);
    const read = vi.fn(async () => ({
      httpStatus: 503,
      rawHtml: "",
      extractedText: "",
      provenance: "live_raw_html" as const,
    }));
    const fail = (n: number, trigger: "manual" | "scheduled" = "scheduled") =>
      checkSource(repo, config, sourceId, {
        trigger,
        now: when(n),
        read,
        userId,
      });
    const current = async () => {
      const row = (await repo.listUserSubscriptions(userId))[0];
      if (!row) throw new Error("Missing subscription");
      return toLiveSubscription(row);
    };
    expect((await current()).nextCheckAt).toBe(when(0).toISOString());
    await fail(-4, "manual");
    await fail(-3, "manual");
    expect((await current()).lastFailedAt).toBeNull();
    await fail(0);
    expect(await current()).toMatchObject({
      lastCheckedAt: original.lastCheckedAt,
      lastFailedAt: when(0).toISOString(),
      nextCheckAt: when(5).toISOString(),
    });
    const deliver = () => deliverMonitorNotices(repo, config, email);
    await deliver();
    expect(email.sent).toHaveLength(0);
    expect(await fail(4)).toBeNull();
    await fail(5);
    expect((await current()).nextCheckAt).toBe(when(15).toISOString());
    await Promise.all([deliver(), deliver()]);
    expect(email.sent).toHaveLength(1);
    const message = email.sent[0];
    expect(message?.to).toBe(`${userId}@example.com`);
    expect(message?.unsubscribeUrl).toContain("/api/unsubscribe?");
    expect(message?.notificationKey).toMatch(/^monitor-failure:/);
    expect(message?.text).not.toContain(sourceId);
    await fail(15);
    await deliver();
    expect(email.sent).toHaveLength(1);
    expect((await repo.getSharedSource(sourceId))?.lastBaselineHash).toBe(
      original.lastBaselineHash,
    );
    read.mockResolvedValueOnce({
      httpStatus: 200,
      rawHtml: "",
      extractedText: v1.content,
      provenance: "live_raw_html",
    });
    expect((await fail(16, "manual"))?.status).toBe("no_change");
    expect(await current()).toMatchObject({
      lastFailedAt: null,
      lastCheckedAt: when(16).toISOString(),
      nextCheckAt: when(16 + 1440).toISOString(),
    });
    expect(await repo.changes.listForUser(userId)).toEqual([]);
    await fail(16 + 1440);
    await fail(21 + 1440);
    await deliver();
    expect(email.sent).toHaveLength(1);
  });

  it.each(["opt-out", "pause", "recovery", "expiry", "deletion"])(
    "cancels undelivered failure emails on %s",
    async (reason) => {
      const { sourceId, userId, other } = await setup();
      const now = new Date();
      await repo.updateUserProfile({
        userId: other,
        emailAlertsEnabled: false,
      });
      await repo.contextChecks.retryIncomplete(sourceId, now);
      await repo.contextChecks.retryIncomplete(sourceId, now);
      const email = new LocalEmailProvider();
      const row = (await repo.listUserSubscriptions(userId))[0];
      if (!row) throw new Error("Missing subscription");
      const state = async () =>
        (
          await pool.query(
            "SELECT next_attempt_at FROM monitor_notices WHERE subscription_id=$1",
            [row.id],
          )
        ).rows[0];
      expect((await state())?.next_attempt_at).toBeTruthy();
      if (reason === "opt-out") {
        await repo.updateUserProfile({ userId, emailAlertsEnabled: false });
        await repo.updateUserProfile({ userId, emailAlertsEnabled: true });
      } else if (reason === "pause") {
        await pool.query(
          "UPDATE user_subscriptions SET status='paused' WHERE id=$1",
          [row.id],
        );
        await pool.query(
          "UPDATE user_subscriptions SET status='active' WHERE id=$1",
          [row.id],
        );
      } else if (reason === "expiry") {
        await pool.query(
          "UPDATE user_subscriptions SET expires_at=NOW()-interval '1 minute' WHERE id=$1",
          [row.id],
        );
        const stale = (await repo.listUserSubscriptions(userId))[0];
        if (!stale) throw new Error("Missing watch after expiry");
        expect(toLiveSubscription(stale)).toMatchObject({
          status: "expired",
          nextCheckAt: null,
        });
      } else if (reason === "deletion") {
        await pool.query("DELETE FROM users WHERE id=$1", [userId]);
      } else await repo.contextChecks.clearConfirmation(sourceId);
      expect((await deliverMonitorNotices(repo, config, email)).failed).toBe(0);
      expect(email.sent).toHaveLength(0);
      if (reason === "deletion") expect(await state()).toBeUndefined();
      else expect((await state())?.next_attempt_at).toBeNull();
    },
  );
  it("bounds provider retries and reuses the same failure message during an incident", async () => {
    const { sourceId, other } = await setup();
    await repo.updateUserProfile({ userId: other, emailAlertsEnabled: false });
    for (let i = 0; i < 2; i++)
      await repo.contextChecks.retryIncomplete(sourceId, new Date());
    const email = new LocalEmailProvider();
    const send = vi
      .spyOn(email, "send")
      .mockRejectedValue(new Error("Mail unavailable"));
    for (let i = 0; i < 3; i++) {
      expect(await deliverMonitorNotices(repo, config, email)).toEqual({
        sent: 0,
        failed: 1,
      });
      await pool.query(
        "UPDATE monitor_notices SET next_attempt_at=NOW() WHERE next_attempt_at IS NOT NULL AND subscription_id IN (SELECT id FROM user_subscriptions WHERE shared_source_id=$1)",
        [sourceId],
      );
    }
    expect(await deliverMonitorNotices(repo, config, email)).toEqual({
      sent: 0,
      failed: 0,
    });
    expect(send).toHaveBeenCalledTimes(3);
    expect(send.mock.calls[0]).toEqual(send.mock.calls[2]);
  });
  it("reserves a direct reading for both subjects or neither under concurrent first requests", async () => {
    const sharedIp = "ip:test-network-shared";
    const first = await Promise.all(
      Array.from({ length: 12 }, (_, n) =>
        repo.reserveReadingSubjects(["browser:independent-" + n, sharedIp]),
      ),
    );
    expect(first.filter(Boolean)).toHaveLength(4);
    const blocked = first.indexOf(false);
    const browser = "browser:independent-" + blocked;
    const second = await Promise.all(
      Array.from({ length: 12 }, (_, n) =>
        repo.reserveReadingSubjects([browser, "ip:distinct-" + n]),
      ),
    );
    expect(second.filter(Boolean)).toHaveLength(4);
    expect(
      await repo.reserveReadingSubjects([browser, "ip:another-network"]),
    ).toBe(false);
    const counters = await pool.query<{ subject_hash: string; used: number }>(
      "SELECT subject_hash, used FROM reading_allowances",
    );
    expect(counters.rows).toHaveLength(10);
    expect(
      counters.rows
        .filter((row) => row.used === 4)
        .map((row) => row.subject_hash)
        .sort(),
    ).toEqual([browser, sharedIp]);
    expect(counters.rows.reduce((sum, row) => sum + row.used, 0)).toBe(16);
  });

  it("allows reading a paused monitor unless the global stop is active and stores anonymous feedback", async () => {
    const page = POPULAR_SOURCES.at(-1);
    if (!page) throw new Error("Missing catalogue document");
    await importPopularSources(repo, [page.sourceUrl]);
    const [row] = await repo.listCatalogueEntries([page.sourceUrl]);
    if (!row) throw new Error("Missing source");
    const prev = row.pausedByAdmin;
    try {
      await repo.setAdminSourcePause(row.id, true);
      expect(await unavailableReadingUrls(repo, [page.sourceUrl])).toEqual(
        new Set(),
      );
      await repo.updateInstanceSettings({ killSwitchActive: true });
      expect(await unavailableReadingUrls(repo, [page.sourceUrl])).toEqual(
        new Set([page.sourceUrl]),
      );
    } finally {
      await repo.updateInstanceSettings({ killSwitchActive: false });
      await repo.setAdminSourcePause(row.id, prev);
    }
    await repo.insertClauseFeedback({
      locale: "fr",
      companySlug: "atelier-lumen",
      questionId: "refund",
      message: "Le passage a été déplacé.",
    });
    const entries = await pool.query(
      "SELECT locale,company_slug,question_id,message FROM clause_feedback",
    );
    expect(entries.rows).toEqual([
      {
        locale: "fr",
        company_slug: "atelier-lumen",
        question_id: "refund",
        message: "Le passage a été déplacé.",
      },
    ]);
  });
  it("keeps the monitor envelope until UTC month rollover", async () => {
    const now = new Date("2011-05-31T23:59:59Z");
    const token = randomUUID();
    const { reservationId } = await repo.reserveMonitorCredits(
      "https://example.org/terms",
      now,
      token,
    );
    const status = async () =>
      (
        await pool.query<{ status: string }>(
          "SELECT status FROM budget_ledger WHERE id=$1",
          [reservationId],
        )
      ).rows[0]?.status;
    await repo.expireCreditReservations(now);
    expect(await status()).toBe("reserved");
    await repo.expireCreditReservations(new Date(now.getTime() + 1000));
    expect(await status()).toBe("unconfirmed");
    await repo.endUnboundCreation(token, "refused");
    expect(await status()).toBe("refunded");
  });

  it("retains uncertain spend until a late receipt and only settles once", async () => {
    const now = new Date("2010-05-01T12:00:00Z");
    const limited = new PostgresRepository(pool, {
      monthlyCreditCap: 1,
      killSwitchActive: false,
    });
    const reserve = () => limited.reserveReadingCredits("example.org", now);
    const { reservationId: id } = await reserve();
    await pool.query("UPDATE budget_ledger SET created_at=$2 WHERE id=$1", [
      id,
      now,
    ]);
    const expire = () =>
      limited.expireCreditReservations(new Date(now.getTime() + 3600000));
    expect(await limited.expireCreditReservations(now)).toBe(0);
    expect((await Promise.all([expire(), expire()])).sort()).toEqual([0, 1]);
    expect(
      (
        await pool.query(
          "SELECT status,credits_actual FROM budget_ledger WHERE id=$1",
          [id],
        )
      ).rows,
    ).toEqual([{ status: "unconfirmed", credits_actual: null }]);
    await expect(reserve()).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    await limited.settleWebCredits(id, 0);
    const paid = (await reserve()).reservationId;
    const settle = () => limited.settleWebCredits(paid, 1);
    await Promise.all([settle(), settle()]);
    await expect(limited.settleWebCredits(paid, 0)).rejects.toMatchObject({
      code: "BUDGET_EXCEEDED",
    });
    await expect(reserve()).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
  });

  it("reserves anonymous Context.dev readings independently against the shared monthly cap", async () => {
    const now = new Date("2037-02-28T22:00:00Z");
    const limited = new PostgresRepository(pool, {
      monthlyCreditCap: 3,
      killSwitchActive: false,
    });
    const reserve = () => limited.reserveReadingCredits("example.org", now);
    const before = (await repo.getAdminOverview()).readingUsage.context;
    // A scheduled check already consumed one credit from the same allowance.
    const check = await limited.reserveContextChangeCredits(
      "https://example.org/legal",
      now,
    );
    await limited.settleWebCredits(check.reservationId, 1);
    const results = await Promise.allSettled(
      Array.from({ length: 6 }, reserve),
    );
    const ids = results.flatMap((result) =>
      result.status === "fulfilled" ? [result.value.reservationId] : [],
    );
    expect(new Set(ids).size).toBe(2);
    expect(ids).toHaveLength(2);
    const [first] = ids;
    if (!first) throw new Error("No reading reservation.");
    await expect(reserve()).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    await limited.settleWebCredits(first, 0);
    const paid = await reserve();
    await limited.settleWebCredits(paid.reservationId, 1);
    await expect(reserve()).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect((await repo.getAdminOverview()).readingUsage.context).toEqual({
      calls: before.calls + 3,
      used: before.used + 1,
      reserved: before.reserved + 1,
    });
    expect(
      (
        await pool.query(
          "SELECT reference_id FROM budget_ledger WHERE operation='reading' AND period_month='2037-02'",
        )
      ).rows,
    ).toEqual(Array(3).fill({ reference_id: null }));
    const nextMonth = new Date("2037-03-01T00:00:00Z");
    const stopped = new PostgresRepository(pool, { killSwitchActive: true });
    await expect(
      stopped.reserveReadingCredits("example.org", nextMonth),
    ).rejects.toMatchObject({ code: "KILL_SWITCH_ACTIVE" });
    const over = await limited.reserveReadingCredits("example.org", nextMonth);
    await expect(
      limited.settleWebCredits(over.reservationId, 2),
    ).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    await expect(
      limited.reserveReadingCredits("example.org", nextMonth),
    ).rejects.toMatchObject({ code: "BUDGET_EXCEEDED" });
    expect((await repo.getAdminOverview()).readingUsage.context.used).toBe(
      before.used + 3,
    );
  });

  it("removes private reading and request data only for the confirmed account", async () => {
    const { userId, other } = await setup();
    const proof = {
      userId,
      sessionHash: hashSingleUseToken(randomUUID()),
      codeHash: hashSingleUseToken(randomUUID()),
    };
    await repo.sessions.issue(
      userId,
      proof.sessionHash,
      Math.floor(Date.now() / 1000) + 600,
    );
    const save = async (ownerUserId: string) => {
      const id = randomUUID();
      await repo.savePersonalReading({
        id,
        ownerUserId,
        createdAt: new Date().toISOString(),
        pagesJson: "[]",
        findingsJson: "[]",
      });
      return id;
    };
    const mine = await save(userId);
    const theirs = await save(other);
    await pool.query("INSERT INTO discovery_requests(user_id) VALUES ($1)", [
      userId,
    ]);
    await pool.query("INSERT INTO alert_test_requests(user_id) VALUES ($1)", [
      userId,
    ]);
    const privateRows = async () =>
      (
        await pool.query(
          `SELECT 1 FROM personal_readings WHERE owner_user_id=$1
       UNION ALL SELECT 1 FROM discovery_requests WHERE user_id=$1
       UNION ALL SELECT 1 FROM alert_test_requests WHERE user_id=$1`,
          [userId],
        )
      ).rowCount;
    expect((await repo.accountDeletion.request(proof)).status).toBe("ready");
    expect(
      await repo.accountDeletion.confirm({
        ...proof,
        codeHash: hashSingleUseToken(randomUUID()),
      }),
    ).toBe(false);
    expect(await privateRows()).toBe(3);
    expect(await repo.accountDeletion.confirm(proof)).toBe(true);
    expect(await privateRows()).toBe(0);
    expect(await repo.loadPersonalReading(userId, mine)).toBeNull();
    expect(await repo.loadPersonalReading(other, theirs)).not.toBeNull();
  });
});
