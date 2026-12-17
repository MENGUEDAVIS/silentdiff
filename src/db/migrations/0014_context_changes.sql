-- Existing Context monitors keep their webhooks. A source has at most one paid reader.
ALTER TABLE shared_sources
  ADD COLUMN IF NOT EXISTS uses_context_changes BOOLEAN NOT NULL DEFAULT FALSE
    CHECK (NOT uses_context_changes OR context_monitor_id IS NULL),
  ADD COLUMN IF NOT EXISTS recheck_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS failed_checks SMALLINT NOT NULL DEFAULT 0
    CHECK (failed_checks BETWEEN 0 AND 5);

-- Only the most recent provider signal is needed. The publisher's documents,
-- local evidence and notification history are kept separately.
CREATE TABLE IF NOT EXISTS context_change_checks (
  shared_source_id UUID PRIMARY KEY REFERENCES shared_sources(id) ON DELETE CASCADE,
  checked_at TIMESTAMPTZ NOT NULL,
  status TEXT NOT NULL CHECK (status IN ('new','changed','unchanged')),
  content_hash TEXT NOT NULL CHECK (content_hash ~ '^[a-f0-9]{64}$'),
  previous_scrape_at TIMESTAMPTZ,
  added_lines INTEGER CHECK (added_lines >= 0),
  removed_lines INTEGER CHECK (removed_lines >= 0)
);
