-- M11 hardening: audit rows are append-only.
--
-- A BEFORE UPDATE OR DELETE trigger blocks mutation for every role,
-- including the table owner used by Prisma. Prisma models do not need to
-- change because INSERT/SELECT are unaffected.
--
-- Note: TRUNCATE does not fire row-level triggers and stays available to
-- the database owner for controlled test/ops resets. The application never
-- exposes TRUNCATE or DELETE/UPDATE audit operations.

CREATE OR REPLACE FUNCTION "prevent_audit_log_mutation"()
RETURNS trigger
LANGUAGE plpgsql
AS $$
BEGIN
    RAISE EXCEPTION 'audit log is append-only: % is not allowed', TG_OP
        USING ERRCODE = '55000';
END;
$$;

DROP TRIGGER IF EXISTS "AuditLog_append_only" ON "AuditLog";

CREATE TRIGGER "AuditLog_append_only"
BEFORE UPDATE OR DELETE ON "AuditLog"
FOR EACH ROW
EXECUTE FUNCTION "prevent_audit_log_mutation"();

-- Defense in depth for non-owner application roles if provisioned later.
REVOKE UPDATE, DELETE ON TABLE "AuditLog" FROM PUBLIC;
