-- Read-only on migration 0028 and later. Bind $1 to the allowlisted URLs.
SELECT array_position($1::text[],r.url) AS ordinal, w.checked_at,
 w.mode, w.failures, w.changed_at, (v.sha256 IS NOT NULL) AS baseline,
 (SELECT count(*)::int FROM reading_versions t WHERE t.url_hash=w.url_hash) AS versions,
 coalesce(s.paused_by_admin,false) OR coalesce(w.mode='paused',false) AS paused,
 i.kill_switch_active AS stopped,
 CASE WHEN i.kill_switch_active OR s.paused_by_admin OR w.mode='paused' THEN NULL
 WHEN w.url IS NULL THEN r.retry_at
 WHEN s.context_monitor_state='active' OR EXISTS(SELECT FROM eligible_monitor_subscriptions e WHERE e.shared_source_id=s.id) THEN NULL
 WHEN w.refresh_requested THEN now()
 ELSE coalesce(w.retry_at,w.checked_at + CASE WHEN w.mode='weekly' THEN interval '7 days' ELSE interval '1 day' END) END AS library_due,
 (w.url IS NULL AND r.retry_at IS NOT NULL) AS awaiting_retry
FROM regional_library r JOIN instance_settings i ON i.id=1
LEFT JOIN library_watches w ON r.url=w.url
LEFT JOIN reading_versions v ON v.url_hash=w.url_hash AND v.sha256=w.content_hash
LEFT JOIN shared_sources s ON s.canonical_url=r.url
WHERE r.url=ANY($1::text[]) ORDER BY ordinal
