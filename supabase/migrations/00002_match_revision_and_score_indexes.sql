ALTER TABLE matches
  ADD COLUMN IF NOT EXISTS revision INT NOT NULL DEFAULT 0;

CREATE INDEX IF NOT EXISTS idx_matches_pb_schedule
  ON matches(pb_id, schedule_id);

CREATE INDEX IF NOT EXISTS idx_matches_pb_updated_at
  ON matches(pb_id, updated_at);

CREATE INDEX IF NOT EXISTS idx_matches_schedule_court
  ON matches(schedule_id, court_number);
