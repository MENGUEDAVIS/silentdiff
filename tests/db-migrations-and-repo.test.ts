import fs from "node:fs";
import path from "node:path";
import type { QueryResultRow } from "pg";
import { describe, expect, it } from "vitest";
import {
  checkDatabaseHealth,
  type DbPool,
  type DbQueryClient,
  type DbQueryResult,
  type DbTransactionClient,
} from "@/db/pool";
import { PostgresRepository, RepositoryError } from "@/db/repository";

interface RecordedQuery {
  readonly text: string;
  readonly values: readonly unknown[] | undefined;
}

type MockResponder = (
  text: string,
  values: readonly unknown[] | undefined,
) => DbQueryResult<QueryResultRow>;

function createMockDbPool(responder: MockResponder): {
  readonly pool: DbPool;
  readonly queries: RecordedQuery[];
  readonly txEvents: string[];
} {
  const queries: RecordedQuery[] = [];
  const txEvents: string[] = [];

  const executeQuery = async <Row extends QueryResultRow = QueryResultRow>(
    text: string,
    values?: readonly unknown[],
  ): Promise<DbQueryResult<Row>> => {
    queries.push({ text, values });
    if (text === "BEGIN" || text === "COMMIT" || text === "ROLLBACK") {
      txEvents.push(text);
      return { rows: [], rowCount: 0 };
    }
    const result = responder(text, values);
    return {
      rows: result.rows as readonly Row[],
      rowCount: result.rowCount,
    };
  };

  const client: DbTransactionClient = {
    query: executeQuery,
    release: () => {
      txEvents.push("RELEASE");
    },
  };

  const pool: DbPool = {
    query: executeQuery,
    connect: async () => client,
    end: async () => undefined,
    withTransaction: async <T>(
      fn: (tx: DbQueryClient) => Promise<T>,
    ): Promise<T> => {
      await client.query("BEGIN");
      try {
        const result = await fn(client);
        await client.query("COMMIT");
        return result;
      } catch (err: unknown) {
        await client.query("ROLLBACK");
        throw err;
      } finally {
        client.release();
      }
    },
  };

  return { pool, queries, txEvents };
}

