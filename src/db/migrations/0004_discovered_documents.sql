CREATE TABLE IF NOT EXISTS discovered_documents (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  company_name TEXT NOT NULL,
  domain TEXT NOT NULL,
  document_title TEXT NOT NULL,
  category TEXT NOT NULL CHECK (category IN ('tos', 'privacy', 'pricing', 'api', 'licenses', 'other')),
  canonical_url TEXT NOT NULL UNIQUE,
  description TEXT NOT NULL DEFAULT '',
  locale TEXT NOT NULL DEFAULT 'en',
  region TEXT NOT NULL DEFAULT 'Global',
  discovered_by TEXT NOT NULL DEFAULT 'context_dev',
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discovered_documents_domain_category
  ON discovered_documents (domain, category);

CREATE TABLE IF NOT EXISTS discovery_requests (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE INDEX IF NOT EXISTS idx_discovery_requests_user_created
  ON discovery_requests (user_id, created_at DESC);
