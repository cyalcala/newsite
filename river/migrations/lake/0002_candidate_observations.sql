ALTER TABLE lake_candidates ADD COLUMN observation_sha256 TEXT;
ALTER TABLE lake_candidates ADD COLUMN pending_observation_json TEXT;

CREATE INDEX IF NOT EXISTS idx_lake_candidates_pending_observation
  ON lake_candidates (id) WHERE pending_observation_json IS NOT NULL;
