-- Append-only enforcement for accountability ledgers.
-- The application never updates or deletes these rows; the database refuses
-- to as well. Rows are still removed by cascade when an entire organization
-- (or task) is deleted, which happens through the parent row, so we allow
-- DELETE only when invoked as part of a cascade from the parent table.

CREATE OR REPLACE FUNCTION taskflow_reject_mutation() RETURNS trigger AS $$
BEGIN
  RAISE EXCEPTION 'Table % is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

CREATE OR REPLACE FUNCTION taskflow_reject_direct_delete() RETURNS trigger AS $$
BEGIN
  -- pg_trigger_depth() > 1 means we are inside a cascading action fired by
  -- a delete of the parent organization/task row.
  IF pg_trigger_depth() > 1 THEN
    RETURN OLD;
  END IF;
  RAISE EXCEPTION 'Table % is append-only', TG_TABLE_NAME USING ERRCODE = '42501';
END;
$$ LANGUAGE plpgsql;

CREATE TRIGGER audit_log_no_update BEFORE UPDATE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION taskflow_reject_mutation();
CREATE TRIGGER audit_log_no_delete BEFORE DELETE ON "AuditLog"
  FOR EACH ROW EXECUTE FUNCTION taskflow_reject_direct_delete();

CREATE TRIGGER task_history_no_update BEFORE UPDATE ON "TaskHistory"
  FOR EACH ROW EXECUTE FUNCTION taskflow_reject_mutation();
CREATE TRIGGER task_history_no_delete BEFORE DELETE ON "TaskHistory"
  FOR EACH ROW EXECUTE FUNCTION taskflow_reject_direct_delete();
