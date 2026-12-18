-- A visitor's own reading of a public page. Deleted with the account.
-- The text is the normalized copy used as evidence, not a second public corpus.
CREATE TABLE personal_readings (
  id UUID PRIMARY KEY,
  owner_user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  pages_json JSONB NOT NULL,
  findings_json JSONB NOT NULL
);

CREATE INDEX personal_readings_owner_created_idx
  ON personal_readings (owner_user_id, created_at DESC);

-- Rollback:
-- DROP INDEX IF EXISTS personal_readings_owner_created_idx;
-- DROP TABLE IF EXISTS personal_readings;
