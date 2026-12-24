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
