import { randomBytes } from "node:crypto";
import { hashPassword, verifyPassword, newSessionToken, hashToken, verifyTotp } from "./auth.ts";
import { seal, open, base32 } from "./mfa.ts";
import { structure, grantsFor } from "./structure.ts";
import { attendance, type AttendKind } from "./attendance.ts";
import { manage, activate, myCourses, kindOf } from "./accounts.ts";
import { people, type PeopleKind } from "./people.ts";
import { academics, type Kind } from "./academics.ts";
import { approve } from "./platform.ts";

export type Ctx = { mfaKey: string; platformDb: Db; requireMfa?: boolean };
export type Db = { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> };

/** db must be a single connection, not a pool, so the transaction stays on it. */
async function withTenant<T>(db: Db, id: string, work: () => Promise<T>): Promise<T> {
  await db.query("BEGIN");
  try {
    await db.query("SELECT set_config('app.institution_id', $1, true)", [id]);
    const out = await work();
    await db.query("COMMIT");
    return out;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}

const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });
const TYPES = ["UNIVERSITY", "POLYTECHNIC", "COLLEGE_OF_EDUCATION", "MONOTECHNIC", "OTHER"];
const str = (v: unknown, max = 200) => (typeof v === "string" && v.length <= max ? v.trim() : "");
let dummy: Promise<string> | undefined;

async function register(db: Db, b: any) {
  const slug = str(b.slug, 40).toLowerCase(), name = str(b.name), admin = str(b.adminName);
  const email = str(b.email).toLowerCase(), password = typeof b.password === "string" ? b.password : "";
  if (!/^[a-z0-9-]{3,40}$/.test(slug) || !name || !admin || !TYPES.includes(b.type) ||
      !/^\S+@\S+\.\S+$/.test(email) || password.length < 12 || password.length > 128)
    return json(400, { error: "Check all fields. Passwords need 12 to 128 characters." });
  try {
    await db.query("SELECT register_institution($1,$2,$3,$4,$5,$6)",
      [slug, name, b.type, email, admin, await hashPassword(password)]);
  } catch (e: any) {
    if (e.code === "23505") return json(409, { error: "That short name is taken." });
    throw e;
  }
  return json(201, { status: "PENDING" });
}

// Accepts each TOTP time step once.
async function useCode(db: Db, userId: string, sealed: string, code: unknown, key: string) {
  const given = String(code).trim().toLowerCase();
  if (given.length > 6) return (await db.query(
    'DELETE FROM "RecoveryCode" WHERE "codeHash"=$1 AND "userId"=$2 RETURNING "userId"', [hashToken(given), userId])).rows.length === 1;
  const step = verifyTotp(open(sealed, key), String(code));
  return step !== null && (await db.query(
    'UPDATE "User" SET "mfaStep"=$1 WHERE id=$2 AND ("mfaStep" IS NULL OR "mfaStep"<$1) RETURNING id',
    [step, userId])).rows.length === 1;
}

async function login(db: Db, b: any, ctx: Ctx) {
  const fail = () => json(401, { error: "Sign-in failed." });
  const password = str(b.password, 128) && (b.password as string);
  if (!password) return fail();
  const id = (await db.query("SELECT resolve_institution($1) AS id", [str(b.slug, 40)])).rows[0].id;
  const user = id && (await withTenant(db, id, async () => (await db.query(
    'SELECT id, "passwordHash", "mfaSecretEnc", "mfaStep" FROM "User" WHERE email = $1 AND active', [str(b.email).toLowerCase()])).rows[0]));
  // Always verify something, so timing does not reveal which accounts exist.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await (dummy ??= hashPassword("not-a-real-password"))));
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
    "Set-Cookie": `__Host-session=${id}.${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`,
  });
}

