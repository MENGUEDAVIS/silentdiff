-- Existing shared sources may contain direct submissions. Only an explicit
-- operator addition opts a source into domain search.
ALTER TABLE shared_sources
  ADD COLUMN IF NOT EXISTS listed_by_admin BOOLEAN NOT NULL DEFAULT FALSE;

CREATE OR REPLACE VIEW discovery_candidates AS
  SELECT id, company_name, domain, document_title, category, canonical_url,
         description, locale, region, created_at, discovered_by
    FROM discovered_documents
  UNION ALL
  SELECT id, company_name, domain, document_title, category, canonical_url,
         '' AS description, 'en' AS locale, 'Global' AS region, created_at,
         'admin' AS discovered_by
    FROM shared_sources
   WHERE listed_by_admin AND NOT paused_by_admin;
