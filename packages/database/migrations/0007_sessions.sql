-- Browser sessions of the web app. The cookie holds a random id and this table holds only its hash.
CREATE TABLE auth.session (
  id_hash bytea PRIMARY KEY CHECK (octet_length(id_hash) = 32),
  -- The provider's tokens, encrypted by the web app.
  sealed_tokens bytea NOT NULL,
  created_at timestamptz NOT NULL DEFAULT now(),
  expires_at timestamptz NOT NULL CHECK (expires_at > created_at)
);

CREATE INDEX session_expires_at ON auth.session (expires_at);

GRANT SELECT, INSERT, UPDATE (sealed_tokens), DELETE ON auth.session TO benefitiq_web;
