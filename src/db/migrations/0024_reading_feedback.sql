CREATE TABLE reading_feedback (
  reading_id uuid PRIMARY KEY,
  reader_hash text NOT NULL CHECK (reader_hash ~ '^[0-9a-f]{64}$'),
  useful boolean NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now()
);
CREATE INDEX reading_feedback_created ON reading_feedback(created_at);
