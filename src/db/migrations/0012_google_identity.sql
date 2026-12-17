-- One optional Google identity per existing user. No OAuth tokens are retained.
ALTER TABLE users
  ADD COLUMN IF NOT EXISTS google_user_id TEXT,
  ADD COLUMN IF NOT EXISTS google_picture_url TEXT;

CREATE UNIQUE INDEX IF NOT EXISTS idx_users_google_identity
  ON users(google_user_id) WHERE google_user_id IS NOT NULL;

-- Only the fingerprint of the browser-bound sign-in request is stored.
CREATE TABLE IF NOT EXISTS google_oauth_flows (
  fingerprint TEXT PRIMARY KEY,
  expires_at TIMESTAMPTZ NOT NULL
);
CREATE INDEX IF NOT EXISTS idx_google_oauth_expiry ON google_oauth_flows(expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_expiry ON sessions(expires_at);
CREATE INDEX IF NOT EXISTS idx_sessions_user ON sessions(user_id) WHERE revoked_at IS NULL;
