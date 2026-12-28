-- Supabase exposes new tables and functions to its public API roles by default. Aqderi never uses that API.
ALTER TABLE "PlatformAdmin" ENABLE ROW LEVEL SECURITY;
CREATE POLICY platform ON "PlatformAdmin" TO aqderi_platform USING (true);
DO $$
DECLARE r text; k text;
BEGIN
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = r) THEN
      FOREACH k IN ARRAY ARRAY['TABLES','SEQUENCES','FUNCTIONS'] LOOP
        EXECUTE format('REVOKE ALL ON ALL %s IN SCHEMA public FROM %I', k, r);
        EXECUTE format('ALTER DEFAULT PRIVILEGES IN SCHEMA public REVOKE ALL ON %s FROM %I', k, r);
      END LOOP;
    END IF;
  END LOOP;
END $$;
