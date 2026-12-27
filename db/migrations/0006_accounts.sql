ALTER TABLE "Student" ADD "userId" text UNIQUE, ADD UNIQUE ("institutionId",id),
  ADD FOREIGN KEY ("institutionId","userId") REFERENCES "User"("institutionId",id);
ALTER TABLE "Lecturer" ADD "userId" text UNIQUE,
  ADD FOREIGN KEY ("institutionId","userId") REFERENCES "User"("institutionId",id);
CREATE TABLE "Activation" (
  "codeHash" text PRIMARY KEY, "institutionId" text NOT NULL REFERENCES "Institution"(id),
  kind text NOT NULL CHECK (kind IN ('student','lecturer')), "personId" text NOT NULL,
  "expiresAt" timestamptz NOT NULL, UNIQUE (kind,"personId")
);
CREATE TABLE "Registration" (
  "institutionId" text NOT NULL, "termId" text NOT NULL, "courseId" text NOT NULL, "studentId" text NOT NULL,
  PRIMARY KEY ("termId","courseId","studentId"),
  FOREIGN KEY ("institutionId","termId") REFERENCES "Term"("institutionId",id),
  FOREIGN KEY ("institutionId","courseId") REFERENCES "Course"("institutionId",id),
  FOREIGN KEY ("institutionId","studentId") REFERENCES "Student"("institutionId",id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Activation','Registration'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant ON %I
      USING ("institutionId" = current_setting(''app.institution_id'', true))
      WITH CHECK ("institutionId" = current_setting(''app.institution_id'', true))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO aqderi_app', t);
  END LOOP;
END $$;
