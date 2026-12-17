-- A row records access at detection time, even for users who opt out of mail.
CREATE TABLE IF NOT EXISTS change_recipients (
  change_id UUID NOT NULL REFERENCES detected_changes(id) ON DELETE CASCADE,
  subscription_id UUID NOT NULL REFERENCES user_subscriptions(id) ON DELETE CASCADE,
  state TEXT NOT NULL CHECK (state IN ('pending', 'sent', 'skipped', 'failed')),
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  sent_at TIMESTAMPTZ,
  lease_id UUID,
  language TEXT NOT NULL CHECK (language IN ('en', 'fr')),
  PRIMARY KEY (change_id, subscription_id)
);

CREATE INDEX IF NOT EXISTS idx_change_recipients_subscription
  ON change_recipients (subscription_id, change_id);
CREATE INDEX IF NOT EXISTS idx_change_recipients_pending
  ON change_recipients (next_attempt_at) WHERE state = 'pending';

ALTER TABLE detected_changes
  ADD COLUMN IF NOT EXISTS summaries JSONB NOT NULL DEFAULT '{}'::jsonb;

CREATE INDEX IF NOT EXISTS idx_budget_ledger_month
  ON budget_ledger (period_month) WHERE status <> 'refunded';

ALTER TABLE shared_sources
  ADD COLUMN IF NOT EXISTS paused_by_admin BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE VIEW eligible_monitor_subscriptions AS
  SELECT us.id AS subscription_id, us.user_id, us.shared_source_id, us.status,
         us.expires_at, us.created_at, u.email_normalized, u.alert_language, u.email_alerts_enabled
  FROM user_subscriptions us JOIN users u ON u.id = us.user_id
  WHERE us.status IN ('active', 'expiring') AND us.expires_at > NOW()
    AND u.email_verified AND u.email_verified_at IS NOT NULL AND u.status = 'active';
