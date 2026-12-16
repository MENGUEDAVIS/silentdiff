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
import { recordObservedDocument } from "@/application/change-pipeline";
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
        `INSERT INTO users(id,email_normalized,email_verified,email_verified_at)
         VALUES ($1,$2,$3,CASE WHEN $3 THEN NOW() END)`,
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
    const send = () => deliverPendingChanges(repo, config, { sourceId, email });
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
      INSERT INTO users(email_normalized,email_verified,email_verified_at)
      SELECT gen_random_uuid()::text || '@example.com',TRUE,NOW() FROM generate_series(1,9) RETURNING id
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
    const activate = (owner: string) =>
      activateSelectedDocuments({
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
    const first = await activate(userId);
    const next = await activate(other);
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
});
