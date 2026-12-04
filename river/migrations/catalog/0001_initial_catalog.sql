CREATE TABLE IF NOT EXISTS catalog_migrations (
  id TEXT PRIMARY KEY,
  applied_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS catalog_sources (
  source_id TEXT PRIMARY KEY,
  name TEXT NOT NULL,
  kind TEXT NOT NULL,
  publication_allowed INTEGER NOT NULL DEFAULT 0,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS catalog_receipts (
  intent_key TEXT PRIMARY KEY,
  stable_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('publish', 'update', 'withdraw', 'expire')),
  content_version INTEGER NOT NULL,
  payload_sha256 TEXT NOT NULL,
  catalog_version INTEGER NOT NULL,
  received_at TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_catalog_receipts_stable
  ON catalog_receipts (stable_id, catalog_version DESC);

CREATE TRIGGER IF NOT EXISTS trg_catalog_receipts_no_update
BEFORE UPDATE ON catalog_receipts
BEGIN
  SELECT RAISE(ABORT, 'catalog_receipts is append-only');
END;

CREATE TRIGGER IF NOT EXISTS trg_catalog_receipts_no_delete
BEFORE DELETE ON catalog_receipts
BEGIN
  SELECT RAISE(ABORT, 'catalog_receipts is append-only');
END;

CREATE TABLE IF NOT EXISTS catalog_suppressions (
  stable_id TEXT PRIMARY KEY,
  canonical_url_hash TEXT,
  reason TEXT NOT NULL,
  suppressed_at TEXT NOT NULL,
  receipt_intent_key TEXT
);

CREATE INDEX IF NOT EXISTS idx_catalog_suppressions_url_hash
  ON catalog_suppressions (canonical_url_hash);

CREATE TABLE IF NOT EXISTS catalog_resources (
  stable_id TEXT PRIMARY KEY,
  slug TEXT NOT NULL UNIQUE,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  canonical_url TEXT NOT NULL,
  source_id TEXT NOT NULL,
  resource_type TEXT NOT NULL,
  access_class TEXT NOT NULL,
  skill_level TEXT,
  status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'withdrawn', 'expired')),
  suppressed INTEGER NOT NULL DEFAULT 0,
  content_version INTEGER NOT NULL DEFAULT 1,
  rank_score REAL NOT NULL DEFAULT 0,
  first_published_at TEXT NOT NULL,
  updated_at TEXT NOT NULL,
  last_verified_at TEXT NOT NULL,
  receipt_intent_key TEXT NOT NULL,
  resource_json TEXT NOT NULL,
  unavailable_reason TEXT CHECK (unavailable_reason IS NULL OR unavailable_reason IN ('withdrawn', 'expired')),
  alternative_stable_id TEXT,
  unavailable_at TEXT
);

CREATE INDEX IF NOT EXISTS idx_catalog_resources_status_updated
  ON catalog_resources (status, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_catalog_resources_status_type_updated
  ON catalog_resources (status, resource_type, updated_at DESC);

CREATE TRIGGER IF NOT EXISTS trg_catalog_resources_require_receipt_insert
BEFORE INSERT ON catalog_resources
BEGIN
  SELECT RAISE(ABORT, 'gateway receipt required for catalog_resources insert')
  WHERE NEW.receipt_intent_key IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM catalog_receipts r
       WHERE r.intent_key = NEW.receipt_intent_key
         AND r.stable_id = NEW.stable_id
     );
END;

CREATE TRIGGER IF NOT EXISTS trg_catalog_resources_require_receipt_update
BEFORE UPDATE ON catalog_resources
BEGIN
  SELECT RAISE(ABORT, 'gateway receipt required for catalog_resources update')
  WHERE NEW.receipt_intent_key IS NULL
     OR NOT EXISTS (
       SELECT 1 FROM catalog_receipts r
       WHERE r.intent_key = NEW.receipt_intent_key
         AND r.stable_id = NEW.stable_id
     );
END;

CREATE TABLE IF NOT EXISTS catalog_changes (
  id INTEGER PRIMARY KEY AUTOINCREMENT,
  stable_id TEXT NOT NULL,
  action TEXT NOT NULL CHECK (action IN ('published', 'updated', 'withdrawn', 'expired')),
  at TEXT NOT NULL,
  catalog_version INTEGER NOT NULL,
  receipt_intent_key TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_catalog_changes_ver_at
  ON catalog_changes (catalog_version DESC, at DESC);

CREATE TABLE IF NOT EXISTS catalog_meta (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  catalog_version INTEGER NOT NULL DEFAULT 0,
  pipeline_status TEXT NOT NULL DEFAULT 'ok' CHECK (pipeline_status IN ('ok', 'stale', 'paused', 'degraded')),
  paused INTEGER NOT NULL DEFAULT 0,
  last_success_at TEXT,
  last_attempt_at TEXT,
  generated_at TEXT,
  counts_json TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS catalog_snapshot (
  id INTEGER PRIMARY KEY CHECK (id = 1),
  catalog_version INTEGER NOT NULL DEFAULT 0,
  snapshot_json TEXT NOT NULL,
  snapshot_sha256 TEXT NOT NULL,
  updated_at TEXT NOT NULL
);
