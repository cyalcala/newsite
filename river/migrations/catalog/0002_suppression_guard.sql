CREATE TRIGGER IF NOT EXISTS trg_catalog_resources_no_resurrect_insert
BEFORE INSERT ON catalog_resources
BEGIN
  SELECT RAISE(ABORT, 'suppressed resource cannot be reactivated')
  WHERE NEW.status = 'active'
    AND EXISTS (
      SELECT 1 FROM catalog_suppressions s
      WHERE s.stable_id = NEW.stable_id
    );
END;

CREATE TRIGGER IF NOT EXISTS trg_catalog_resources_no_resurrect_update
BEFORE UPDATE ON catalog_resources
BEGIN
  SELECT RAISE(ABORT, 'suppressed resource cannot be reactivated')
  WHERE NEW.status = 'active'
    AND EXISTS (
      SELECT 1 FROM catalog_suppressions s
      WHERE s.stable_id = NEW.stable_id
    );
END;
