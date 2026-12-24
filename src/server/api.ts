import { hashPassword, verifyPassword, newSessionToken, hashToken } from "./auth.ts";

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

async function login(db: Db, b: any) {
  const fail = () => json(401, { error: "Sign-in failed." });
  const password = str(b.password, 128) && (b.password as string);
  if (!password) return fail();
  const id = (await db.query("SELECT resolve_institution($1) AS id", [str(b.slug, 40)])).rows[0].id;
  const user = id && (await withTenant(db, id, async () => (await db.query(
    'SELECT id, "passwordHash" FROM "User" WHERE email = $1 AND active', [str(b.email).toLowerCase()])).rows[0]));
  // Always verify something, so timing does not reveal which accounts exist.
  const ok = await verifyPassword(password, user?.passwordHash ?? (await (dummy ??= hashPassword("not-a-real-password"))));
  if (!user || !ok) return fail();
  const { token, tokenHash } = newSessionToken();
  await withTenant(db, id, async () => {
    await db.query(`INSERT INTO "Session" VALUES ($1,$2,$3, now() at time zone 'utc' + interval '8 hours')`, [tokenHash, id, user.id]);
    await db.query(`INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId")
      VALUES (gen_random_uuid()::text,$1,$2,'auth.login','User',$2)`, [id, user.id]);
  });
  return json(200, { ok: true }, {
    "Set-Cookie": `__Host-session=${id}.${token}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=28800`,
  });
}

async function me(db: Db, req: Request) {
  const m = /(?:^|; )__Host-session=([\w-]+)\.([\w-]+)/.exec(req.headers.get("Cookie") ?? "");
  const user = m && (await withTenant(db, m[1], async () => (await db.query(
    `SELECT u.id, u.name, u.email FROM "Session" s JOIN "User" u ON u.id = s."userId"
     WHERE s."tokenHash" = $1 AND s."expiresAt" > now() at time zone 'utc' AND u.active`, [hashToken(m[2])])).rows[0]));
  return user ? json(200, user) : json(401, { error: "Not signed in." });
}

export async function handle(req: Request, db: Db): Promise<Response> {
  const url = new URL(req.url);
  if (req.method === "GET" && url.pathname === "/api/me") return me(db, req);
  const route = req.method === "POST" && ({ "/api/register": register, "/api/login": login } as const)[url.pathname as "/api/login"];
  if (!route) return json(404, { error: "Not found." });
  const origin = req.headers.get("Origin");
  if ((origin && origin !== url.origin) || !req.headers.get("Content-Type")?.startsWith("application/json"))
    return json(403, { error: "Request refused." });
  const body = await req.json().catch(() => null);
  return body && typeof body === "object" ? route(db, body) : json(400, { error: "Invalid JSON." });
}
