import { publicCheckup } from "@/application/footprint-evidence";
import { mobileMoneySources } from "@/data/mobile-money";
import { deliverRegional } from "@/application/regional-alerts";
import { readFileSync } from "node:fs";
import { readingContext } from "@/application/reading-context";
import { checkLibrary } from "@/application/library-monitoring";
import { verifiedPolicy } from "@/application/supplied-reading";
import { normalizeDocumentText } from "@/domain/diff";
import { reconcileMonitor } from "@/application/reconcile-monitors";
import { updateSubscription } from "@/application/monitor-lifecycle";
import { runPersistentMonitorCycle } from "@/worker/persistent-cycle";
import { cycleIncomplete } from "@/worker/run-monitors";
import { randomUUID } from "node:crypto";
import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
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
const defaults = loadConfig({
  NODE_ENV: "test",
  APP_BASE_URL: "https://silentdiff.example",
});
const v1 = loadVerifiedFixture("northstar-pricing-v1"),
  v2 = loadVerifiedFixture("northstar-pricing-v2");

describe.skipIf(!database)("Shared library", () => {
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

  const config = {
    ...defaults,
    demoMode: false,
    flags: {
      ...defaults.flags,
      enableBeforeYouAgree: true,
      enableContextChanges: false,
    },
  };
  const start = new Date("2026-12-01T00:00:00Z"),
    now = new Date("2026-12-02T00:00:00Z");
  const snapshot = (content: string) => ({
    httpStatus: content ? 200 : 503,
    rawHtml: "",
    extractedText: content,
    provenance: "live_raw_html" as const,
  });
  const seed = (url: string, reused = false, rendered = false) =>
    repo.recordReadingUsage({
      readerHash: "a".repeat(64),
      question: "overview",
      pages: [
        {
          canonicalUrl: url,
          extraction: rendered ? "context_dev_scrape" : "direct",
          versionId: "a".repeat(32),
          title: "Pricing",
          observedAt: start.toISOString(),
          quality: "complete_capture",
          ...normalizeDocumentText(v1.content),
          reused,
        },
      ],
      createdAt: start.toISOString(),
      bedrockAttempts: 0,
      bedrockSuccesses: 0,
      fetches: reused ? 0 : 1,
    });
  it("keeps only public map links, without subscriptions, and refreshes once per day", async () => {
    const domain = "maps.example.org";
    const url = "https://" + domain + "/";
    const article = url + "help/appeal-suspension";
    const extra = url + "help/appeal-account";
    const rows = [
      article,
      url + "help/appeal?token=abc",
      url + "help/profile/private",
      url + "help/password-reset/secret",
      url + "help/account-appeal/demo%40example.org",
      url + "community/appeal",
      "https://other.org/help/appeal",
    ];
    const request = vi.fn(async () =>
      Response.json({ urls: rows }, { headers: { "x-credits-used": "1" } }),
    );
    const ctx = () =>
      readingContext({
        apiKey: "test",
        question: "custom",
        maps: repo.researchMaps,
        ledger: repo,
        now: () => start,
        fetchImpl: request,
      });
    const count = async () =>
      (await pool.query("SELECT count(*) FROM user_subscriptions")).rows;
    const before = await count();
    expect(
      await Promise.all([1, 2, 3, 4].map(() => ctx().discover(url, "appeal"))),
    ).toEqual(Array.from({ length: 4 }, () => [article]));
    expect(await ctx().discover(url, "appeal")).toEqual([article]);
    expect(request).toHaveBeenCalledOnce();
    const stored = async () =>
      (
        await pool.query(
          "SELECT links,changed_at,last_read FROM research_maps WHERE domain=$1",
          [domain],
        )
      ).rows[0];
    expect((await stored())?.links).toEqual([article]);
    rows.unshift(extra);
    vi.stubGlobal("fetch", request);
    try {
      const settings = { ...config, contextDevApiKey: "test" };
      await Promise.all(
        [1, 2].map(() =>
          checkLibrary(repo, settings, {
            now,
            read: async () => snapshot(v1.content),
          }),
        ),
      );
      expect(request).toHaveBeenCalledTimes(2);
      expect(await stored()).toMatchObject({
        changed_at: now,
        last_read: start,
        links: [extra, article],
      });
      expect(await count()).toEqual(before);
      expect(
        await repo.researchMaps.due(new Date(+start + 31 * 86400000)),
      ).toEqual([]);
    } finally {
      vi.unstubAllGlobals();
      await pool.query("DELETE FROM research_maps WHERE domain=$1", [domain]);
    }
  });
  it("shares regional support links across searches but filters each reading by market", async () => {
    const { researchOptions } = await import("@/application/research-options");
    const domain = "regional.example.org";
    const guide =
      "https://support-bj." + domain + "/fr/articles/312-remboursement";
    const rules = "https://" + domain + "/guides/refund-window";
    const source = new URL("https://" + domain + "/");
    const independent = source.href + "guides/corporate-branding";
    const batch = [
      independent,
      guide,
      rules,
      source.href + "basket/new-shoes",
      source.href + "settings/refund",
    ].map((url) => ({ url, title: "Not stored" }));
    const fetch = vi.fn(async () => batch);
    try {
      for (const area of ["BJ", "CM"]) {
        const links = await repo.researchMaps.load(
          domain,
          domain,
          start,
          fetch,
        );
        expect(links.map((l) => l.url).sort()).toEqual(
          [guide, rules, independent].sort(),
        );
        const pool = researchOptions(
          source,
          "Can I get a refund?",
          area,
          "refund",
        );
        for (const link of links) pool.offer(link.url, link.title);
        const branding = researchOptions(
          source,
          "Can I use this for corporate branding?",
          area,
        );
        for (const link of links) branding.offer(link.url, link.title);
        expect(
          branding.shortlist(new Set()).some((c) => c.url === independent),
        ).toBe(true);
        const offered = pool.shortlist(new Set());
        expect(offered.every((c) => !c.title)).toBe(true);
        expect(offered.some((c) => c.url === guide)).toBe(area === "BJ");
      }
      expect(fetch).toHaveBeenCalledOnce();
    } finally {
      await pool.query("DELETE FROM research_maps WHERE domain=$1", [domain]);
    }
  });
  it("expedites a map after confirmed content change and preserves it after failure", async () => {
    const domain = "mapchanges.example.org",
      url = "https://" + domain + "/terms";
    const rows = [{ url, title: "" }];
    const early = new Date(+start + 3600000);
    await seed(url);
    await repo.researchMaps.load(domain, domain, start, async () => rows);
    const capture = async (content: string, at: Date) =>
      repo.library.capture({
        canonicalUrl: url,
        versionId: "b".repeat(32),
        title: "Terms",
        observedAt: at.toISOString(),
        quality: "complete_capture",
        ...normalizeDocumentText(content),
      });
    await capture(v1.content, new Date(+start + 12000));
    expect(await repo.researchMaps.due(early)).toEqual([]);
    await capture(v2.content, early);
    expect(await repo.researchMaps.due(early)).toEqual([
      { domain, host: domain },
    ]);
    await expect(
      repo.researchMaps.load(domain, domain, early, async () => [], true),
    ).rejects.toThrow();
    const fetch = vi.fn(async () => rows);
    expect(await repo.researchMaps.load(domain, domain, early, fetch)).toEqual(
      rows,
    );
    expect(fetch).not.toHaveBeenCalled();
    expect(await repo.researchMaps.due(early)).toEqual([]);
    expect(
      await repo.researchMaps.due(new Date(+early + 3600000)),
    ).toHaveLength(1);
    await pool.query("DELETE FROM library_watches WHERE url=$1", [url]);
    await pool.query("DELETE FROM research_maps WHERE domain=$1", [domain]);
  });
  it("refreshes once under contention, compares copies, backs off and keeps the last good copy", async () => {
    const url = "https://example.org/pricing";
    await seed(url);
    await seed(url + "?private=1");
    const read = vi.fn(async () => snapshot(v2.content));
    await checkLibrary(repo, config, { now: start, read });
    expect(read).not.toHaveBeenCalled();
    await Promise.all(
      [1, 2].map(() => checkLibrary(repo, config, { now, read })),
    );
    expect(read).toHaveBeenCalledTimes(1);
    expect(await repo.library.list()).toMatchObject([
      { versions: 2, consultations: 1, subscribers: 0, failures: 0 },
    ]);
    const page = verifiedPolicy(url, await repo.latestPublicPolicy(url, now));
    if (!page) throw new Error("missing verified page");
    expect(page.sha256).toEqual(normalizeDocumentText(v2.content).sha256);
    expect(await repo.library.comparison(page)).toMatchObject({
      observedAt: now.toISOString(),
      summary: {
        fr: expect.stringContaining("$19 au lieu de $9"),
        en: expect.stringContaining("$19 instead of $9"),
      },
      added: expect.arrayContaining([expect.stringContaining("$19")]),
      removed: expect.arrayContaining([expect.stringContaining("$9")]),
    });
    expect(
      await repo.library.comparison({
        ...page,
        requestedUrl: url + "?private=1",
      }),
    ).toBeUndefined();
    await repo.library.set(url, "refresh", now);
    const report = await runPersistentMonitorCycle(repo, config, {
      now,
      read: async () => snapshot(""),
    });
    expect(report.library.failed).toBe(1);
    expect(cycleIncomplete(report)).toBe(true);
    expect(await repo.library.list()).toMatchObject([
      { versions: 2, failures: 1, requested: false },
    ]);
    expect(await repo.library.targets(now, false)).toHaveLength(0);
    expect(
      await repo.library.targets(new Date(+now + 900000), false),
    ).toHaveLength(1);
    await repo.library.set(url, "paused", now);
    expect(await repo.library.set(url, "refresh", now)).toBe(false);
    expect(
      await repo.library.targets(new Date(+now + 864000000), true),
    ).toHaveLength(0);
  });
  it("does not report removed clauses when a rendered page falls back to HTML", async () => {
    const url = "https://dynamic.example.org/terms";
    await seed(url, false, true);
    const read = async () => snapshot(v2.content);
    expect((await checkLibrary(repo, config, { now, read })).failed).toBe(1);
    expect(await repo.library.list()).toContainEqual(
      expect.objectContaining({ url, versions: 1, failures: 1 }),
    );
    await repo.library.set(url, "refresh", now);
    const request = vi.fn(async () =>
      Response.json(
        { markdown: { success: true, data: v2.content } },
        { headers: { "x-credits-used": "1" } },
      ),
    );
    vi.stubGlobal("fetch", request);
    try {
      expect(
        (
          await checkLibrary(
            repo,
            { ...config, contextDevApiKey: "mock" },
            { now, read },
          )
        ).checked,
      ).toBe(1);
      expect(request).toHaveBeenCalledOnce();
      expect(await repo.library.list()).toContainEqual(
        expect.objectContaining({ url, versions: 2, failures: 0 }),
      );
    } finally {
      vi.unstubAllGlobals();
      await repo.library.set(url, "paused", now);
    }
  });
  it("confirms a Context change with the publisher before replacing a policy", async () => {
    const url = "https://signal.example.org/terms";
    await seed(url);
    const request = vi.fn(async () =>
      Response.json(
        {
          changes: {
            requested: true,
            success: true,
            data: {
              status: "changed",
              previousScrapeAt: start.toISOString(),
              contentHash: "b".repeat(64),
            },
          },
        },
        { headers: { "x-credits-used": "1" } },
      ),
    );
    vi.stubGlobal("fetch", request);
    try {
      const settings = {
        ...config,
        contextDevApiKey: "mock",
        flags: { ...config.flags, enableContextChanges: true },
      };
      await checkLibrary(repo, settings, {
        now,
        read: async () => snapshot(v1.content),
      });
      expect(request).toHaveBeenCalledOnce();
      expect(await repo.library.list()).toContainEqual(
        expect.objectContaining({ url, versions: 1, changed: null }),
      );
      const retry = new Date(+now + 300000);
      expect(await repo.library.targets(retry, false)).toContainEqual(
        expect.objectContaining({ url }),
      );
      await checkLibrary(repo, settings, {
        now: retry,
        read: async () => snapshot(v2.content),
      });
      expect(request).toHaveBeenCalledOnce();
      expect(await repo.library.list()).toContainEqual(
        expect.objectContaining({ url, versions: 2 }),
      );
    } finally {
      vi.unstubAllGlobals();
      await repo.library.set(url, "paused", now);
    }
  });
  it("shares a popular monitor without subscribing a visitor and separates both pause controls", async () => {
    const url = "https://public.example.org/pricing";
    await seed(url);
    for (let i = 0; i < 4; i++) await seed(url, true);
    const provider = {
      getActiveMonitorCount: async () => ({ used: 0, limit: 10 }),
      createMonitor: vi.fn(async () => ({
        provider: "context_dev" as const,
        providerMonitorId: "library_one",
        webhookSecret: "whsec_example",
        status: "active" as const,
      })),
      pauseMonitor: vi.fn(async () => {}),
      resumeMonitor: vi.fn(async () => {}),
      deleteMonitor: vi.fn(async () => {}),
    };
    const read = vi.fn(async () => snapshot(v2.content));
    const opts = { now, read, provider, libraryProvider: provider };
    await repo.updateInstanceSettings({ killSwitchActive: true });
    await checkLibrary(repo, config, opts);
    expect(provider.createMonitor).not.toHaveBeenCalled();
    await repo.updateInstanceSettings({ killSwitchActive: false });
    const report = await runPersistentMonitorCycle(repo, config, opts);
    expect(report.library.created).toBe(1);
    expect(provider.createMonitor).toHaveBeenCalledOnce();
    const source = (await repo.getContextMonitorBinding(url)).sourceId;
    if (!source) throw new Error("missing binding");
    expect(await repo.monitoringDemand(source)).toMatchObject({
      active: 0,
      pinned: true,
    });
    expect(await repo.library.list()).toContainEqual(
      expect.objectContaining({
        url,
        consultations: 5,
        versions: 2,
        remote: true,
        subscribers: 0,
      }),
    );
    const userId = randomUUID();
    await pool.query(
      "INSERT INTO users(id,email_normalized,email_verified,email_verified_at) VALUES ($1,$2,true,NOW())",
      [userId, userId + "@example.com"],
    );
    const { rows } = await pool.query<{ id: string }>(
      "INSERT INTO user_subscriptions(user_id,shared_source_id,expires_at) VALUES ($1,$2,NOW()+INTERVAL '7 days') RETURNING id",
      [userId, source],
    );
    await repo.library.set(url, "paused", now);
    await reconcileMonitor(repo, config, url, opts);
    expect(provider.pauseMonitor).not.toHaveBeenCalled();
    await repo.library.set(url, "daily", now);
    await updateSubscription({
      repository: repo,
      config,
      provider,
      userId,
      id: rows[0]?.id ?? "",
      action: "pause",
    });
    expect(provider.pauseMonitor).not.toHaveBeenCalled();
    await reconcileMonitor(
      repo,
      { ...config, flags: { ...config.flags, enableBeforeYouAgree: false } },
      url,
      opts,
    );
    expect(provider.pauseMonitor).toHaveBeenCalledOnce();
  });

  it("shares a regional baseline once across workers and removes distribution without deleting history", async () => {
    const url = "https://fiberconnect.camtel.cm/";
    expect(await repo.library.regional()).toEqual([]);
    await expect(repo.library.setRegional("unknown", true)).rejects.toThrow();
    await repo.library.setRegional("camtel", true);
    await repo.library.setRegional("camtel", true);
    const read = vi.fn(async () => ({
      ...snapshot(v1.content),
      provenance: "context_dev_scrape" as const,
    }));
    await Promise.all(
      [1, 2].map(() => checkLibrary(repo, config, { now: start, read })),
    );
    expect(read.mock.calls.filter((args) => args.at(0) === url)).toHaveLength(
      1,
    );
    expect(await repo.library.regional()).toMatchObject([
      { url, failed: false, changed: null },
    ]);
    expect(
      (await repo.library.targets(now, false)).some((t) => t.url === url),
    ).toBe(true);
    await checkLibrary(repo, config, {
      now,
      read: async () => ({
        ...snapshot(v2.content),
        provenance: "context_dev_scrape",
      }),
    });
    const [changed] = await repo.library.regional(true);
    expect(Date.parse(changed?.changed ?? "")).toBe(now.getTime());
    expect(changed?.excerpts?.length).toBeGreaterThan(0);
    await repo.library.setRegional("camtel", false);
    expect(await repo.library.regional()).toEqual([]);
    expect(await repo.library.watch(url)).toBeTruthy();
    expect(
      (await repo.library.targets(new Date("2026-12-31"), true)).some(
        (t) => t.url === url,
      ),
    ).toBe(false);
  });

  it("requires reviewed versions, protects private consent and delivers once outside personal quotas", async () => {
    const url = "https://mtn.cm/fr/subscriber-terms-and-conditions/";
    const store = repo.library.alerts;
    await pool.query(
      "INSERT INTO regional_library(url) VALUES('https://unpublished.example/')",
    );
    expect(await store.observations(null, "en")).toEqual([]);
    await repo.library.setRegional("mtn", true);
    expect(await store.observations(null, "en")).toMatchObject([
      { checked: null, change: null },
    ]);
    await repo.library.seedRegional({
      canonicalUrl: url,
      extraction: "context_dev_scrape",
      versionId: "a".repeat(32),
      title: "Pricing",
      observedAt: start.toISOString(),
      quality: "complete_capture",
      ...normalizeDocumentText(v2.content),
    });
    const owner = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
      emailAlertsEnabled: true,
    });
    const other = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
      emailAlertsEnabled: true,
    });
    const pending = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: false,
    });
    expect(await store.consent(pending.id, url, true)).toBe(false);
    const consent = () => store.consent(owner.id, url, true);
    expect(await Promise.all([consent(), consent()])).toEqual([true, true]);
    expect(await store.preferences(owner.id)).toHaveLength(1);
    expect(await repo.listUserSubscriptions(owner.id)).toEqual([]);
    expect(await store.observations(other.id, "fr")).toMatchObject([
      { id: "mtn", subscribed: false, change: null },
    ]);
    expect(await store.observations(owner.id, "fr")).toMatchObject([
      { subscribed: true },
    ]);
    await store.consent(other.id, url, true);
    const withdrawing = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
      emailAlertsEnabled: true,
    });
    expect(await store.consent(withdrawing.id, url, true)).toBe(true);
    const duplicate = await repo.createUser({
      email: randomUUID() + "@example.org",
      emailVerified: true,
      emailAlertsEnabled: true,
    });
    await store.consent(duplicate.id, url, true);
    await pool.query(
      `WITH source AS (INSERT INTO shared_sources(company_name,domain,document_title,category,canonical_url) VALUES ('Test','camtel.cm','Terms','tos',$1) ON CONFLICT(canonical_url) DO UPDATE SET document_title=excluded.document_title RETURNING id)
    INSERT INTO user_subscriptions(user_id,shared_source_id,expires_at) SELECT $2,id,now()+interval '1 day' FROM source`,
      [url, duplicate.id],
    );
    const changed = "2030-01-02T12:00:00.012Z";
    const capture = (observedAt: string) =>
      repo.library.capture({
        canonicalUrl: url,
        extraction: "context_dev_scrape",
        versionId: "a".repeat(32),
        title: "Pricing",
        observedAt,
        quality: "complete_capture",
        ...normalizeDocumentText(v1.content),
      });
    await capture(changed);
    expect(await store.observations(null, "en")).toMatchObject([
      { change: null, subscribed: false },
    ]);
    const input = {
      url,
      changed,
      fr: "Exemple de changement relu",
      en: "Reviewed change example",
    };
    expect(
      await store.publish(
        { ...input, changed: start.toISOString() },
        "reviewer",
      ),
    ).toBe(false);
    const publish = () => store.publish(input, "reviewer");
    expect((await Promise.all([publish(), publish()])).sort()).toEqual([
      false,
      true,
    ]);
    expect(await store.observations(null, "en")).toEqual([
      {
        id: "mtn",
        checked: changed,
        failed: false,
        paused: false,
        change: { date: changed, text: input.en },
        subscribed: false,
      },
    ]);
    const selected = await store.due();
    expect(selected).toHaveLength(3);
    await repo.library.failure(url, new Date("2030-01-02T13:00:00Z"));
    expect(await store.due()).toHaveLength(0);
    // Another worker can observe a failed refresh after selecting the batch.
    for (const { id } of selected)
      expect(await store.claim(id, "a".repeat(64))).toBeUndefined();
    await store.consent(withdrawing.id, url, false);
    await store.purgeExpired();
    await capture("2030-01-02T14:00:00Z");
    expect(await store.due()).toHaveLength(2);
    await pool.query(
      "UPDATE users SET email_alerts_enabled=false WHERE id=$1",
      [other.id],
    );
    expect(await store.due()).toHaveLength(1);
    const send = vi.fn(async () => ({
      provider: "local" as const,
      providerMessageId: "test",
      recipientHash: "test",
    }));
    const deliver = () =>
      deliverRegional(store, config, { providerName: "local", send });
    await Promise.all([deliver(), deliver()]);
    expect(send).toHaveBeenCalledOnce();
    expect(send).toHaveBeenCalledWith(
      expect.objectContaining({
        to: owner.email,
        unsubscribeUrl: expect.stringContaining("/api/unsubscribe?"),
      }),
    );
    expect(await store.due()).toHaveLength(0);
    await repo.library.failure(url, new Date("2030-01-03"));
    expect(await store.observations(null, "fr")).toMatchObject([
      { checked: "2030-01-02T14:00:00.000Z", failed: true },
    ]);
    expect(
      (
        await pool.query(
          readFileSync("scripts/regional-diagnostics.sql", "utf8"),
          [[url]],
        )
      ).rows,
    ).toMatchObject([{ baseline: true, versions: 2, failures: 1 }]);
    await store.consent(owner.id, url, false);
    expect(await store.preferences(owner.id)).toEqual([]);
    await repo.library.setRegional("mtn", false);
    expect(await store.preferences(other.id)).toEqual([]);
  });
  it("links a public excerpt only to the matching current version without changing demand", async () => {
    const url = mobileMoneySources.reverse;
    const service = async () =>
      (await publicCheckup("fr", repo.library)).find(
        (s) => s.id === "momo.africa",
      );
    const quote = (await publicCheckup("fr")).find(
      (s) => s.id === "momo.africa",
    )?.finding?.quote;
    expect((await service())?.finding).toBeUndefined();
    if (!quote) throw new Error("Missing editorial quote");
    const capture = async (content: string, at: Date) =>
      repo.recordReadingUsage({
        readerHash: "a".repeat(64),
        question: "overview",
        pages: [
          {
            canonicalUrl: url,
            extraction: "context_dev_scrape",
            versionId: "b".repeat(32),
            observedAt: at.toISOString(),
            quality: "complete_capture",
            title: "Private test label",
            ...normalizeDocumentText(content),
            reused: false,
          },
        ],
        createdAt: at.toISOString(),
        bedrockAttempts: 0,
        bedrockSuccesses: 0,
        fetches: 1,
      });
    const content = v1.content + "\n" + quote;
    await capture(content, new Date("2020-01-01"));
    const entry = await service();
    expect(entry?.finding?.version).toMatchObject({
      sha256: normalizeDocumentText(content).sha256,
      recent: false,
    });
    expect(JSON.stringify(entry)).not.toContain("Private test label");
    expect(JSON.stringify(entry)).not.toContain(v1.content.slice(0, 30));
    await capture(content, new Date(Date.now() - 60000));
    expect((await service())?.finding?.version?.recent).toBe(true);
    await repo.library.failure(url, new Date());
    expect((await service())?.finding?.version?.recent).toBe(false);
    await capture(v2.content, new Date());
    expect((await service())?.finding).toBeUndefined();
    expect((await service())?.recheck).toBe(url);
    expect(
      (
        await pool.query(
          "SELECT consultations::int AS n FROM library_watches WHERE url=$1",
          [url],
        )
      ).rows,
    ).toEqual([{ n: 3 }]);
  });
});
