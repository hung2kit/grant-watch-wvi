-- Refreshed by the worker while it executes a run. A running row whose heartbeat stops is a run whose
-- worker died; the next schedule tick marks it failed instead of letting it block new runs.
ALTER TABLE runs ADD COLUMN IF NOT EXISTS heartbeat_at timestamptz;
CREATE INDEX IF NOT EXISTS runs_running_idx ON runs (status) WHERE status = 'running';
