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
