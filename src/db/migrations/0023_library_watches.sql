-- Independent of accounts and user_subscriptions. A URL can have both
-- library demand and personal subscriptions, but only one upstream binding.
CREATE TABLE library_watches (
  url_hash TEXT PRIMARY KEY REFERENCES reading_pages(url_hash) ON DELETE CASCADE,
  url TEXT NOT NULL UNIQUE,
  fingerprint TEXT NOT NULL UNIQUE,
  mode TEXT NOT NULL DEFAULT 'auto' CHECK (mode IN ('auto','daily','weekly','paused')),
  rendered BOOLEAN NOT NULL,
  curated BOOLEAN NOT NULL,
  region TEXT,
  consultations BIGINT NOT NULL DEFAULT 1,
  first_seen TIMESTAMPTZ NOT NULL,
  last_read TIMESTAMPTZ NOT NULL,
  checked_at TIMESTAMPTZ NOT NULL,
  changed_at TIMESTAMPTZ,
  content_hash TEXT NOT NULL,
  previous_hash TEXT,
  refresh_requested BOOLEAN NOT NULL DEFAULT FALSE,
  failures INTEGER NOT NULL DEFAULT 0,
  retry_at TIMESTAMPTZ,
  provision_after TIMESTAMPTZ,
  last_signal TEXT CHECK (last_signal IN ('new','changed','unchanged'))
);
CREATE VIEW library_demand AS
SELECT w.*,
  mode='daily' OR (mode='auto' AND (curated OR consultations >= 5)) AS permanent
FROM library_watches w;
