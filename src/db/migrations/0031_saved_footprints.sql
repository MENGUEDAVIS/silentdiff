-- One voluntary selection per account. No pasted text, source files or questions.
CREATE TABLE saved_footprints (
  user_id uuid PRIMARY KEY REFERENCES users(id) ON DELETE CASCADE,
  revision uuid NOT NULL DEFAULT gen_random_uuid(),
  products text[] NOT NULL CHECK (cardinality(products) BETWEEN 1 AND 1500 AND array_position(products,NULL) IS NULL),
  saved_at timestamptz NOT NULL DEFAULT now()
);
