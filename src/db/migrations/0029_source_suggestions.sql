-- Editorial inbox only. A submission cannot create a subscription or a fetch job.
CREATE TABLE source_suggestions (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  fingerprint text NOT NULL UNIQUE,
  kind text NOT NULL CHECK (kind IN ('company','correction')),
  name text NOT NULL CHECK (length(name) BETWEEN 1 AND 64),
  country text NOT NULL CHECK (country ~ '^[A-Z]{2}$'),
  website text NOT NULL CHECK (length(website) <= 253),
  category text NOT NULL CHECK (length(category) <= 32),
  reason text NOT NULL CHECK (length(reason) <= 180),
  state text NOT NULL DEFAULT 'submitted' CHECK (state IN ('submitted','review','approved','rejected')),
  -- Operators may associate an already verified source. Availability is checked on each read.
  regional_url text REFERENCES regional_library(url) ON DELETE SET NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  CHECK (regional_url IS NULL OR (state='approved' AND country='CM' AND kind='company'))
);
CREATE INDEX source_suggestions_created ON source_suggestions(created_at, id);

-- Short-lived counters have no link back to suggestions or users.
CREATE TABLE suggestion_limits (
  window_start timestamptz NOT NULL,
  bucket text NOT NULL,
  attempts integer NOT NULL CHECK (attempts > 0),
  PRIMARY KEY (window_start, bucket)
);
