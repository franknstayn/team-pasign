-- One 'viewed' audit event per signer (drop duplicates first)
DELETE FROM events WHERE type = 'viewed' AND id NOT IN (SELECT MIN(id) FROM events WHERE type = 'viewed' GROUP BY signer_id);
CREATE UNIQUE INDEX IF NOT EXISTS events_one_view ON events (signer_id) WHERE type = 'viewed';
