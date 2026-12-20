-- Domain discovery is independent of readers, subscriptions and policy versions.
CREATE TABLE research_maps (
  domain text NOT NULL,
  host text NOT NULL,
  links jsonb NOT NULL DEFAULT '[]' CHECK (jsonb_typeof(links)='array' AND jsonb_array_length(links)<=1500),
  last_read timestamptz NOT NULL,
  checked_at timestamptz,
  changed_at timestamptz,
  refresh_at timestamptz NOT NULL,
  retry_at timestamptz,
  lease uuid,
  lease_until timestamptz,
  PRIMARY KEY(domain,host),
  CHECK (host=domain OR right(host,length(domain)+1)='.'||domain),
  CHECK ((lease IS NULL)=(lease_until IS NULL))
);
CREATE INDEX research_maps_refresh ON research_maps(refresh_at);
