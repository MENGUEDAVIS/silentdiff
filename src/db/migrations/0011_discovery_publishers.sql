-- One policy URL can be published from several sites. Preserve the original
-- document ID and record additional publishers only after domain discovery.
CREATE TABLE IF NOT EXISTS discovery_publishers (
  domain TEXT NOT NULL,
  document_id UUID NOT NULL REFERENCES discovered_documents(id) ON DELETE CASCADE,
  PRIMARY KEY (domain, document_id)
);
