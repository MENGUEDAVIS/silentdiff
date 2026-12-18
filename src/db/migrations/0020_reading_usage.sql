-- Browser counts are independent of questions, pages, accounts and monitoring.
CREATE TABLE reading_browsers (
  reader_hash TEXT PRIMARY KEY CHECK (reader_hash ~ '^[0-9a-f]{64}$')
);

CREATE TABLE reading_totals (
  question TEXT PRIMARY KEY CHECK (char_length(question) BETWEEN 1 AND 64),
  requests BIGINT NOT NULL CHECK (requests > 0),
  fetches BIGINT NOT NULL CHECK (fetches >= 0),
  bedrock_attempts BIGINT NOT NULL CHECK (bedrock_attempts >= 0),
  bedrock_successes BIGINT NOT NULL CHECK (bedrock_successes BETWEEN 0 AND bedrock_attempts)
);

CREATE TABLE reading_pages (
  url_hash TEXT PRIMARY KEY,
  display_url TEXT NOT NULL,
  attempts BIGINT NOT NULL CHECK (attempts > 0),
  captures BIGINT NOT NULL CHECK (captures BETWEEN 0 AND attempts),
  captured_at TIMESTAMPTZ,
  sha256 TEXT,
  normalized_text TEXT,
  CHECK ((captures > 0) = (captured_at IS NOT NULL)),
  CHECK ((captures > 0) = (sha256 IS NOT NULL)),
  CHECK ((captures > 0) = (normalized_text IS NOT NULL))
);

CREATE TABLE reading_model_budget (
  utc_day DATE PRIMARY KEY,
  reserved INTEGER NOT NULL CHECK (reserved > 0)
);
