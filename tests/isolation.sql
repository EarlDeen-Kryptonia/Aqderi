\set ON_ERROR_STOP on
SET ROLE aqderi_app;
SELECT register_institution('alpha','Alpha University','UNIVERSITY','a@alpha.test','A','x') AS a \gset
SELECT register_institution('beta','Beta Polytechnic','POLYTECHNIC','b@beta.test','B','x') AS b \gset
SELECT set_config('test.b', :'b', false);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM "User") = 0, 'no context must see nothing';
  ASSERT resolve_institution('alpha') IS NULL, 'pending institution must not resolve';
END $$;
SELECT set_config('app.institution_id', :'a', false);
DO $$ DECLARE n int; BEGIN
  ASSERT (SELECT count(*) FROM "User") = 1, 'sees only own users';
  ASSERT (SELECT count(*) FROM "Institution") = 1, 'sees only own institution';
  UPDATE "User" SET name='hacked' WHERE "institutionId"=current_setting('test.b');
  GET DIAGNOSTICS n = ROW_COUNT; ASSERT n = 0, 'cross-tenant update';
  BEGIN
    INSERT INTO "Role"(id,"institutionId",name) VALUES ('z',current_setting('test.b'),'evil');
    RAISE 'cross-tenant insert allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    DELETE FROM "AuditLog"; RAISE 'audit delete allowed';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE; SET ROLE aqderi_platform;
UPDATE "Institution" SET status='ACTIVE' WHERE slug='alpha';
DO $$ BEGIN
  BEGIN PERFORM 1 FROM "User"; RAISE 'platform read tenant rows';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $$;
RESET ROLE; SET ROLE aqderi_app;
DO $$ BEGIN ASSERT resolve_institution('alpha') IS NOT NULL, 'approved must resolve'; END $$;
\echo ISOLATION TESTS PASSED
SELECT resolve_institution('alpha') AS a \gset
SELECT set_config('app.institution_id', :'a', false);
INSERT INTO "OrgUnit"(id,"institutionId",type,name,code,path) VALUES ('u1', :'a','SCHOOL','S','S','/u1/');
INSERT INTO "Programme" VALUES ('p1', :'a','u1','P','P','ND','{ND I}');
SELECT set_config('app.institution_id', current_setting('test.b'), false);
DO $$ BEGIN
  ASSERT (SELECT count(*) FROM "Programme") = 0, 'programme leaked across tenants';
  BEGIN
    INSERT INTO "Programme" VALUES ('p2', current_setting('test.b'),'u1','Q','Q','ND','{ND I}');
    RAISE 'cross-tenant unit reference allowed';
  EXCEPTION WHEN foreign_key_violation THEN NULL; END;
END $$;
\echo STRUCTURE ISOLATION PASSED
RESET ROLE;
DO $$ BEGIN
  ASSERT NOT has_table_privilege('anon','public."PlatformAdmin"','SELECT'), 'anon can read admins';
  ASSERT NOT has_function_privilege('anon','approve_institution(text,text)','EXECUTE'), 'anon can approve';
  ASSERT (SELECT count(*) FROM pg_class c WHERE c.relnamespace='public'::regnamespace AND c.relkind='r'
    AND has_table_privilege('anon', c.oid, 'SELECT')) = 0, 'anon can read a table';
END $$;
\echo PUBLIC API LOCKDOWN PASSED
