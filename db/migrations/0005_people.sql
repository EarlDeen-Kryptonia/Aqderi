ALTER TABLE "Programme" ADD UNIQUE ("institutionId",id);
CREATE TABLE "Student" (
  id text PRIMARY KEY DEFAULT gen_random_uuid()::text, "institutionId" text NOT NULL, "programmeId" text NOT NULL,
  "matricNo" text NOT NULL, "admissionNo" text, "fullName" text NOT NULL, email text, phone text,
  level text NOT NULL, "admissionYear" int NOT NULL,
  status text NOT NULL DEFAULT 'ACTIVE' CHECK (status IN ('ACTIVE','DEFERRED','SUSPENDED','WITHDRAWN','GRADUATED')),
  UNIQUE ("institutionId","matricNo"),
  FOREIGN KEY ("institutionId","programmeId") REFERENCES "Programme"("institutionId",id)
);
CREATE TABLE "Lecturer" (
  id text PRIMARY KEY, "institutionId" text NOT NULL, "orgUnitId" text NOT NULL,
  "staffNo" text NOT NULL, "fullName" text NOT NULL, email text,
  UNIQUE ("institutionId","staffNo"), UNIQUE ("institutionId",id),
  FOREIGN KEY ("institutionId","orgUnitId") REFERENCES "OrgUnit"("institutionId",id)
);
CREATE TABLE "Allocation" ( -- several lecturers per course means team teaching
  "institutionId" text NOT NULL, "termId" text NOT NULL, "courseId" text NOT NULL, "lecturerId" text NOT NULL,
  PRIMARY KEY ("termId","courseId","lecturerId"),
  FOREIGN KEY ("institutionId","termId") REFERENCES "Term"("institutionId",id),
  FOREIGN KEY ("institutionId","courseId") REFERENCES "Course"("institutionId",id),
  FOREIGN KEY ("institutionId","lecturerId") REFERENCES "Lecturer"("institutionId",id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['Student','Lecturer','Allocation'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant ON %I
      USING ("institutionId" = current_setting(''app.institution_id'', true))
      WITH CHECK ("institutionId" = current_setting(''app.institution_id'', true))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE, DELETE ON %I TO aqderi_app', t);
  END LOOP;
END $$;
