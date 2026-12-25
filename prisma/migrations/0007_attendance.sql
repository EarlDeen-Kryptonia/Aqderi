CREATE TABLE "ClassSession" (
  id text PRIMARY KEY, "institutionId" text NOT NULL, "termId" text NOT NULL, "courseId" text NOT NULL,
  "lecturerId" text NOT NULL, secret text NOT NULL, "startedAt" timestamptz NOT NULL DEFAULT now(),
  "closesAt" timestamptz NOT NULL, "endedAt" timestamptz, UNIQUE ("institutionId",id),
  FOREIGN KEY ("termId","courseId","lecturerId") REFERENCES "Allocation"
);
CREATE UNIQUE INDEX ON "ClassSession" ("termId","courseId") WHERE "endedAt" IS NULL;
CREATE TABLE "Attendance" (
  "institutionId" text NOT NULL, "sessionId" text NOT NULL, "studentId" text NOT NULL,
  status text NOT NULL CHECK (status IN ('PRESENT','LATE','ABSENT','EXCUSED')),
  state text NOT NULL CHECK (state IN ('CONFIRMED','PENDING','DISPUTED')),
  method text NOT NULL, "deviceHash" text, "markedAt" timestamptz NOT NULL DEFAULT now(),
  PRIMARY KEY ("sessionId","studentId"),
  FOREIGN KEY ("institutionId","sessionId") REFERENCES "ClassSession"("institutionId",id),
  FOREIGN KEY ("institutionId","studentId") REFERENCES "Student"("institutionId",id)
);
CREATE TABLE "VerificationEvent" (
  id bigserial PRIMARY KEY, "institutionId" text NOT NULL, "sessionId" text NOT NULL, "studentId" text NOT NULL,
  type text NOT NULL, at timestamptz NOT NULL DEFAULT now(),
  FOREIGN KEY ("institutionId","sessionId") REFERENCES "ClassSession"("institutionId",id)
);
DO $$
DECLARE t text;
BEGIN
  FOREACH t IN ARRAY ARRAY['ClassSession','Attendance','VerificationEvent'] LOOP
    EXECUTE format('ALTER TABLE %I ENABLE ROW LEVEL SECURITY', t);
    EXECUTE format('ALTER TABLE %I FORCE ROW LEVEL SECURITY', t);
    EXECUTE format('CREATE POLICY tenant ON %I
      USING ("institutionId" = current_setting(''app.institution_id'', true))
      WITH CHECK ("institutionId" = current_setting(''app.institution_id'', true))', t);
    EXECUTE format('GRANT SELECT, INSERT, UPDATE ON %I TO aqderi_app', t);
  END LOOP;
END $$;
REVOKE UPDATE ON "VerificationEvent" FROM aqderi_app;
GRANT USAGE ON SEQUENCE "VerificationEvent_id_seq" TO aqderi_app;
