-- Four direct readings per browser and per network address. No account.
-- The hash is not the raw IP address.
CREATE TABLE reading_allowances (
  subject_hash TEXT PRIMARY KEY CHECK (char_length(subject_hash) BETWEEN 8 AND 128),
  used INTEGER NOT NULL CHECK (used BETWEEN 0 AND 4),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- Rollback: DROP TABLE IF EXISTS reading_allowances;
