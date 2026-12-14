-- Sign-in uses the stable provider identity. No access or refresh token is needed.
ALTER TABLE users ADD COLUMN IF NOT EXISTS context_user_id TEXT;
CREATE UNIQUE INDEX IF NOT EXISTS idx_users_context_identity
  ON users(context_user_id) WHERE context_user_id IS NOT NULL;
