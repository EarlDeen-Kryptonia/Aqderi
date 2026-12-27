CREATE TABLE "AcademicSession" (
  id text PRIMARY KEY, "institutionId" text NOT NULL REFERENCES "Institution"(id),
  name text NOT NULL, "startsOn" date NOT NULL, "endsOn" date NOT NULL CHECK ("endsOn" > "startsOn"),
  UNIQUE ("institutionId",name), UNIQUE ("institutionId",id)
);
CREATE TABLE "Term" (
  id text PRIMARY KEY, "institutionId" text NOT NULL, "sessionId" text NOT NULL,
  name text NOT NULL, "startsOn" date NOT NULL, "endsOn" date NOT NULL CHECK ("endsOn" > "startsOn"),
  UNIQUE ("sessionId",name), UNIQUE ("institutionId",id),
  FOREIGN KEY ("institutionId","sessionId") REFERENCES "AcademicSession"("institutionId",id)
);
CREATE TABLE "Course" (
  id text PRIMARY KEY, "institutionId" text NOT NULL, "orgUnitId" text NOT NULL,
  code text NOT NULL, title text NOT NULL, units int NOT NULL CHECK (units BETWEEN 0 AND 30),
  level text NOT NULL, category text NOT NULL CHECK (category IN ('CORE','ELECTIVE','GENERAL')),
  kind text NOT NULL CHECK (kind IN ('LECTURE','PRACTICAL','TUTORIAL','SEMINAR','WORKSHOP')),
  UNIQUE ("institutionId",code), UNIQUE ("institutionId",id),
  FOREIGN KEY ("institutionId","orgUnitId") REFERENCES "OrgUnit"("institutionId",id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['AcademicSession','Term','Course'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant ON %I
      USING ("institutionId" = current_setting(''app.institution_id'', true))
      WITH CHECK ("institutionId" = current_setting(''app.institution_id'', true))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO aqderi_app', t);
  END LOOP;
END $$;
