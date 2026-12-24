CREATE TABLE "users" ("id" TEXT PRIMARY KEY);
CREATE TABLE "roles" ("id" TEXT PRIMARY KEY);
CREATE TABLE "user_roles" (
  "user_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "role_id" TEXT NOT NULL REFERENCES "roles"("id") ON DELETE RESTRICT,
  PRIMARY KEY ("user_id", "role_id")
);
CREATE INDEX "user_roles_role_id_idx" ON "user_roles"("role_id");
CREATE TABLE "moderation_audit" (
  "id" TEXT PRIMARY KEY,
  "actor_id" TEXT NOT NULL REFERENCES "users"("id") ON DELETE RESTRICT,
  "target_id" TEXT NOT NULL,
  "action" TEXT NOT NULL,
  "action_timestamp" TIMESTAMP(3) NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX "moderation_audit_actor_id_idx" ON "moderation_audit"("actor_id");
CREATE INDEX "moderation_audit_target_id_action_timestamp_idx" ON "moderation_audit"("target_id", "action_timestamp");
CREATE FUNCTION bonus_reject_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
BEGIN RAISE EXCEPTION 'moderation_audit is append-only'; END;
$$;
CREATE TRIGGER bonus_audit_no_update_delete BEFORE UPDATE OR DELETE ON "moderation_audit"
FOR EACH ROW EXECUTE FUNCTION bonus_reject_ledger_mutation();
CREATE TRIGGER bonus_audit_no_truncate BEFORE TRUNCATE ON "moderation_audit"
FOR EACH STATEMENT EXECUTE FUNCTION bonus_reject_ledger_mutation();
-- Connect the application with a non-owner role. Owners/superusers can alter any trigger.
REVOKE UPDATE, DELETE, TRUNCATE ON "moderation_audit" FROM PUBLIC;
