CREATE TABLE IF NOT EXISTS users (
  id         serial PRIMARY KEY,
  subject    text NOT NULL UNIQUE,
  email      text NOT NULL,
  name       text,
  role       text NOT NULL DEFAULT 'editor',
  last_login timestamptz,
  created_at timestamptz DEFAULT now(),
  CONSTRAINT users_role_check CHECK (role IN ('viewer', 'editor', 'admin'))
);

CREATE TABLE IF NOT EXISTS sources (
  id         serial PRIMARY KEY,
  name       text NOT NULL,
  url        text NOT NULL UNIQUE,
  domain     text NOT NULL,
  active     boolean NOT NULL DEFAULT true,
  note       text,
  last_ok_at timestamptz,
  created_at timestamptz DEFAULT now(),
  created_by text,
  updated_at timestamptz DEFAULT now(),
  updated_by text
);

CREATE TABLE IF NOT EXISTS recipients (
  id         serial PRIMARY KEY,
  email      text NOT NULL UNIQUE,
  name       text,
  active     boolean NOT NULL DEFAULT true,
  created_at timestamptz DEFAULT now(),
  created_by text
);

CREATE TABLE IF NOT EXISTS settings (
  id         int PRIMARY KEY DEFAULT 1,
  doc        jsonb NOT NULL,
  version    int NOT NULL DEFAULT 1,
  updated_at timestamptz DEFAULT now(),
  updated_by text,
  CONSTRAINT settings_single_row CHECK (id = 1)
);

CREATE TABLE IF NOT EXISTS pages (
  url               text PRIMARY KEY,
  source_id         int REFERENCES sources(id) ON DELETE SET NULL,
  domain            text,
  title             text,
  snippet_hash      text,
  first_seen        timestamptz DEFAULT now(),
  last_seen_at      timestamptz DEFAULT now(),
  last_analyzed_at  timestamptz,
  analyze_count     int DEFAULT 0,
  opportunity_count int DEFAULT 0,
  status            text,
  reject_reason     text,
  next_recheck_at   timestamptz
);

CREATE TABLE IF NOT EXISTS opportunities (
  link          text PRIMARY KEY,
  page_url      text REFERENCES pages(url) ON DELETE SET NULL,
  source_id     int REFERENCES sources(id) ON DELETE SET NULL,
  payload       jsonb NOT NULL,
  deadline_norm date,
  fit_score     int NOT NULL DEFAULT 0,
  first_seen    timestamptz DEFAULT now(),
  updated_at    timestamptz DEFAULT now(),
  notified_at   timestamptz,
  reviewed_at   timestamptz,
  dismissed_at  timestamptz
);

CREATE TABLE IF NOT EXISTS runs (
  id                  serial PRIMARY KEY,
  started_at          timestamptz NOT NULL DEFAULT now(),
  finished_at         timestamptz,
  status              text NOT NULL DEFAULT 'running',
  trigger             text NOT NULL,
  config_snapshot     jsonb NOT NULL,
  sites_scanned       int,
  pages_analyzed      int,
  opportunities_found int,
  opportunities_new   int,
  email_sent_at       timestamptz,
  recipients_count    int,
  cost_estimate_usd   numeric(10,4),
  error               text
);

CREATE TABLE IF NOT EXISTS audit_log (
  id        serial PRIMARY KEY,
  at        timestamptz DEFAULT now(),
  actor     text NOT NULL,
  entity    text NOT NULL,
  entity_id text,
  action    text NOT NULL,
  before    jsonb,
  after     jsonb
);

CREATE INDEX IF NOT EXISTS pages_recheck_idx ON pages (next_recheck_at);
CREATE INDEX IF NOT EXISTS opp_unsent_idx ON opportunities (notified_at) WHERE notified_at IS NULL;

INSERT INTO settings (id, doc) VALUES (1, '{
  "schedule": { "every_n_days": 2, "at_time": "10:00", "timezone": "Asia/Ho_Chi_Minh", "enabled": true },
  "search":   { "query": "grant OR grants OR funding OR proposals OR RFP OR RFA", "results_per_site": 10 },
  "limits":   { "max_pages_per_run": 80, "run_timeout_minutes": 120 },
  "ai":       { "model_extract": "gpt-5-mini", "model_rank": "gpt-5-mini", "max_chars_per_page": 12000 },
  "recheck":  { "soon_days": 3, "open_days": 14, "rolling_days": 14, "expired_days": 30, "barren_days": 21, "deadline_soon_days": 14 },
  "scoring":  { "min_fit_to_feature": 55, "require_evidence": true },
  "email":    { "subject_prefix": "[Funding Alert]", "send_when_empty": false },
  "org_profile": ""
}'::jsonb)
ON CONFLICT (id) DO NOTHING;
