-- Local username/password accounts alongside OIDC sign-in.
ALTER TABLE users ADD COLUMN IF NOT EXISTS username text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS password_hash text;
ALTER TABLE users ADD COLUMN IF NOT EXISTS auth_source text NOT NULL DEFAULT 'oidc';

DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_auth_source_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_auth_source_check CHECK (auth_source IN ('oidc', 'local'));
  END IF;
END $$;

CREATE UNIQUE INDEX IF NOT EXISTS users_username_uniq ON users (lower(username)) WHERE username IS NOT NULL;

-- Local accounts must have a username and password; OIDC accounts must not store a password.
DO $$
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_constraint WHERE conname = 'users_local_creds_check') THEN
    ALTER TABLE users ADD CONSTRAINT users_local_creds_check CHECK (
      (auth_source = 'local' AND username IS NOT NULL AND password_hash IS NOT NULL)
      OR (auth_source = 'oidc' AND password_hash IS NULL)
    );
  END IF;
END $$;
