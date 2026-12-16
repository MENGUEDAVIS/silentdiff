-- Existing subscriptions and preferences stay untouched.
ALTER TABLE users ALTER COLUMN email_alerts_enabled SET DEFAULT FALSE;
ALTER TABLE shared_sources ADD COLUMN IF NOT EXISTS last_failed_at TIMESTAMPTZ;

CREATE TABLE IF NOT EXISTS alert_test_requests (
  user_id UUID PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  requested_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- At most one warning per subscription during an outage. Never create a document change.
CREATE TABLE IF NOT EXISTS monitor_notices (
  subscription_id UUID PRIMARY KEY REFERENCES user_subscriptions(id) ON DELETE CASCADE,
  notice_id UUID NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  language TEXT NOT NULL CHECK (language IN ('en','fr')),
  queued_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  attempts SMALLINT NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 3),
  next_attempt_at TIMESTAMPTZ DEFAULT NOW(),
  sent_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_monitor_notices_pending ON monitor_notices(next_attempt_at)
  WHERE next_attempt_at IS NOT NULL;

-- A later opt-in, resume or repeat outage must not revive a stale warning.
CREATE OR REPLACE FUNCTION invalidate_monitor_notice() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  IF TG_TABLE_NAME='user_subscriptions' THEN
    UPDATE monitor_notices SET next_attempt_at=NULL
      WHERE subscription_id=NEW.id AND next_attempt_at IS NOT NULL;
  ELSIF TG_TABLE_NAME='users' THEN
    UPDATE monitor_notices n SET next_attempt_at=NULL FROM user_subscriptions s
      WHERE s.user_id=NEW.id AND n.subscription_id=s.id AND n.next_attempt_at IS NOT NULL;
  ELSE
    UPDATE monitor_notices n SET next_attempt_at=NULL FROM user_subscriptions s
      WHERE s.shared_source_id=NEW.id AND n.subscription_id=s.id AND n.next_attempt_at IS NOT NULL;
  END IF;
  RETURN NEW;
END;
$$;
CREATE OR REPLACE TRIGGER stop_watch_notice AFTER UPDATE OF status ON user_subscriptions
FOR EACH ROW WHEN (NEW.status NOT IN ('active','expiring')) EXECUTE FUNCTION invalidate_monitor_notice();
CREATE OR REPLACE TRIGGER stop_user_notice AFTER UPDATE OF email_alerts_enabled, status ON users
FOR EACH ROW WHEN (NOT NEW.email_alerts_enabled OR NEW.status<>'active') EXECUTE FUNCTION invalidate_monitor_notice();
CREATE OR REPLACE TRIGGER stop_source_notice AFTER UPDATE OF failed_checks, status ON shared_sources
FOR EACH ROW WHEN ((OLD.failed_checks>0 AND NEW.failed_checks=0) OR NEW.status<>'active') EXECUTE FUNCTION invalidate_monitor_notice();
