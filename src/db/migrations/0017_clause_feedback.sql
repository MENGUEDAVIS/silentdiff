-- Short moderated notes about a public reading. No email address and no account id.
CREATE TABLE clause_feedback (
  id UUID PRIMARY KEY,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  locale TEXT NOT NULL CHECK (locale IN ('en', 'fr')),
  company_slug TEXT NOT NULL CHECK (company_slug ~ '^[a-z0-9.-]{1,80}$'),
  question_id TEXT CHECK (question_id IS NULL OR char_length(question_id) BETWEEN 1 AND 40),
  message TEXT NOT NULL CHECK (char_length(message) BETWEEN 8 AND 500)
);

CREATE INDEX clause_feedback_created_at_idx ON clause_feedback (created_at);

-- Rollback: DROP INDEX clause_feedback_created_at_idx; DROP TABLE clause_feedback;
