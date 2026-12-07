-- The schedule slot a scheduled run was created for. "Every N days" counts from the last slot, and the
-- unique index makes it impossible for two cron ticks (or two workers) to create the same scheduled run.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS scheduled_for timestamptz;
CREATE UNIQUE INDEX IF NOT EXISTS runs_scheduled_slot_uniq ON runs (scheduled_for) WHERE scheduled_for IS NOT NULL;
CREATE INDEX IF NOT EXISTS runs_started_idx ON runs (started_at DESC);

-- What triage decided for each candidate in each run, so /runs can show the rejections of a given run.
CREATE TABLE IF NOT EXISTS run_triage (
  run_id   int  NOT NULL REFERENCES runs(id) ON DELETE CASCADE,
  url      text NOT NULL,
  title    text,
  decision text NOT NULL,            -- read | reject
  reason   text,
  PRIMARY KEY (run_id, url)
);

CREATE INDEX IF NOT EXISTS audit_log_at_idx ON audit_log (at DESC);
