import type {
  AdminAnalyticsSnapshot,
  SharedMonitoredSource,
} from "@/application/runtime-state";
import type { DbQueryClient } from "@/db/pool";

// Keep captured documents, monitor credentials and subscriber identities off the client.
export async function readAdminOverview(db: DbQueryClient) {
  const sources = await db.query<SharedMonitoredSource>(`
    SELECT s.id, s.company_name AS "companyName", s.domain,
           s.logo_url AS "logoUrl", s.invert_in_dark AS "invertInDark",
           s.document_title AS "documentTitle", s.category, s.canonical_url AS "sourceUrl",
           s.status, s.check_frequency AS "checkFrequency",
           COALESCE(to_char(s.last_checked_at AT TIME ZONE 'UTC', 'YYYY-MM-DD HH24:MI "UTC"'), '') AS "lastCheckedAt",
           COUNT(u.id)::int AS "subscriberCount"
      FROM shared_sources s
      LEFT JOIN user_subscriptions u ON u.shared_source_id = s.id
        AND u.status IN ('active','expiring') AND u.expires_at > now()
     GROUP BY s.id ORDER BY s.created_at DESC`);
  const trends = await db.query<{
    day: string;
    users: number;
    admins: number;
    subscriptions: number;
    sources: number;
    credits: number;
  }>(`
    WITH days AS (
      SELECT (now() AT TIME ZONE 'UTC')::date - i AS d FROM generate_series(6,0,-1) i
    ), dates AS (
      SELECT d, (d+1)::timestamp AT TIME ZONE 'UTC' AS until FROM days
    )
    SELECT to_char(d, 'DD/MM') AS day,
      (SELECT count(*)::int FROM users WHERE created_at < until) AS users,
      (SELECT count(*)::int FROM admins) AS admins,
      (SELECT count(*)::int FROM user_subscriptions WHERE created_at < until) AS subscriptions,
      (SELECT count(*)::int FROM shared_sources WHERE created_at < until) AS sources,
      (SELECT COALESCE(sum(CASE WHEN status = 'reserved' THEN credits_reserved
          ELSE COALESCE(credits_actual, credits_reserved) END), 0)::int
       FROM budget_ledger WHERE period_month = to_char(d, 'YYYY-MM') AND created_at < until
         AND status <> 'refunded') AS credits
    FROM dates ORDER BY d`);
  const today = trends.rows.at(-1);
  if (!today) throw new Error("Missing daily instance totals.");
  const total = sources.rows.reduce((n, row) => n + row.subscriberCount, 0);
  const followed = sources.rows.filter((row) => row.subscriberCount > 0).length;
  const analytics: AdminAnalyticsSnapshot = {
    totalUsers: today.users,
    totalAdmins: today.admins,
    uniqueSharedSources: sources.rows.filter((row) => row.status === "active")
      .length,
    totalActiveSubscriptions: total,
    deduplicationSavingsPct: total
      ? Math.round((100 * (total - followed)) / total)
      : 0,
    creditsUsedThisMonth: today.credits,
    trendLabels: trends.rows.map((row) => row.day),
    signupsSeries: trends.rows.map((row) => row.users),
    subscriptionsSeries: trends.rows.map((row) => row.subscriptions),
    uniqueSourcesSeries: trends.rows.map((row) => row.sources),
    creditsSeries: trends.rows.map((row) => row.credits),
  };
  return { sharedSources: sources.rows, analytics };
}