describe("SQL migrations ordering and idempotency", () => {
  const migrationsDir = path.resolve(process.cwd(), "src/db/migrations");

  it("orders migration files lexicographically from 0001 through 0005", () => {
    const files = fs
      .readdirSync(migrationsDir)
      .filter((f) => f.endsWith(".sql"))
      .sort();

    expect(files).toEqual([
      "0001_initial_schema.sql",
      "0002_separate_admins_and_profiles.sql",
      "0003_production_runtime.sql",
      "0004_discovered_documents.sql",
      "0005_context_monitor_bindings.sql",
    ]);
  });

  it("adds a permanent discovered-document catalogue and a per-user discovery limit", () => {
    const sql = fs.readFileSync(
      path.join(migrationsDir, "0004_discovered_documents.sql"),
      "utf8",
    );
    expect(sql).toMatch(
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+discovered_documents/i,
    );
    expect(sql).toMatch(/canonical_url\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i);
    expect(sql).toMatch(
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+discovery_requests/i,
    );
    expect(sql).toMatch(/user_id\s+UUID\s+NOT\s+NULL\s+REFERENCES\s+users/i);
  });

  it("persists encrypted Context.dev bindings and retryable webhook events", () => {
    const sql = fs.readFileSync(
      path.join(migrationsDir, "0005_context_monitor_bindings.sql"),
      "utf8",
    );
    expect(sql).toMatch(/context_webhook_secret_encrypted\s+TEXT/i);
    expect(sql).toMatch(/context_watch_token\s+TEXT/i);
    expect(sql).toMatch(
      /status\s+IN\s*\('received',\s*'processing',\s*'processed',\s*'failed'\)/i,
    );
    expect(sql).toMatch(/payload_json\s+JSONB/i);
    expect(sql).toMatch(/processing_started_at\s+TIMESTAMPTZ/i);
  });

  it("enforces idempotent DDL and required production tables in 0003_production_runtime.sql", () => {
    const sql = fs.readFileSync(
      path.join(migrationsDir, "0003_production_runtime.sql"),
      "utf8",
    );

    const createTableMatches = [
      ...sql.matchAll(/CREATE\s+TABLE\s+(?!IF\s+NOT\s+EXISTS)/gi),
    ];
    expect(createTableMatches).toHaveLength(0);

    const createIndexMatches = [
      ...sql.matchAll(/CREATE\s+(?:UNIQUE\s+)?INDEX\s+(?!IF\s+NOT\s+EXISTS)/gi),
    ];
    expect(createIndexMatches).toHaveLength(0);

    const addColumnMatches = [
      ...sql.matchAll(/ADD\s+COLUMN\s+(?!IF\s+NOT\s+EXISTS)/gi),
    ];
    expect(addColumnMatches).toHaveLength(0);

    // Required tables & columns
    expect(sql).toMatch(
      /ALTER\s+TABLE\s+users[\s\S]*ADD\s+COLUMN\s+IF\s+NOT\s+EXISTS\s+email_verified\s+BOOLEAN\s+NOT\s+NULL\s+DEFAULT\s+FALSE/i,
    );
    expect(sql).toMatch(
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+instance_settings/i,
    );
    expect(sql).toMatch(/CHECK\s*\(\s*id\s*=\s*1\s*\)/i);
    expect(sql).toMatch(/ON\s+CONFLICT\s*\(\s*id\s*\)\s+DO\s+NOTHING/i);
    expect(sql).toMatch(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+shared_sources/i);
    expect(sql).toMatch(/canonical_url\s+TEXT\s+NOT\s+NULL\s+UNIQUE/i);
    expect(sql).toMatch(
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+user_subscriptions/i,
    );
    expect(sql).toMatch(/UNIQUE\s*\(\s*user_id\s*,\s*shared_source_id\s*\)/i);
    expect(sql).toMatch(
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+document_snapshots/i,
    );
    expect(sql).toMatch(
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+detected_changes/i,
    );
    expect(sql).toMatch(/CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+auth_tokens/i);
    expect(sql).toMatch(
      /'verify_email'\s*,\s*'reset_password'\s*,\s*'unsubscribe'/i,
    );
    expect(sql).toMatch(
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+oauth_connections/i,
    );
    expect(sql).toMatch(/UNIQUE\s*\(\s*provider\s*,\s*external_user_id\s*\)/i);
    expect(sql).toMatch(
      /CREATE\s+TABLE\s+IF\s+NOT\s+EXISTS\s+webhook_deliveries/i,
    );
    expect(sql).toMatch(/delivery_id\s+TEXT\s+PRIMARY\s+KEY/i);
  });
});

