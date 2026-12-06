-- SilentDiff Migration 0003: Production runtime persistence tables
-- Idempotent DDL for instance settings, deduplicated shared sources, subscriptions,
-- document snapshots, detected changes, auth tokens, OAuth connections, and webhook inbox.

ALTER TABLE users
  ADD COLUMN IF NOT EXISTS email_verified BOOLEAN NOT NULL DEFAULT FALSE;

CREATE TABLE IF NOT EXISTS instance_settings (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  monthly_credit_cap INTEGER NOT NULL DEFAULT 10000 CHECK (monthly_credit_cap >= 0),
  max_active_monitors INTEGER NOT NULL DEFAULT 85 CHECK (max_active_monitors >= 1),
  default_window_days INTEGER NOT NULL DEFAULT 30 CHECK (default_window_days BETWEEN 7 AND 90),
  allow_public_signups BOOLEAN NOT NULL DEFAULT TRUE,
  kill_switch_active BOOLEAN NOT NULL DEFAULT FALSE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

INSERT INTO instance_settings (id)
VALUES (1)
ON CONFLICT (id) DO NOTHING;

CREATE TABLE IF NOT EXISTS shared_sources (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL,
  domain TEXT NOT NULL,
  logo_url TEXT NOT NULL DEFAULT '/logo.png',
  invert_in_dark BOOLEAN NOT NULL DEFAULT FALSE,
  document_title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('tos', 'privacy', 'pricing', 'api', 'licenses', 'other')),
  canonical_url TEXT NOT NULL UNIQUE,
  context_monitor_id TEXT UNIQUE,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'paused')),
  check_frequency TEXT NOT NULL DEFAULT 'daily' CHECK (check_frequency IN ('daily', 'weekly')),
  last_checked_at TIMESTAMPTZ,
  last_baseline_quality TEXT,
  last_baseline_hash TEXT,
  last_baseline_text TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_shared_sources_status
  ON shared_sources (status);

CREATE TABLE IF NOT EXISTS user_subscriptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  shared_source_id UUID NOT NULL REFERENCES shared_sources(id) ON DELETE CASCADE,
  status TEXT NOT NULL DEFAULT 'active'
    CHECK (status IN ('active', 'expiring', 'paused', 'expired', 'cancelled')),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (user_id, shared_source_id)
);

CREATE INDEX IF NOT EXISTS idx_user_subscriptions_user_id
  ON user_subscriptions (user_id);

CREATE INDEX IF NOT EXISTS idx_user_subscriptions_expires_at
  ON user_subscriptions (expires_at)
  WHERE status IN ('active', 'expiring');

CREATE TABLE IF NOT EXISTS document_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shared_source_id UUID NOT NULL REFERENCES shared_sources(id) ON DELETE CASCADE,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  provenance TEXT NOT NULL,
  quality TEXT NOT NULL,
  http_status INTEGER NOT NULL,
  javascript_rendered BOOLEAN NOT NULL DEFAULT FALSE,
  browser_actions_used BOOLEAN NOT NULL DEFAULT FALSE,
  content_hash TEXT NOT NULL,
  normalized_text TEXT NOT NULL,
  diagnostics_json JSONB NOT NULL DEFAULT '{}'::jsonb
);

CREATE INDEX IF NOT EXISTS idx_document_snapshots_source_captured
  ON document_snapshots (shared_source_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS detected_changes (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  shared_source_id UUID NOT NULL REFERENCES shared_sources(id) ON DELETE CASCADE,
  old_snapshot_id UUID NOT NULL REFERENCES document_snapshots(id) ON DELETE RESTRICT,
  new_snapshot_id UUID NOT NULL REFERENCES document_snapshots(id) ON DELETE RESTRICT,
  added_count INTEGER NOT NULL DEFAULT 0,
  removed_count INTEGER NOT NULL DEFAULT 0,
  diff_json JSONB NOT NULL,
  ai_status TEXT NOT NULL DEFAULT 'disabled'
    CHECK (ai_status IN ('disabled', 'pending', 'completed', 'failed')),
  ai_model TEXT,
  ai_summary TEXT,
  ai_citations_json JSONB,
  detected_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (shared_source_id, old_snapshot_id, new_snapshot_id)
);

CREATE INDEX IF NOT EXISTS idx_detected_changes_source_detected
  ON detected_changes (shared_source_id, detected_at DESC);

CREATE TABLE IF NOT EXISTS auth_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  purpose TEXT NOT NULL CHECK (purpose IN ('verify_email', 'reset_password', 'unsubscribe')),
  token_hash TEXT NOT NULL UNIQUE,
  expires_at TIMESTAMPTZ NOT NULL,
  consumed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_user_purpose
  ON auth_tokens (user_id, purpose);

CREATE TABLE IF NOT EXISTS oauth_connections (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider TEXT NOT NULL,
  external_user_id TEXT NOT NULL,
  organization_id TEXT,
  access_token TEXT NOT NULL,
  refresh_token TEXT,
  scopes TEXT NOT NULL DEFAULT '',
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  UNIQUE (provider, external_user_id)
);

CREATE INDEX IF NOT EXISTS idx_oauth_connections_user_provider
  ON oauth_connections (user_id, provider);

CREATE TABLE IF NOT EXISTS webhook_deliveries (
  delivery_id TEXT PRIMARY KEY,
  received_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  event_type TEXT NOT NULL,
  status TEXT NOT NULL DEFAULT 'received'
    CHECK (status IN ('received', 'processed', 'failed'))
);