async function session(db: Db, req: Request) {
  const m = /(?:^|; )__Host-session=([\w-]+)\.([\w-]+)/.exec(req.headers.get("Cookie") ?? "");
  if (!m) return null;
  const hash = hashToken(m[2]);
  const user = await withTenant(db, m[1], async () => (await db.query(
    `SELECT u.id, u.name, u.email, u."mfaSecretEnc", u."mfaStep", s.mfa FROM "Session" s JOIN "User" u ON u.id = s."userId"
     WHERE s."tokenHash" = $1 AND s."expiresAt" > now() at time zone 'utc' AND u.active`, [hash])).rows[0]);
  return user ? { institutionId: m[1], hash, user } : null;
}

async function mfa(db: Db, req: Request, path: string, b: any, ctx: Ctx) {
  const s = await session(db, req);
  // Only an account without confirmed MFA may enrol.
  if (!s || s.user.mfaStep !== null) return json(401, { error: "Sign in again." });
  return withTenant(db, s.institutionId, async () => {
    if (path === "/api/mfa/setup") {
      const secret = randomBytes(20);
      await db.query('UPDATE "User" SET "mfaSecretEnc"=$1 WHERE id=$2', [seal(secret, ctx.mfaKey), s.user.id]);
      const key = base32(secret);
      return json(200, { key, uri: `otpauth://totp/Aqderi:${encodeURIComponent(s.user.email)}?secret=${key}&issuer=Aqderi` });
    }
    if (!s.user.mfaSecretEnc || !(await useCode(db, s.user.id, s.user.mfaSecretEnc, b.code, ctx.mfaKey)))
      return json(401, { error: "Wrong code." });
    await db.query('DELETE FROM "Session" WHERE "userId"=$1 AND "tokenHash"<>$2', [s.user.id, s.hash]);
    await db.query('UPDATE "Session" SET mfa=true WHERE "tokenHash"=$1', [s.hash]);
    const recoveryCodes = Array.from({ length: 8 }, () => randomBytes(8).toString("hex"));
    for (const c of recoveryCodes)
      await db.query('INSERT INTO "RecoveryCode" VALUES ($1,$2,$3)', [hashToken(c), s.institutionId, s.user.id]);
    return json(200, { recoveryCodes });
  });
}

async function academic(db: Db, req: Request, kind: "list" | "units" | "programmes" | Kind, b: any) {
  const s = await session(db, req);
  if (!s?.user.mfa) return json(401, { error: "Not signed in." });
  try {
    return json(...(await withTenant(db, s.institutionId, async () =>
      kind === "list" || kind === "units" || kind === "programmes"
        ? structure(db, s.institutionId, s.user.id, kind, b)
        : academics(db, s.institutionId, s.user.id, await grantsFor(db, s.user.id), kind, b))));
  } catch (e: any) {
    if (e.code === "23505") return json(409, { error: "That code or name is already used." });
    throw e;
  }
}

async function directory(db: Db, req: Request, kind: PeopleKind, b: any) {
  const s = await session(db, req);
  if (!s?.user.mfa) return json(401, { error: "Not signed in." });
  try {
    return json(...(await withTenant(db, s.institutionId, async () =>
      people(db, s.institutionId, s.user.id, await grantsFor(db, s.user.id), kind, b))));
  } catch (e: any) {
    if (e.code === "23505") return json(409, { error: "That record already exists." });
    throw e;
  }
}

async function accounts(db: Db, req: Request, kind: "invite" | "register" | "mine", b: any) {
  const s = await session(db, req);
  if (!s?.user.mfa) return json(401, { error: "Not signed in." });
  return withTenant(db, s.institutionId, async () => kind === "mine"
    ? json(200, { courses: await myCourses(db, s.user.id) })
    : json(...(await manage(db, s.institutionId, s.user.id, await grantsFor(db, s.user.id), kind, b))));
}

async function join(db: Db, b: any) {
  const id = (await db.query("SELECT resolve_institution($1) AS id", [String(b.slug).slice(0, 40)])).rows[0].id;
  if (!id) return json(400, { error: "That code is wrong or has expired." });
  try {
    return json(...(await withTenant(db, id, () => activate(db, id, b))));
  } catch (e: any) {
    if (e.code === "EMAIL") return json(400, { error: "Use the email address your institution has for you." });
    if (e.code === "23505") return json(409, { error: "That email already has an account." });
    throw e;
  }
}

