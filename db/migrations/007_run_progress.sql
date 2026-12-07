-- Live progress text while a run is in flight (cleared when the run finishes).
ALTER TABLE runs ADD COLUMN IF NOT EXISTS progress text;
