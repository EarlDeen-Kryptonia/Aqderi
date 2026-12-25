CREATE TABLE "RecoveryCode" (
  "codeHash" text PRIMARY KEY, "institutionId" text NOT NULL, "userId" text NOT NULL,
  FOREIGN KEY ("institutionId","userId") REFERENCES "User"("institutionId",id)
);
CREATE TABLE "Programme" (
  id text PRIMARY KEY, "institutionId" text NOT NULL, "orgUnitId" text NOT NULL,
  name text NOT NULL, code text NOT NULL, qualification text NOT NULL,
  levels text[] NOT NULL, -- e.g. {100,200,300,400} or {"ND I","ND II"}
  UNIQUE ("institutionId",code),
  FOREIGN KEY ("institutionId","orgUnitId") REFERENCES "OrgUnit"("institutionId",id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['RecoveryCode','Programme'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant ON %I
      USING ("institutionId" = current_setting(''app.institution_id'', true))
      WITH CHECK ("institutionId" = current_setting(''app.institution_id'', true))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO aqderi_app', t);
  END LOOP;
END $$;
