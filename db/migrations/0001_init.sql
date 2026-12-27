CREATE TYPE "InstitutionType" AS ENUM ('UNIVERSITY','POLYTECHNIC','COLLEGE_OF_EDUCATION','MONOTECHNIC','OTHER');
CREATE TYPE "InstitutionStatus" AS ENUM ('PENDING','ACTIVE','SUSPENDED','REJECTED');
CREATE TYPE "UnitType" AS ENUM ('CAMPUS','FACULTY','SCHOOL','DEPARTMENT');
CREATE TABLE "Institution" (
  "id" text PRIMARY KEY,
  "slug" text NOT NULL UNIQUE,
  "name" text NOT NULL,
  "type" "InstitutionType" NOT NULL,
  "status" "InstitutionStatus" NOT NULL DEFAULT 'PENDING',
  "settings" jsonb NOT NULL DEFAULT '{}',
  "createdAt" timestamp(3) NOT NULL DEFAULT now()
);
CREATE TABLE "PlatformAdmin" (
  "id" text PRIMARY KEY,
  "email" text NOT NULL UNIQUE,
  "passwordHash" text NOT NULL,
  "mfaSecretEnc" text NOT NULL
);
CREATE TABLE "User" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "email" text NOT NULL,
  "name" text NOT NULL,
  "passwordHash" text NOT NULL,
  "mfaSecretEnc" text,
  "active" boolean NOT NULL DEFAULT true,
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  UNIQUE("institutionId",email),
  UNIQUE("institutionId",id)
);
CREATE TABLE "OrgUnit" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "parentId" text,
  "type" "UnitType" NOT NULL,
  "name" text NOT NULL,
  "code" text NOT NULL,
  "path" text NOT NULL,
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  UNIQUE("institutionId",code),
  UNIQUE("institutionId",id)
);
CREATE TABLE "Role" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "name" text NOT NULL,
  "permissions" text[],
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  UNIQUE("institutionId",name),
  UNIQUE("institutionId",id)
);
CREATE TABLE "RoleAssignment" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "userId" text NOT NULL,
  "roleId" text NOT NULL,
  "orgUnitId" text,
  "offeringId" text,
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  FOREIGN KEY ("institutionId","userId") REFERENCES "User"("institutionId",id),
  FOREIGN KEY ("institutionId","roleId") REFERENCES "Role"("institutionId",id)
);
CREATE TABLE "AuditLog" (
  "id" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "actorId" text NOT NULL,
  "action" text NOT NULL,
  "entity" text NOT NULL,
  "entityId" text NOT NULL,
  "before" jsonb,
  "after" jsonb,
  "reason" text,
  "ip" text,
  "createdAt" timestamp(3) NOT NULL DEFAULT now(),
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id)
);
CREATE TABLE "Session" (
  "tokenHash" text PRIMARY KEY,
  "institutionId" text NOT NULL,
  "userId" text NOT NULL,
  "expiresAt" timestamp(3) NOT NULL,
  FOREIGN KEY ("institutionId") REFERENCES "Institution"(id),
  FOREIGN KEY ("institutionId","userId") REFERENCES "User"("institutionId",id)
);
CREATE INDEX ON "OrgUnit" ("institutionId",path);
CREATE INDEX ON "RoleAssignment" ("institutionId","userId");
CREATE INDEX ON "AuditLog" ("institutionId","createdAt");
CREATE INDEX ON "Session" ("institutionId","userId");

-- Row-level security and onboarding, run as the table owner.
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
CREATE FUNCTION register_institution(p_slug text, p_name text, p_type "InstitutionType",
  p_email text, p_admin text, p_hash text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i text := gen_random_uuid()::text; u text := gen_random_uuid()::text; r text := gen_random_uuid()::text;
BEGIN
  INSERT INTO "Institution"(id, slug, name, type) VALUES (i, p_slug, p_name, p_type);
  PERFORM set_config('app.institution_id', i, true);
  INSERT INTO "User"(id,"institutionId",email,name,"passwordHash") VALUES (u,i,lower(p_email),p_admin,p_hash);
  INSERT INTO "Role"(id,"institutionId",name,permissions) VALUES (r,i,'Institution Admin',
    ARRAY['structure.manage','users.manage','policy.manage','audit.read']);
  INSERT INTO "RoleAssignment"(id,"institutionId","userId","roleId") VALUES (gen_random_uuid()::text,i,u,r);
  INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId")
    VALUES (gen_random_uuid()::text,i,u,'institution.register','Institution',i);
  PERFORM set_config('app.institution_id', '', true);
  RETURN i;
END $$;

CREATE FUNCTION resolve_institution(p_slug text) RETURNS text
LANGUAGE sql SECURITY DEFINER SET search_path = public, pg_temp AS
$$ SELECT id FROM "Institution" WHERE slug = p_slug AND status = 'ACTIVE' $$;

REVOKE ALL ON FUNCTION register_institution, resolve_institution FROM PUBLIC;
GRANT EXECUTE ON FUNCTION register_institution, resolve_institution TO aqderi_app;

-- Platform staff see and approve institutions, never tenant rows.
GRANT USAGE ON SCHEMA public TO aqderi_platform;
GRANT SELECT, UPDATE (status) ON "Institution" TO aqderi_platform;
CREATE POLICY platform ON "Institution" TO aqderi_platform USING (true);
