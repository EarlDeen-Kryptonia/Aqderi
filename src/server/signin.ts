// Registering an institution, signing in and out, and setting up MFA.
import { randomBytes } from "node:crypto";
import { z } from "zod";
import { hashPassword, verifyPassword, newSessionToken, hashToken, verifyTotp } from "./auth.ts";
import { seal, open, base32 } from "./mfa.ts";
import { kindOf } from "./accounts.ts";
import { json, withTenant, type Ctx, type Db } from "./http.ts";
import { email, optional, parse, password, required } from "./input.ts";
import { session, sessionCookie } from "./session.ts";

const TYPES = ["UNIVERSITY", "POLYTECHNIC", "COLLEGE_OF_EDUCATION", "MONOTECHNIC", "OTHER"] as const;
let dummy: Promise<string> | undefined;

export async function register(db: Db, body: unknown) {
  const b = parse({
    slug: required(40).toLowerCase().regex(/^[a-z0-9-]{3,40}$/), name: required(200), adminName: required(200),
    type: z.enum(TYPES), email, password,
  }, body, "Check all fields. Passwords need 12 to 128 characters.");
  try {
    await db.query("SELECT register_institution($1,$2,$3,$4,$5,$6)",
      [b.slug, b.name, b.type, b.email, b.adminName, await hashPassword(b.password)]);
  } catch (e: any) {
    if (e.code === "23505") return json(409, { error: "That short name is taken." });
    throw e;
  }
  return json(201, { status: "PENDING" });
}

// Accepts each TOTP time step once. Longer input is treated as a recovery code.
async function useCode(db: Db, userId: string, sealed: string, code: string, key: string) {
  const given = code.trim().toLowerCase();
  if (given.length > 6) return (await db.query(
    'DELETE FROM "RecoveryCode" WHERE "codeHash"=$1 AND "userId"=$2 RETURNING "userId"', [hashToken(given), userId])).rows.length === 1;
  const step = verifyTotp(open(sealed, key), code);
  return step !== null && (await db.query(
    'UPDATE "User" SET "mfaStep"=$1 WHERE id=$2 AND ("mfaStep" IS NULL OR "mfaStep"<$1) RETURNING id',
    [step, userId])).rows.length === 1;
}

export async function login(db: Db, body: unknown, ctx: Ctx) {
  const fail = () => json(401, { error: "Sign-in failed. Check the short name, email, password and code. A new institution must be approved first." });
  const b = parse({
    slug: optional(40), email: optional(200), code: optional(40),
    password: z.string().max(128).refine((s) => s.trim() !== ""),
  }, body, "Sign-in failed.", 401);
  const id = (await db.query("SELECT resolve_institution($1) AS id", [b.slug])).rows[0].id;
  const user = id && (await withTenant(db, id, async () => (await db.query(
    'SELECT id, "passwordHash", "mfaSecretEnc", "mfaStep" FROM "User" WHERE email = $1 AND active', [b.email.toLowerCase()])).rows[0]));
  // Always verify something, so timing does not reveal which accounts exist.
  const ok = await verifyPassword(b.password, user?.passwordHash ?? (await (dummy ??= hashPassword("not-a-real-password"))));
  if (!user || !ok) return fail();
  const off = ctx.requireMfa === false; // Trial switch: see wrangler.jsonc.
  const enrolled = user.mfaStep !== null;
  // MFA is required for staff. Students sign in with a password.
  const student = (await withTenant(db, id, () => kindOf(db, user.id))) === "student";
  if (!off && enrolled && !(await withTenant(db, id, () => useCode(db, user.id, user.mfaSecretEnc, b.code, ctx.mfaKey))))
    return fail();
  const { token, tokenHash } = newSessionToken();
  await withTenant(db, id, async () => {
    await db.query(`INSERT INTO "Session" VALUES ($1,$2,$3, now() at time zone 'utc' + interval '8 hours', $4)`,
      [tokenHash, id, user.id, enrolled || student || off]);
    await db.query(`INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId")
      VALUES (gen_random_uuid()::text,$1,$2,$3,'User',$2)`, [id, user.id, enrolled ? "auth.login" : "auth.password"]);
  });
  return json(200, { ok: true, mfaSetupRequired: !enrolled && !student && !off }, {
    "Set-Cookie": sessionCookie(`${id}.${token}`, 28800),
  });
}

export async function logout(db: Db, req: Request) {
  const s = await session(db, req);
  if (s) await withTenant(db, s.institutionId, async () => { await db.query('DELETE FROM "Session" WHERE "tokenHash"=$1', [s.hash]); });
  return json(200, { ok: true }, { "Set-Cookie": sessionCookie("", 0) });
}

export async function mfa(db: Db, req: Request, step: "setup" | "confirm", body: unknown, ctx: Ctx) {
  const s = await session(db, req);
  // Only an account without confirmed MFA may enrol.
  if (!s || s.user.mfaStep !== null) return json(401, { error: "Sign in again." });
  return withTenant(db, s.institutionId, async () => {
    if (step === "setup") {
      const secret = randomBytes(20);
      await db.query('UPDATE "User" SET "mfaSecretEnc"=$1 WHERE id=$2', [seal(secret, ctx.mfaKey), s.user.id]);
      const key = base32(secret);
      return json(200, { key, uri: `otpauth://totp/Aqderi:${encodeURIComponent(s.user.email)}?secret=${key}&issuer=Aqderi` });
    }
    const { code } = parse({ code: optional(40) }, body, "Wrong code.", 401);
    if (!s.user.mfaSecretEnc || !(await useCode(db, s.user.id, s.user.mfaSecretEnc, code, ctx.mfaKey)))
      return json(401, { error: "Wrong code." });
    await db.query('DELETE FROM "Session" WHERE "userId"=$1 AND "tokenHash"<>$2', [s.user.id, s.hash]);
    await db.query('UPDATE "Session" SET mfa=true WHERE "tokenHash"=$1', [s.hash]);
    const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(8).toString("hex"));
    for (const c of recoveryCodes)
      await db.query('INSERT INTO "RecoveryCode" VALUES ($1,$2,$3)', [hashToken(c), s.institutionId, s.user.id]);
    return json(200, { recoveryCodes });
  });
}
