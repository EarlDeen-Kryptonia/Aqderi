-- Where the lecturer was when attendance opened. Cleared when the class ends.
-- Students' coordinates are checked once and never stored.
ALTER TABLE "ClassSession"
  ADD COLUMN lat double precision,
  ADD COLUMN lng double precision,
  ADD COLUMN accuracy double precision;
