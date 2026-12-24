-- Presence enables distribution. No user IDs or individual subscriptions.
CREATE TABLE regional_library (
  url text PRIMARY KEY,
  retry_at timestamptz
);
-- Regional-only pages use periodic reads. Never provision a remote
-- subscription simply because a page was included in a free selection.
CREATE OR REPLACE VIEW library_demand AS
SELECT w.*,
  mode='daily' OR (mode='auto' AND consultations>0 AND (curated OR consultations >= 5)) AS permanent
FROM library_watches w;
