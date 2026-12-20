-- Absence of a row means no consent, including every pre-existing account.
CREATE TABLE weekly_tips (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  consent_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(),
  consented_at timestamptz NOT NULL DEFAULT now(),
  language text NOT NULL CHECK (language IN ('en','fr')),
  next_due timestamptz NOT NULL DEFAULT now() + interval '168 hours',
  unsubscribe_hash text UNIQUE,
  CHECK (next_due > consented_at)
);
CREATE INDEX weekly_tips_due ON weekly_tips(next_due);
