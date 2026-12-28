-- Separate from user sessions. Only the token fingerprint is persisted.
CREATE TABLE admin_sessions (
  token_hash text PRIMARY KEY,
  admin_id text NOT NULL REFERENCES admins(id) ON DELETE CASCADE,
  expires_at timestamptz NOT NULL
);
CREATE INDEX admin_sessions_owner ON admin_sessions(admin_id);
CREATE INDEX admin_sessions_expiry ON admin_sessions(expires_at);

-- Applies to both console updates and the existing operator recovery CLI.
CREATE FUNCTION revoke_admin_credentials() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM admin_sessions WHERE admin_id = OLD.id;
  INSERT INTO audit_events(actor_id, action, target_type, target_id)
    VALUES ('database', 'admin.credentials_changed', 'admin', OLD.id);
  RETURN NEW;
END;
$$;

CREATE TRIGGER admin_credentials_changed AFTER UPDATE OF email, password_hash ON admins
FOR EACH ROW WHEN (OLD.email IS DISTINCT FROM NEW.email OR OLD.password_hash IS DISTINCT FROM NEW.password_hash)
EXECUTE FUNCTION revoke_admin_credentials();
