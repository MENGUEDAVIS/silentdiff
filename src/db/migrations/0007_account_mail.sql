-- Existing tokens have no delivery date and cannot be picked up as new mail.
ALTER TABLE auth_tokens
  ADD COLUMN IF NOT EXISTS delivery_language TEXT CHECK (delivery_language IN ('en','fr')),
  ADD COLUMN IF NOT EXISTS delivery_after TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS delivery_attempts INTEGER NOT NULL DEFAULT 0 CHECK (delivery_attempts BETWEEN 0 AND 5);

CREATE INDEX IF NOT EXISTS idx_auth_tokens_delivery
  ON auth_tokens(delivery_after) WHERE delivery_after IS NOT NULL AND consumed_at IS NULL;
