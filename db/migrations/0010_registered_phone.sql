-- The phone a student marks from. A hash of a random id kept by the browser, not anything about the hardware.
-- One phone belongs to one student.
ALTER TABLE "Student" ADD COLUMN "deviceHash" text;
CREATE UNIQUE INDEX ON "Student"("institutionId","deviceHash");