async function classes(db: Db, req: Request, kind: AttendKind, b: any) {
  const s = await session(db, req);
  if (!s?.user.mfa) return json(401, { error: "Not signed in." });
  return json(...(await withTenant(db, s.institutionId, () => attendance(db, s.institutionId, s.user.id, kind, b))));
}

export async function handle(req: Request, db: Db, ctx: Ctx): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname === "/api/me") {
    const s = await session(db, req);
    if (!s?.user.mfa) return json(401, { error: "Not signed in." });
    const kind = await withTenant(db, s.institutionId, () => kindOf(db, s.user.id));
    return json(200, { id: s.user.id, name: s.user.name, email: s.user.email, kind });
  }
  if (req.method === "GET" && url.pathname === "/api/structure") return academic(db, req, "list", {});
  if (req.method === "GET" && url.pathname === "/api/academics") return academic(db, req, "academics", {});
  if (req.method === "GET" && url.pathname === "/api/people") return directory(db, req, "list", { q: url.searchParams.get("q") ?? "" });
  if (req.method === "GET" && url.pathname === "/api/my-courses") return accounts(db, req, "mine", {});
  if (req.method === "GET" && url.pathname === "/api/my-attendance") return classes(db, req, "mine", {});
  const routes: Record<string, (b: any) => Promise<Response>> = {
    "/api/logout": async () => {
      const s = await session(db, req);
      if (s) await withTenant(db, s.institutionId, async () => { await db.query('DELETE FROM "Session" WHERE "tokenHash"=$1', [s.hash]); });
      return json(200, { ok: true }, { "Set-Cookie": "__Host-session=; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=0" });
    },
    "/api/sessions": (b) => academic(db, req, "sessions", b),
    "/api/terms": (b) => academic(db, req, "terms", b),
    "/api/courses": (b) => academic(db, req, "courses", b),
    "/api/students": (b) => directory(db, req, "students", b),
    "/api/students/import": (b) => directory(db, req, "import", b),
    "/api/students/status": (b) => directory(db, req, "status", b),
    "/api/lecturers": (b) => directory(db, req, "lecturers", b),
    "/api/allocations": (b) => directory(db, req, "allocations", b),
    "/api/activate": (b) => join(db, b),
    "/api/accounts/invite": (b) => accounts(db, req, "invite", b),
    "/api/registrations": (b) => accounts(db, req, "register", b),
    "/api/classes": (b) => classes(db, req, "start", b),
    "/api/classes/live": (b) => classes(db, req, "live", b),
    "/api/classes/end": (b) => classes(db, req, "end", b),
    "/api/classes/mark": (b) => classes(db, req, "mark", b),
    "/api/attend": (b) => classes(db, req, "attend", b),
    "/api/units": (b) => academic(db, req, "units", b),
    "/api/programmes": (b) => academic(db, req, "programmes", b),
    "/api/register": (b) => register(db, b),
    "/api/login": (b) => login(db, b, ctx),
    "/api/mfa/setup": (b) => mfa(db, req, url.pathname, b, ctx),
    "/api/mfa/confirm": (b) => mfa(db, req, url.pathname, b, ctx),
    "/api/platform/approve": async (b) => json(...(await approve(ctx.platformDb, b, ctx.mfaKey, ctx.requireMfa !== false))),
  };
  const route = req.method === "POST" && routes[url.pathname];
  if (!route) return json(404, { error: "Not found." });
  const origin = req.headers.get("Origin");
  if ((origin && origin !== url.origin) || !req.headers.get("Content-Type")?.startsWith("application/json"))
    return json(403, { error: "Request refused." });
  const body = await req.json().catch(() => null);
  return body && typeof body === "object" ? route(body) : json(400, { error: "Invalid JSON." });
}
