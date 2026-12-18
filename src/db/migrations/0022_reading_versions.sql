-- Shared text only, independent of browsers, prompts and subscriptions.
CREATE TABLE reading_versions (
  url_hash TEXT NOT NULL REFERENCES reading_pages(url_hash) ON DELETE CASCADE,
  sha256 TEXT NOT NULL CHECK (sha256 ~ '^[0-9a-f]{64}$'),
  normalized_text TEXT NOT NULL CHECK (length(normalized_text) > 0),
  title TEXT NOT NULL,
  language TEXT,
  captured_at TIMESTAMPTZ NOT NULL,
  PRIMARY KEY (url_hash, sha256)
);

-- Bound each text vector independently, including unusually long policies.
CREATE TABLE reading_sections (
  url_hash TEXT NOT NULL,
  sha256 TEXT NOT NULL,
  position INTEGER NOT NULL,
  terms TSVECTOR NOT NULL,
  PRIMARY KEY (url_hash, sha256, position),
  FOREIGN KEY (url_hash, sha256) REFERENCES reading_versions(url_hash, sha256) ON DELETE CASCADE
);
CREATE INDEX reading_sections_terms ON reading_sections USING GIN(terms);
