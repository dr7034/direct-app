-- Audit history is append-only. Corrections are new events referencing the old
-- event, never edits. Retention/purge operations require a reviewed owner migration.
CREATE FUNCTION direct_reject_audit_mutation() RETURNS trigger
LANGUAGE plpgsql AS $$
BEGIN
  RAISE EXCEPTION 'Direct audit events are append-only; record a correction as a new event.' USING ERRCODE = '55000';
END;
$$;
--> statement-breakpoint
CREATE TRIGGER audit_events_immutable_rows
BEFORE UPDATE OR DELETE ON audit_events
FOR EACH ROW EXECUTE FUNCTION direct_reject_audit_mutation();
--> statement-breakpoint
CREATE TRIGGER audit_events_no_truncate
BEFORE TRUNCATE ON audit_events
FOR EACH STATEMENT EXECUTE FUNCTION direct_reject_audit_mutation();
