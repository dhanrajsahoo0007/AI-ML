-- Governance review A3: audit_log is kept 13 months (privacy page §6). app_rw may only append to audit_log
-- (sql/roles.sql), so the daily retention job (features/jobs/retention.ts) deletes old rows through this function,
-- which runs as its owner (the migrator) and can only ever delete rows older than 13 months by the database clock.
CREATE OR REPLACE FUNCTION "public"."prune_audit_log"() RETURNS integer
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
  deleted integer;
BEGIN
  DELETE FROM "public"."audit_log" WHERE "at" < now() - interval '13 months';
  GET DIAGNOSTICS deleted = ROW_COUNT;
  RETURN deleted;
END
$$;
--> statement-breakpoint
REVOKE ALL ON FUNCTION "public"."prune_audit_log"() FROM PUBLIC;
--> statement-breakpoint
DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'app_rw') THEN
    GRANT EXECUTE ON FUNCTION "public"."prune_audit_log"() TO app_rw;
  END IF;
END
$$;
