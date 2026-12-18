-- Legacy requests have no per-reading outcome. Keep them outside the denominator.
ALTER TABLE reading_totals
  ADD COLUMN measured BIGINT NOT NULL DEFAULT 0 CHECK (measured BETWEEN 0 AND requests),
  ADD COLUMN successful BIGINT NOT NULL DEFAULT 0 CHECK (successful BETWEEN 0 AND measured);

CREATE TABLE reading_visits (
  singleton BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (singleton),
  visits BIGINT NOT NULL CHECK (visits > 0)
);

-- Preserve partial reports. Missing provider counts must never imply zero usage.
CREATE TABLE ai_usage (
  provider TEXT NOT NULL CHECK (char_length(provider) BETWEEN 1 AND 64),
  model TEXT NOT NULL CHECK (char_length(model) BETWEEN 1 AND 512),
  scope TEXT NOT NULL CHECK (scope IN ('reading','monitoring','admin')),
  calls BIGINT NOT NULL CHECK (calls > 0),
  input_tokens BIGINT NOT NULL CHECK (input_tokens >= 0),
  output_tokens BIGINT NOT NULL CHECK (output_tokens >= 0),
  missing_input BIGINT NOT NULL CHECK (missing_input BETWEEN 0 AND calls),
  missing_output BIGINT NOT NULL CHECK (missing_output BETWEEN 0 AND calls),
  PRIMARY KEY (provider, model, scope)
);
