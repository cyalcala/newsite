CREATE TABLE IF NOT EXISTS lake_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lake_sources (
  source_id TEXT PRIMARY KEY,
  kind TEXT NOT NULL,
  endpoint TEXT,
  collection_allowed INTEGER NOT NULL DEFAULT 0,
  rate_budget_per_hour INTEGER NOT NULL DEFAULT 60,
  cursor_json TEXT,
  etag TEXT,
  cursor_updated_at TEXT,
  health TEXT NOT NULL DEFAULT 'unknown',
  consecutive_failures INTEGER NOT NULL DEFAULT 0,
  paused INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lake_fetches (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  source_id TEXT NOT NULL,
  fetch_url TEXT NOT NULL,
  http_status INTEGER,
  fetched_at TEXT NOT NULL,
  etag TEXT,
  payload TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  upstream_body_sha256 TEXT,
  truncated INTEGER NOT NULL DEFAULT 0,
  bytes INTEGER NOT NULL,
  expires_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_lake_fetches_source_fetched
  ON lake_fetches (source_id, fetched_at);

CREATE INDEX IF NOT EXISTS idx_lake_fetches_expires_at
  ON lake_fetches (expires_at);

CREATE TABLE IF NOT EXISTS lake_candidates (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stable_id TEXT NOT NULL UNIQUE,
  canonical_url TEXT NOT NULL,
  canonical_url_hash TEXT NOT NULL,
  source_id TEXT NOT NULL,
  upstream_id TEXT,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  access_class TEXT NOT NULL,
  license_spdx TEXT,
  license_evidence_url TEXT,
  free_access_evidence_url TEXT,
  first_discovered_at TEXT NOT NULL,
  upstream_updated_at TEXT,
  last_verified_at TEXT NOT NULL,
  first_published_at TEXT,
  sighting_count INTEGER NOT NULL DEFAULT 1,
  last_seen_at TEXT NOT NULL,
  state TEXT NOT NULL,
  state_reason TEXT,
  policy_version TEXT NOT NULL,
  content_version INTEGER NOT NULL DEFAULT 1,
  metadata_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lake_candidates_state_policy
  ON lake_candidates (state, policy_version);

CREATE INDEX IF NOT EXISTS idx_lake_candidates_source_seen
  ON lake_candidates (source_id, last_seen_at);

CREATE INDEX IF NOT EXISTS idx_lake_candidates_url_hash
  ON lake_candidates (canonical_url_hash);

CREATE TABLE IF NOT EXISTS lake_sightings (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  candidate_id INTEGER NOT NULL,
  fetch_id INTEGER,
  source_id TEXT NOT NULL,
  seen_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_lake_sightings_candidate_id
  ON lake_sightings (candidate_id);

CREATE TABLE IF NOT EXISTS lake_decisions (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  candidate_id INTEGER NOT NULL,
  from_state TEXT,
  to_state TEXT NOT NULL,
  policy_version TEXT NOT NULL,
  reason TEXT NOT NULL,
  decided_at TEXT NOT NULL,
  run_id TEXT
);

CREATE INDEX IF NOT EXISTS idx_lake_decisions_candidate_id
  ON lake_decisions (candidate_id);

CREATE TABLE IF NOT EXISTS lake_publication_intents (
  intent_key TEXT PRIMARY KEY,
  candidate_id INTEGER NOT NULL,
  stable_id TEXT NOT NULL,
  content_version INTEGER NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('publish', 'update', 'withdraw', 'expire')),
  payload_json TEXT NOT NULL,
  payload_sha256 TEXT NOT NULL,
  state TEXT NOT NULL CHECK (state IN ('staged', 'sent', 'confirmed', 'uncertain', 'blocked')),
  attempts INTEGER NOT NULL DEFAULT 0,
  last_error_redacted TEXT,
  staged_at TEXT NOT NULL,
  sent_at TEXT,
  confirmed_at TEXT,
  catalog_version INTEGER
);

CREATE INDEX IF NOT EXISTS idx_lake_intents_state_staged
  ON lake_publication_intents (state, staged_at);

CREATE TABLE IF NOT EXISTS lake_runs (
  id TEXT PRIMARY KEY,
  job TEXT NOT NULL,
  started_at TEXT NOT NULL,
  finished_at TEXT,
  status TEXT NOT NULL CHECK (status IN ('ok', 'partial', 'failed', 'skipped_not_configured', 'lock_held', 'paused')),
  stats_json TEXT
);

CREATE TABLE IF NOT EXISTS lake_leases (
  name TEXT PRIMARY KEY,
  holder TEXT NOT NULL,
  fencing_token INTEGER NOT NULL,
  expires_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS lake_cursors (
  cursor_key TEXT PRIMARY KEY,
  cursor_value TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
