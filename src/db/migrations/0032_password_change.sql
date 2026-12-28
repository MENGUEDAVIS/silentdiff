-- Legacy cookies have no session row. Keep a cutoff independent of token cleanup.
ALTER TABLE users ADD COLUMN password_changed_at TIMESTAMPTZ;
-- Retain this nullable column during application rollback.
