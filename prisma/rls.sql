-- Run after the first Prisma migration, as the table owner.
-- Create role aqderi_app separately with LOGIN, NOSUPERUSER, NOBYPASSRLS.
GRANT USAGE ON SCHEMA public TO aqderi_app;

DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['User','OrgUnit','Role','RoleAssignment','AuditLog','Session'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant ON %I
      USING ("institutionId" = current_setting(''app.institution_id'', true))
      WITH CHECK ("institutionId" = current_setting(''app.institution_id'', true))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO aqderi_app', t);
  END LOOP;
END $$;

REVOKE UPDATE, DELETE ON "AuditLog" FROM aqderi_app;

ALTER TABLE "Institution" ENABLE ROW LEVEL SECURITY;
CREATE POLICY own ON "Institution"
  USING (id = current_setting('app.institution_id', true));
GRANT SELECT ON "Institution" TO aqderi_app;

ALTER TABLE "OrgUnit" ADD FOREIGN KEY ("institutionId", "parentId")
  REFERENCES "OrgUnit" ("institutionId", id);
ALTER TABLE "RoleAssignment" ADD FOREIGN KEY ("institutionId", "orgUnitId")
  REFERENCES "OrgUnit" ("institutionId", id);
