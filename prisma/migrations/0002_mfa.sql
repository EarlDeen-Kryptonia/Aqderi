ALTER TABLE "User" ADD "mfaStep" integer; -- null until MFA is confirmed
ALTER TABLE "Session" ADD mfa boolean NOT NULL DEFAULT false;
ALTER TABLE "PlatformAdmin" ADD "mfaStep" integer;
GRANT SELECT, UPDATE ("mfaStep") ON "PlatformAdmin" TO aqderi_platform;

CREATE FUNCTION approve_institution(p_slug text, p_actor text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path = public, pg_temp AS $$
DECLARE i text;
BEGIN
  UPDATE "Institution" SET status='ACTIVE' WHERE slug=p_slug AND status='PENDING' RETURNING id INTO i;
  IF i IS NULL THEN RETURN false; END IF;
  PERFORM set_config('app.institution_id', i, true);
  INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId")
    VALUES (gen_random_uuid()::text,i,p_actor,'institution.approve','Institution',i);
  PERFORM set_config('app.institution_id', '', true);
  RETURN true;
END $$;
REVOKE ALL ON FUNCTION approve_institution FROM PUBLIC;
GRANT EXECUTE ON FUNCTION approve_institution TO aqderi_platform;