describe("PostgresRepository", () => {
  it("reads and updates singleton instance_settings with strict Zod validation", async () => {
    const { pool, queries } = createMockDbPool((text) => {
      if (text.includes("FROM instance_settings")) {
        return {
          rowCount: 1,
          rows: [
            {
              id: 1,
              monthly_credit_cap: 10000,
              max_active_monitors: 85,
              default_window_days: 30,
              allow_public_signups: true,
              kill_switch_active: false,
              updated_at: new Date("2026-12-06T12:00:00.000Z"),
            },
          ],
        };
      }
      return {
        rowCount: 1,
        rows: [
          {
            id: 1,
            monthly_credit_cap: 5000,
            max_active_monitors: 85,
            default_window_days: 45,
            allow_public_signups: false,
            kill_switch_active: true,
            updated_at: "2026-12-06T13:00:00.000Z",
          },
        ],
      };
    });

    const repo = new PostgresRepository(pool);
    const current = await repo.getInstanceSettings();
    expect(current.monthlyCreditCap).toBe(10000);
    expect(current.updatedAt).toBe("2026-12-06T12:00:00.000Z");

    const updated = await repo.updateInstanceSettings({
      monthlyCreditCap: 5000,
      defaultWindowDays: 45,
      allowPublicSignups: false,
      killSwitchActive: true,
    });
    expect(updated.monthlyCreditCap).toBe(5000);
    expect(updated.defaultWindowDays).toBe(45);
    expect(updated.killSwitchActive).toBe(true);
    expect(queries[1]?.values).toEqual([5000, null, 45, false, true]);

    await expect(
      repo.updateInstanceSettings({ defaultWindowDays: 3 }),
    ).rejects.toThrow(RepositoryError);
  });

  it("reserves discovery credits atomically and enforces per-user throttling", async () => {
    const { pool, queries, txEvents } = createMockDbPool((text) => {
      if (text.includes("COUNT(*) AS request_count")) {
        return { rowCount: 1, rows: [{ request_count: 0 }] };
      }
      if (text.includes("FROM instance_settings")) {
        return {
          rowCount: 1,
          rows: [{ monthly_credit_cap: 10, kill_switch_active: false }],
        };
      }
      if (text.includes("AS used_credits")) {
        return { rowCount: 1, rows: [{ used_credits: 4 }] };
      }
      if (text.includes("INSERT INTO budget_ledger")) {
        return {
          rowCount: 1,
          rows: [{ id: "00000000-0000-0000-0000-000000000001" }],
        };
      }
      return { rowCount: 1, rows: [] };
    });

    const repo = new PostgresRepository(pool);
    const reservation = await repo.reserveDiscoveryCredits(
      3,
      "00000000-0000-0000-0000-000000000002",
    );

    expect(reservation.reservationId).toBe(
      "00000000-0000-0000-0000-000000000001",
    );
    expect(
      queries.some((query) =>
        query.values?.some(
          (value) =>
            typeof value === "string" && value.startsWith("context-budget:"),
        ),
      ),
    ).toBe(true);
    expect(
      queries.some((query) =>
        query.text.includes("INSERT INTO discovery_requests"),
      ),
    ).toBe(true);
    expect(txEvents).toContain("COMMIT");

    const { pool: limitedPool } = createMockDbPool((text) => {
      if (text.includes("COUNT(*) AS request_count")) {
        return { rowCount: 1, rows: [{ request_count: 5 }] };
      }
      return { rowCount: 1, rows: [] };
    });
    await expect(
      new PostgresRepository(limitedPool).reserveDiscoveryCredits(
        1,
        "00000000-0000-0000-0000-000000000002",
      ),
    ).rejects.toMatchObject({ code: "RATE_LIMITED" });
  });

  it("serializes monitor activation and fails closed at the configured active-monitor cap", async () => {
    const { pool, queries } = createMockDbPool((text) => {
      if (text.includes("pg_try_advisory_xact_lock")) {
        return { rowCount: 1, rows: [{ locked: true }] };
      }
      if (text.includes("SELECT max_active_monitors")) {
        return {
          rowCount: 1,
          rows: [{ max_active_monitors: 3, kill_switch_active: false }],
        };
      }
      if (text.includes("COUNT(*) AS monitor_count")) {
        return { rowCount: 1, rows: [{ monitor_count: 2 }] };
      }
      return { rowCount: 1, rows: [] };
    });
    const repo = new PostgresRepository(pool);
    let callbackRan = false;
    await repo.withContextMonitorLocks(
      ["https://premium.linkedin.com/careers/compare-plans"],
      async () => {
        callbackRan = true;
      },
    );
    expect(callbackRan).toBe(true);
    expect(
      queries.some((query) =>
        query.values?.includes("context-monitor-capacity"),
      ),
    ).toBe(true);
    expect(
      queries.some((query) =>
        query.values?.includes(
          "context-monitor:https://premium.linkedin.com/careers/compare-plans",
        ),
      ),
    ).toBe(true);
    await expect(repo.assertContextMonitorCapacity(2)).rejects.toMatchObject({
      code: "BUDGET_EXCEEDED",
    });
  });

  it("releases a connection while retrying a contested monitor lock", async () => {
    let lockAttempts = 0;
    const { pool, txEvents } = createMockDbPool((text, values) => {
      if (text.includes("pg_try_advisory_xact_lock")) {
        if (values?.[0] === "context-monitor-capacity") {
          return { rowCount: 1, rows: [{ locked: true }] };
        }
        lockAttempts += 1;
        return {
          rowCount: 1,
          rows: [{ locked: lockAttempts > 1 }],
        };
      }
      return { rowCount: 1, rows: [] };
    });

    await expect(
      new PostgresRepository(pool).withContextMonitorLocks(
        ["https://example.com/terms"],
        async () => "done",
      ),
    ).resolves.toBe("done");

    expect(lockAttempts).toBe(2);
    expect(txEvents).toEqual([
      "BEGIN",
      "ROLLBACK",
      "RELEASE",
      "BEGIN",
      "COMMIT",
      "RELEASE",
    ]);
  });

  it("stores Context.dev webhook events idempotently and claims them for processing", async () => {
    let inserted = false;
    const { pool, queries } = createMockDbPool((text) => {
      if (text.includes("INSERT INTO webhook_deliveries")) {
        if (inserted) return { rowCount: 0, rows: [] };
        inserted = true;
        return { rowCount: 1, rows: [{ delivery_id: "evt_1" }] };
      }
      if (text.includes("SELECT payload_sha256")) {
        return {
          rowCount: 1,
          rows: [{ payload_sha256: "a".repeat(64) }],
        };
      }
      if (text.includes("SET status = 'processing'")) {
        if (text.includes("attempts < 5")) {
          return { rowCount: 0, rows: [] };
        }
        return {
          rowCount: 1,
          rows: [
            {
              delivery_id: "evt_1",
              event_type: "change.detected",
              shared_source_id: "source_1",
              payload_json: { id: "evt_1" },
              attempts: 6,
            },
          ],
        };
      }
      return { rowCount: 1, rows: [] };
    });
    const repo = new PostgresRepository(pool);
    const record = {
      deliveryId: "evt_1",
      eventType: "change.detected" as const,
      watchToken: "watch_1",
      sourceId: "source_1",
      payloadSha256: "a".repeat(64),
      payloadJson: { id: "evt_1" },
    };

    expect(await repo.persistContextWebhookEvent(record)).toEqual({
      duplicate: false,
    });
    expect(await repo.persistContextWebhookEvent(record)).toEqual({
      duplicate: true,
    });
    expect(await repo.claimContextWebhookEvent("evt_1")).toMatchObject({
      eventType: "change.detected",
      sourceId: "source_1",
      attempts: 6,
    });
    await repo.completeContextWebhookEvent("evt_1");
    expect(
      queries.some((query) => query.text.includes("payload_json, status")),
    ).toBe(true);
  });

  it("manages admin accounts cleanly in the admins table", async () => {
    const { pool, queries } = createMockDbPool((text) => {
      if (
        text.includes("INSERT INTO admins") ||
        text.includes("UPDATE admins") ||
        text.includes("FROM admins")
      ) {
        return {
          rowCount: 1,
          rows: [
            {
              id: "adm_1",
              email: "ops@silentdiff.example",
              display_name: "Lead Operator",
              password_hash: "scrypt$salt$hash",
              created_at: "2026-12-06T10:00:00.000Z",
              updated_at: "2026-12-06T11:00:00.000Z",
            },
          ],
        };
      }
      return { rowCount: 0, rows: [] };
    });

    const repo = new PostgresRepository(pool);
    const created = await repo.createAdmin({
      id: "adm_1",
      email: "  OPS@SilentDiff.Example ",
      displayName: "Lead Operator",
      passwordHash: "scrypt$salt$hash",
    });
    expect(created.email).toBe("ops@silentdiff.example");
    expect(queries[0]?.values?.[1]).toBe("ops@silentdiff.example");

    const found = await repo.findAdminByEmail("OPS@silentdiff.example");
    expect(found?.id).toBe("adm_1");

    const updated = await repo.updateAdminProfile({
      adminId: "adm_1",
      displayName: "Lead Operator",
    });
    expect(updated?.displayName).toBe("Lead Operator");
  });

  it("manages users, email verification, and profile updates", async () => {
    const { pool, queries } = createMockDbPool((text) => ({
      rowCount: 1,
      rows: [
        {
          id: "00000000-0000-0000-0000-000000000001",
          email_normalized: "alice@example.com",
          email_verified: text.includes("SET email_verified = TRUE"),
          email_verified_at: text.includes("SET email_verified = TRUE")
            ? "2026-12-06T12:30:00.000Z"
            : null,
          display_name: "Alice",
          password_hash: "scrypt$s$h",
          preferred_locale: "fr",
          alert_language: "en",
          email_alerts_enabled: true,
          role: "user",
          status: "active",
          created_at: "2026-12-06T12:00:00.000Z",
          updated_at: "2026-12-06T12:30:00.000Z",
        },
      ],
    }));

    const repo = new PostgresRepository(pool);
    const created = await repo.createUser({
      email: "Alice@Example.com",
      displayName: "Alice",
      passwordHash: "scrypt$s$h",
      preferredLocale: "fr",
      alertLanguage: "en",
    });
    expect(created.email).toBe("alice@example.com");
    expect(created.emailVerified).toBe(false);
    expect(queries[0]?.values?.[0]).toBe("alice@example.com");

    const verified = await repo.markUserEmailVerified(created.id);
    expect(verified?.emailVerified).toBe(true);
    expect(verified?.emailVerifiedAt).toBe("2026-12-06T12:30:00.000Z");

    const found = await repo.findUserByEmail("ALICE@example.com");
    expect(found?.id).toBe(created.id);

    const updated = await repo.updateUserProfile({
      userId: created.id,
      displayName: "Alice",
      alertLanguage: "en",
      emailAlertsEnabled: true,
    });
    expect(updated?.alertLanguage).toBe("en");
  });

  it("atomically consumes a reset token and updates the password hash", async () => {
    const { pool, queries, txEvents } = createMockDbPool((text) => ({
      rowCount: 1,
      rows: text.includes("UPDATE auth_tokens")
        ? [{ user_id: "00000000-0000-0000-0000-000000000001" }]
        : [
            {
              id: "00000000-0000-0000-0000-000000000001",
              email_normalized: "alice@example.com",
              email_verified: true,
              email_verified_at: "2026-12-06T12:30:00.000Z",
              display_name: "Alice",
              password_hash: "scrypt$new$salted-hash",
              preferred_locale: "fr",
              alert_language: "en",
              email_alerts_enabled: true,
              role: "user",
              status: "active",
              created_at: "2026-12-06T12:00:00.000Z",
              updated_at: "2026-12-06T12:30:00.000Z",
            },
          ],
    }));

    const repo = new PostgresRepository(pool);
    const updated = await repo.resetPasswordWithAuthToken(
      "0123456789abcdef0123456789abcdef",
      "scrypt$new$salted-hash",
      "2026-12-06T12:30:00.000Z",
    );

    expect(updated?.passwordHash).toBe("scrypt$new$salted-hash");
    expect(queries.map((query) => query.text)).toEqual(
      expect.arrayContaining([
        expect.stringContaining("purpose = 'reset_password'"),
        expect.stringContaining("UPDATE users"),
      ]),
    );
    expect(txEvents).toEqual(["BEGIN", "COMMIT", "RELEASE"]);
  });

  it("does not update the password when the reset token is unusable", async () => {
    const { pool, queries, txEvents } = createMockDbPool(() => ({
      rowCount: 0,
      rows: [],
    }));

    const repo = new PostgresRepository(pool);
    const updated = await repo.resetPasswordWithAuthToken(
      "0123456789abcdef0123456789abcdef",
      "scrypt$new$salted-hash",
      "2026-12-06T12:30:00.000Z",
    );

    expect(updated).toBeNull();
    expect(queries.some((query) => query.text.includes("UPDATE users"))).toBe(
      false,
    );
    expect(txEvents).toEqual(["BEGIN", "COMMIT", "RELEASE"]);
  });

  it("enforces SSRF URL normalization on shared sources and updates baselines", async () => {
    const { pool, queries } = createMockDbPool(() => ({
      rowCount: 1,
      rows: [
        {
          id: "src-uuid-1",
          company_name: "Stripe",
          domain: "stripe.com",
          logo_url: "/logo.png",
          invert_in_dark: false,
          document_title: "Pricing",
          category: "pricing",
          canonical_url: "https://stripe.com/pricing",
          context_monitor_id: "mon_123",
          status: "active",
          check_frequency: "daily",
          last_checked_at: "2026-12-06T14:00:00.000Z",
          last_baseline_quality: "high",
          last_baseline_hash: "abc123",
          last_baseline_text: "Pricing text",
          created_at: "2026-12-06T12:00:00.000Z",
          updated_at: "2026-12-06T14:00:00.000Z",
          is_new: true,
        },
      ],
    }));

    const repo = new PostgresRepository(pool);
    await expect(
      repo.upsertSharedSource({
        companyName: "Internal",
        domain: "169.254.169.254",
        documentTitle: "Metadata",
        category: "other",
        sourceUrl: "https://169.254.169.254/latest/meta-data/",
      }),
    ).rejects.toThrow();

    const source = await repo.upsertSharedSource({
      companyName: "Stripe",
      domain: "Stripe.com",
      documentTitle: "Pricing",
      category: "pricing",
      sourceUrl: "https://STRIPE.com:443/pricing#top",
      contextMonitorId: "mon_123",
    });
    expect(source.canonicalUrl).toBe("https://stripe.com/pricing");
    expect(queries[0]?.values?.[6]).toBe("https://stripe.com/pricing");

    const all = await repo.listSharedSources();
    expect(all).toHaveLength(1);

    const updated = await repo.updateSharedSourceBaseline({
      sharedSourceId: source.id,
      checkedAtIso: "2026-12-06T14:00:00.000Z",
      quality: "high",
      contentHash: "abc123",
      normalizedText: "Pricing text",
    });
    expect(updated?.lastBaselineHash).toBe("abc123");
  });

  it("transactionally deduplicates shared sources on subscribeUserToSource and rolls back on kill switch", async () => {
    const { pool, txEvents, queries } = createMockDbPool((text) => {
      if (text.includes("FROM instance_settings")) {
        return {
          rowCount: 1,
          rows: [{ default_window_days: 30, kill_switch_active: false }],
        };
      }
      if (text.includes("INSERT INTO shared_sources")) {
        return {
          rowCount: 1,
          rows: [
            {
              id: "src-shared-1",
              company_name: "OpenAI",
              domain: "openai.com",
              logo_url: "/logo.png",
              invert_in_dark: false,
              document_title: "Terms of Use",
              category: "tos",
              canonical_url: "https://openai.com/policies/terms-of-use",
              context_monitor_id: null,
              status: "active",
              check_frequency: "daily",
              last_checked_at: null,
              last_baseline_quality: null,
              last_baseline_hash: null,
              last_baseline_text: null,
              created_at: "2026-12-01T00:00:00.000Z",
              updated_at: "2026-12-06T12:00:00.000Z",
              is_new: false,
            },
          ],
        };
      }
      return {
        rowCount: 1,
        rows: [
          {
            id: "sub-1",
            user_id: "usr-1",
            shared_source_id: "src-shared-1",
            status: "active",
            expires_at: "2027-01-05T12:00:00.000Z",
            created_at: "2026-12-06T12:00:00.000Z",
            updated_at: "2026-12-06T12:00:00.000Z",
          },
        ],
      };
    });

    const repo = new PostgresRepository(pool);
    const result = await repo.subscribeUserToSource({
      userId: "usr-1",
      companyName: "OpenAI",
      documentTitle: "Terms of Use",
      category: "tos",
      sourceUrl: "https://openai.com/policies/terms-of-use#section-1",
      nowIso: "2026-12-06T12:00:00.000Z",
    });

    expect(txEvents).toEqual(["BEGIN", "COMMIT", "RELEASE"]);
    expect(result.reusedSharedSource).toBe(true);
    expect(result.subscription.sharedSourceId).toBe("src-shared-1");
    const subInsertQuery = queries.find((q) =>
      q.text.includes("INSERT INTO user_subscriptions"),
    );
    expect(subInsertQuery?.values?.[2]).toBe("2027-01-05T12:00:00.000Z");

    // Kill switch active triggers ROLLBACK
    const killSwitchMock = createMockDbPool(() => ({
      rowCount: 1,
      rows: [{ default_window_days: 30, kill_switch_active: true }],
    }));
    const ksRepo = new PostgresRepository(killSwitchMock.pool);
    await expect(
      ksRepo.subscribeUserToSource({
        userId: "usr-1",
        companyName: "OpenAI",
        documentTitle: "Terms of Use",
        sourceUrl: "https://openai.com/policies/terms-of-use",
      }),
    ).rejects.toMatchObject({ code: "KILL_SWITCH_ACTIVE" });
    expect(killSwitchMock.txEvents).toEqual(["BEGIN", "ROLLBACK", "RELEASE"]);
  });

  it("lists user subscriptions and expires past-due subscriptions", async () => {
    const { pool } = createMockDbPool((text) => {
      if (text.includes("INNER JOIN shared_sources")) {
        return {
          rowCount: 1,
          rows: [
            {
              id: "sub-1",
              user_id: "usr-1",
              shared_source_id: "src-1",
              status: "active",
              expires_at: "2026-12-20T00:00:00.000Z",
              created_at: "2026-12-01T00:00:00.000Z",
              updated_at: "2026-12-01T00:00:00.000Z",
              company_name: "Stripe",
              domain: "stripe.com",
              logo_url: "/logo.png",
              invert_in_dark: false,
              document_title: "Pricing",
              category: "pricing",
              canonical_url: "https://stripe.com/pricing",
              source_status: "active",
              last_checked_at: "2026-12-06T06:00:00.000Z",
            },
          ],
        };
      }
      return {
        rowCount: 1,
        rows: [
          {
            id: "sub-old",
            user_id: "usr-1",
            shared_source_id: "src-2",
            status: "expired",
            expires_at: "2026-12-01T00:00:00.000Z",
            created_at: "2026-11-01T00:00:00.000Z",
            updated_at: "2026-12-06T12:00:00.000Z",
          },
        ],
      };
    });

    const repo = new PostgresRepository(pool);
    const subs = await repo.listUserSubscriptions("usr-1");
    expect(subs).toHaveLength(1);
    expect(subs[0]?.canonicalUrl).toBe("https://stripe.com/pricing");

    const expired = await repo.expirePastDueSubscriptions(
      "2026-12-06T12:00:00.000Z",
    );
    expect(expired).toHaveLength(1);
    expect(expired[0]?.status).toBe("expired");
  });

  it("records snapshots, detected changes, and idempotent webhook deliveries", async () => {
    let seenDelivery = false;
    const { pool } = createMockDbPool((text) => {
      if (text.includes("INSERT INTO document_snapshots")) {
        return {
          rowCount: 1,
          rows: [
            {
              id: "snap-1",
              shared_source_id: "src-1",
              captured_at: "2026-12-06T12:00:00.000Z",
              provenance: "context_dev",
              quality: "high",
              http_status: 200,
              javascript_rendered: true,
              browser_actions_used: false,
              content_hash: "sha256-1",
              normalized_text: "Hello world",
              diagnostics_json: { bytes: 11 },
            },
          ],
        };
      }
      if (text.includes("INSERT INTO detected_changes")) {
        return {
          rowCount: 1,
          rows: [
            {
              id: "chg-1",
              shared_source_id: "src-1",
              old_snapshot_id: "snap-0",
              new_snapshot_id: "snap-1",
              added_count: 2,
              removed_count: 1,
              diff_json: [{ type: "added", text: "New fee" }],
              ai_status: "disabled",
              ai_model: null,
              ai_summary: null,
              ai_citations_json: null,
              detected_at: "2026-12-06T12:01:00.000Z",
            },
          ],
        };
      }
      if (text.includes("INSERT INTO webhook_deliveries")) {
        if (seenDelivery) {
          return { rowCount: 0, rows: [] };
        }
        seenDelivery = true;
        return {
          rowCount: 1,
          rows: [
            {
              delivery_id: "dlv_abc",
              received_at: "2026-12-06T12:02:00.000Z",
              event_type: "monitor.changed",
              status: "received",
            },
          ],
        };
      }
      return { rowCount: 0, rows: [] };
    });

    const repo = new PostgresRepository(pool);
    const snap = await repo.recordSnapshot({
      sharedSourceId: "src-1",
      provenance: "context_dev",
      quality: "high",
      httpStatus: 200,
      javascriptRendered: true,
      contentHash: "sha256-1",
      normalizedText: "Hello world",
      diagnostics: { bytes: 11 },
    });
    expect(snap.id).toBe("snap-1");

    const change = await repo.recordDetectedChange({
      sharedSourceId: "src-1",
      oldSnapshotId: "snap-0",
      newSnapshotId: "snap-1",
      addedCount: 2,
      removedCount: 1,
      diff: [{ type: "added", text: "New fee" }],
    });
    expect(change.addedCount).toBe(2);

    const first = await repo.markWebhookDelivery("dlv_abc", "monitor.changed");
    expect(first.inserted).toBe(true);
    expect(first.delivery?.deliveryId).toBe("dlv_abc");

    const duplicate = await repo.markWebhookDelivery(
      "dlv_abc",
      "monitor.changed",
    );
    expect(duplicate.inserted).toBe(false);
    expect(duplicate.delivery).toBeNull();
  });

  it("stores and atomically consumes auth tokens and upserts OAuth connections", async () => {
    let consumed = false;
    const { pool } = createMockDbPool((text) => {
      if (text.includes("INSERT INTO auth_tokens")) {
        return {
          rowCount: 1,
          rows: [
            {
              id: "tok-1",
              user_id: "usr-1",
              purpose: "verify_email",
              token_hash: "0123456789abcdef0123456789abcdef",
              expires_at: "2026-12-07T12:00:00.000Z",
              consumed_at: null,
              created_at: "2026-12-06T12:00:00.000Z",
            },
          ],
        };
      }
      if (text.includes("UPDATE auth_tokens")) {
        if (consumed) return { rowCount: 0, rows: [] };
        consumed = true;
        return {
          rowCount: 1,
          rows: [
            {
              id: "tok-1",
              user_id: "usr-1",
              purpose: "verify_email",
              token_hash: "0123456789abcdef0123456789abcdef",
              expires_at: "2026-12-07T12:00:00.000Z",
              consumed_at: "2026-12-06T12:15:00.000Z",
              created_at: "2026-12-06T12:00:00.000Z",
            },
          ],
        };
      }
      if (text.includes("INSERT INTO oauth_connections")) {
        return {
          rowCount: 1,
          rows: [
            {
              id: "oauth-1",
              user_id: "usr-1",
              provider: "context_dev",
              external_user_id: "ext_99",
              organization_id: "org_42",
              access_token: "enc_access",
              refresh_token: "enc_refresh",
              scopes: "monitors:read monitors:write",
              expires_at: "2026-12-07T12:00:00.000Z",
              updated_at: "2026-12-06T12:00:00.000Z",
            },
          ],
        };
      }
      return { rowCount: 0, rows: [] };
    });

    const repo = new PostgresRepository(pool);
    const stored = await repo.storeAuthToken({
      userId: "usr-1",
      purpose: "verify_email",
      tokenHash: "0123456789abcdef0123456789abcdef",
      expiresAtIso: "2026-12-07T12:00:00.000Z",
    });
    expect(stored.consumedAt).toBeNull();

    const firstConsume = await repo.consumeAuthToken(
      "0123456789abcdef0123456789abcdef",
      "verify_email",
      "2026-12-06T12:15:00.000Z",
    );
    expect(firstConsume?.consumedAt).toBe("2026-12-06T12:15:00.000Z");

    const secondConsume = await repo.consumeAuthToken(
      "0123456789abcdef0123456789abcdef",
      "verify_email",
      "2026-12-06T12:16:00.000Z",
    );
    expect(secondConsume).toBeNull();

    const conn = await repo.upsertOAuthConnection({
      userId: "usr-1",
      provider: "context_dev",
      externalUserId: "ext_99",
      organizationId: "org_42",
      accessToken: "enc_access",
      refreshToken: "enc_refresh",
      scopes: "monitors:read monitors:write",
      expiresAtIso: "2026-12-07T12:00:00.000Z",
    });
    expect(conn.organizationId).toBe("org_42");
  });

  it("reports unhealthy gracefully when checkDatabaseHealth receives an empty URL", async () => {
    const health = await checkDatabaseHealth("   ");
    expect(health.ok).toBe(false);
    expect(health.error).toBeDefined();
    expect(health.latencyMs).toBeGreaterThanOrEqual(0);
  });
});
