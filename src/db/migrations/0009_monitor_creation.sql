-- Survives a crash or a lost response between provider creation and subscription.
CREATE TABLE IF NOT EXISTS pending_monitor_creations (
  source_hash TEXT PRIMARY KEY,
  reservation_id UUID NOT NULL UNIQUE REFERENCES budget_ledger(id),
  watch_token TEXT NOT NULL UNIQUE,
  attempts INTEGER NOT NULL DEFAULT 0 CHECK (attempts BETWEEN 0 AND 5),
  next_attempt_at TIMESTAMPTZ NOT NULL DEFAULT NOW() + INTERVAL '5 minutes',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
