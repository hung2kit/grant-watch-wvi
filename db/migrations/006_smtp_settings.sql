-- SMTP settings for outbound report mail (admin-editable; worker prefers DB over env).
CREATE TABLE IF NOT EXISTS smtp_settings (
  id         int PRIMARY KEY DEFAULT 1,
  doc        jsonb NOT NULL,
  version    int NOT NULL DEFAULT 1,
  updated_at timestamptz DEFAULT now(),
  updated_by text,
  CONSTRAINT smtp_settings_single_row CHECK (id = 1)
);

INSERT INTO smtp_settings (id, doc) VALUES (1, '{
  "host": "",
  "port": 587,
  "username": "",
  "password": "",
  "domain": "",
  "auth": "login",
  "security": "starttls",
  "from": ""
}'::jsonb)
ON CONFLICT (id) DO NOTHING;
