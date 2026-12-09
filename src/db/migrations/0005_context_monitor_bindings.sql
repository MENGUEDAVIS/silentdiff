ALTER TABLE shared_sources
  ADD COLUMN IF NOT EXISTS context_watch_token TEXT,
  ADD COLUMN IF NOT EXISTS context_webhook_secret_encrypted TEXT,
  ADD COLUMN IF NOT EXISTS context_monitor_state TEXT NOT NULL DEFAULT 'not_configured';

ALTER TABLE shared_sources
  DROP CONSTRAINT IF EXISTS shared_sources_context_monitor_state_check;

ALTER TABLE shared_sources
  ADD CONSTRAINT shared_sources_context_monitor_state_check
  CHECK (context_monitor_state IN ('not_configured', 'active', 'paused', 'failed'));

CREATE UNIQUE INDEX IF NOT EXISTS idx_shared_sources_context_watch_token
  ON shared_sources (context_watch_token)
  WHERE context_watch_token IS NOT NULL;

ALTER TABLE webhook_deliveries
  ADD COLUMN IF NOT EXISTS watch_route_token TEXT,
  ADD COLUMN IF NOT EXISTS shared_source_id UUID REFERENCES shared_sources(id) ON DELETE CASCADE,
  ADD COLUMN IF NOT EXISTS payload_sha256 TEXT,
  ADD COLUMN IF NOT EXISTS payload_json JSONB,
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS processing_started_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS processed_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS last_error TEXT;

ALTER TABLE webhook_deliveries
  DROP CONSTRAINT IF EXISTS webhook_deliveries_status_check;

ALTER TABLE webhook_deliveries
  ADD CONSTRAINT webhook_deliveries_status_check
  CHECK (status IN ('received', 'processing', 'processed', 'failed'));

CREATE INDEX IF NOT EXISTS idx_webhook_deliveries_pending
  ON webhook_deliveries (status, received_at)
  WHERE status IN ('received', 'failed');
