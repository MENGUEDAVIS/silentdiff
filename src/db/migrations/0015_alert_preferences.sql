-- Both the profile and one-click unsubscribe update the same preference.
-- Opting back in only applies to future changes. Keep access to prior comparisons.
CREATE OR REPLACE FUNCTION stop_pending_change_mail() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  UPDATE change_recipients r SET state='skipped', lease_id=NULL
  FROM user_subscriptions s
  WHERE s.user_id=NEW.id AND s.id=r.subscription_id AND r.state='pending';
  RETURN NEW;
END;
$$;

CREATE OR REPLACE TRIGGER stop_pending_change_mail
AFTER UPDATE OF email_alerts_enabled ON users
FOR EACH ROW WHEN (OLD.email_alerts_enabled AND NOT NEW.email_alerts_enabled)
EXECUTE FUNCTION stop_pending_change_mail();
