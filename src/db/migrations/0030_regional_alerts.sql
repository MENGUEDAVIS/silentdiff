-- Regional consent is independent of paid collection and personal quotas.
CREATE TABLE regional_consent (
  user_id uuid REFERENCES users ON DELETE CASCADE,
  url text REFERENCES regional_library ON DELETE CASCADE,
  consented_at timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY(user_id,url)
);
CREATE TABLE regional_publications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  url text NOT NULL REFERENCES regional_library ON DELETE CASCADE,
  url_hash text NOT NULL,
  previous_hash text NOT NULL,
  content_hash text NOT NULL CHECK(content_hash<>previous_hash),
  observed_at timestamptz NOT NULL,
  reviewed_at timestamptz NOT NULL DEFAULT now(),
  reviewer text NOT NULL,
  fr text NOT NULL CHECK(length(fr) BETWEEN 12 AND 500),
  en text NOT NULL CHECK(length(en) BETWEEN 12 AND 500),
  UNIQUE(url,observed_at),
  UNIQUE(id,url),
  FOREIGN KEY(url_hash,previous_hash) REFERENCES reading_versions ON DELETE CASCADE,
  FOREIGN KEY(url_hash,content_hash) REFERENCES reading_versions ON DELETE CASCADE
);
CREATE TABLE regional_mail (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  publication_id uuid NOT NULL,
  user_id uuid NOT NULL,
  url text NOT NULL,
  attempts int NOT NULL DEFAULT 0 CHECK(attempts BETWEEN 0 AND 3),
  next_attempt timestamptz DEFAULT now(),
  UNIQUE(publication_id,user_id),
  FOREIGN KEY(publication_id,url) REFERENCES regional_publications(id,url) ON DELETE CASCADE,
  FOREIGN KEY(user_id,url) REFERENCES regional_consent ON DELETE CASCADE
);
CREATE INDEX regional_mail_due ON regional_mail(next_attempt) WHERE next_attempt IS NOT NULL;
CREATE FUNCTION cancel_regional_mail() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN
  DELETE FROM regional_mail WHERE user_id=NEW.id;
  RETURN NEW;
END;
$$;
CREATE TRIGGER cancel_regional_mail AFTER UPDATE OF email_alerts_enabled ON users
FOR EACH ROW WHEN (OLD.email_alerts_enabled AND NOT NEW.email_alerts_enabled)
EXECUTE FUNCTION cancel_regional_mail();
