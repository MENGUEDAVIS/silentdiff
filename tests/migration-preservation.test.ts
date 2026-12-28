import { randomUUID } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import path from "node:path";
import { expect, it } from "vitest";
import { testDatabaseUrl } from "@/config/test-database";
import { runMigrations } from "@/db/migrate";
import { createDbPool } from "@/db/pool";
import { hashSingleUseToken } from "@/application/tokens";
import { loadVerifiedFixture } from "@/fixtures/registry";

const database = testDatabaseUrl();

it.skipIf(!database)(
  "upgrades a populated 0011 database twice in parallel without losing accounts, references, pending recovery or preferences",
  async () => {
    if (!database) throw new Error("Missing local PostgreSQL database");
    const schema = "upgrade_" + randomUUID().replaceAll("-", "");
    const admin = createDbPool(database);
    const url = new URL(database);
    url.searchParams.set("options", "-csearch_path=" + schema);
    const db = createDbPool(url.href);
    try {
      await admin.query("CREATE SCHEMA " + schema);
      const dir = path.resolve("src/db/migrations");
      for (const file of (await readdir(dir)).sort()) {
        if (!file.endsWith(".sql") || file.slice(0, 4) > "0011") continue;
        await db.query(await readFile(path.join(dir, file), "utf8"));
        await db.query("INSERT INTO schema_migrations(version) VALUES ($1)", [
          file,
        ]);
      }
      const user = randomUUID(),
        imported = randomUUID(),
        source = randomUUID();
      const page = loadVerifiedFixture("northstar-pricing-v1");
      await db.query(
        `INSERT INTO users(id,email_normalized,email_verified,email_verified_at,password_hash,email_alerts_enabled)
      VALUES($1,'existing@example.test',true,NOW(),$3,true),($2,'imported@example.test',false,NULL,NULL,false)`,
        [user, imported, hashSingleUseToken(randomUUID())],
      );
      await db.query(
        "INSERT INTO auth_tokens(user_id,purpose,token_hash,expires_at) VALUES ($1,'reset_password',$2,NOW()+interval '1 hour')",
        [imported, hashSingleUseToken(randomUUID())],
      );
      await db.query(
        "INSERT INTO sessions(user_id,token_hash,expires_at) VALUES ($1,$2,NOW()+interval '1 hour')",
        [user, hashSingleUseToken(randomUUID())],
      );
      await db.query(
        `INSERT INTO shared_sources(id,company_name,domain,document_title,category,canonical_url,context_monitor_id,context_monitor_state,last_checked_at,last_baseline_hash,last_baseline_text,last_baseline_quality)
        VALUES ($1,'Test','example.test','Pricing','pricing','https://example.test/pricing',$2,'active',NOW(),$3,$4,'complete_capture')`,
        [source, randomUUID(), page.sha256, page.content],
      );
      await db.query(
        "INSERT INTO user_subscriptions(user_id,shared_source_id,expires_at) VALUES ($1,$2,NOW()+interval '1 day')",
        [user, source],
      );
      await db.query(
        `INSERT INTO budget_ledger(period_month,operation,credits_reserved,credits_actual,status)
         VALUES ('2025-01','monitor',10,NULL,'reserved'),
                ('2025-01','discovery',3,2,'settled'),
                ('2025-01','monitor',7,NULL,'refunded')`,
      );
      const state = async () =>
        (
          await db.query(`SELECT
      (SELECT jsonb_agg(('{"password_changed_at":null}'::jsonb || (to_jsonb(u)-'google_user_id'-'google_picture_url')) ORDER BY id) FROM users u) AS profiles,
      (SELECT jsonb_agg(to_jsonb(s)-'uses_context_changes'-'recheck_at'-'failed_checks'-'last_failed_at') FROM shared_sources s) AS documents,
      (SELECT jsonb_agg(l ORDER BY id) FROM budget_ledger l) AS credits,
      (SELECT jsonb_agg(a) FROM auth_tokens a) AS links,
      (SELECT jsonb_agg(b) FROM sessions b) AS sessions,
      (SELECT jsonb_agg(c) FROM user_subscriptions c) AS watches`)
        ).rows;
      const before = await state();
      const revisions = (
        await Promise.all([runMigrations(url.href), runMigrations(url.href)])
      ).flat();
      expect(new Set(revisions).size).toBe(revisions.length);
      expect(revisions).toEqual(
        expect.arrayContaining([
          "0012_google_identity.sql",
          "0013_account_deletion.sql",
          "0014_context_changes.sql",
          "0015_alert_preferences.sql",
          "0016_monitor_notices.sql",
          "0032_password_change.sql",
          "0033_admin_sessions.sql",
          "0034_credit_reconciliation.sql",
        ]),
      );
      expect(await runMigrations(url.href)).toEqual([]);
      expect(await state()).toEqual(before);
      expect(
        (
          await db.query(
            "SELECT 1 FROM shared_sources WHERE uses_context_changes",
          )
        ).rowCount,
      ).toBe(0);
      expect(
        (await db.query("SELECT 1 FROM eligible_monitor_subscriptions"))
          .rowCount,
      ).toBe(1);
    } finally {
      await db.end();
      await admin.query("DROP SCHEMA IF EXISTS " + schema + " CASCADE");
      await admin.end();
    }
  },
);
