// Every route, and the checks that apply to all of them. The work is in the other files.
import { structure, grantsFor } from "./structure.ts";
import { academics } from "./academics.ts";
import { people, type PeopleKind } from "./people.ts";
import { manage, activate, myCourses, kindOf } from "./accounts.ts";
import { attendance, type AttendKind } from "./attendance.ts";
import { approve } from "./platform.ts";
import { readDevice } from "./device.ts";
import { register, login, logout, mfa } from "./signin.ts";
import { HttpError, json, withTenant, type Ctx, type Db, type Reply } from "./http.ts";
import { optional, parse } from "./input.ts";
import { session } from "./session.ts";

export type { Ctx, Db };
type Incoming = { db: Db; req: Request; body: unknown; ctx: Ctx; url: URL };
type Route = (r: Incoming) => Promise<Response>;
type User = { id: string; name: string; email: string };

/** Requires a finished sign-in, and runs the work inside the institution's transaction. */
const signedIn = (work: (r: Incoming, institutionId: string, user: User) => Promise<Reply>,
  taken = "That record already exists."): Route => async (r) => {
  const s = await session(r.db, r.req);
  if (!s?.user.mfa) return json(401, { error: "Not signed in." });
  try {
    return json(...(await withTenant(r.db, s.institutionId, () => work(r, s.institutionId, s.user))));
  } catch (e: any) {
    if (e.code === "23505") return json(409, { error: taken });
    throw e;
  }
};

const inStructure = (kind: "list" | "units" | "programmes") => signedIn(
  ({ db, body }, inst, user) => structure(db, inst, user.id, kind, body), "That code or name is already used.");
const inAcademics = (kind: "academics" | "sessions" | "terms" | "courses") => signedIn(
  async ({ db, body }, inst, user) => academics(db, inst, user.id, await grantsFor(db, user.id), kind, body),
  "That code or name is already used.");
const inPeople = (kind: PeopleKind) => signedIn(async ({ db, body, url }, inst, user) =>
  people(db, inst, user.id, await grantsFor(db, user.id), kind, kind === "list" ? { q: url.searchParams.get("q") ?? "" } : body));
const inAccounts = (kind: "invite" | "register") => signedIn(
  async ({ db, body }, inst, user) => manage(db, inst, user.id, await grantsFor(db, user.id), kind, body));
const inClass = (kind: AttendKind) => signedIn(({ db, req, body }, inst, user) =>
  attendance(db, inst, user.id, kind, body, readDevice(req)));

async function join({ db, body }: Incoming) {
  const { slug } = parse({ slug: optional(40) }, body, "That code is wrong or has expired.");
  const id = (await db.query("SELECT resolve_institution($1) AS id", [slug])).rows[0].id;
  if (!id) return json(400, { error: "That code is wrong or has expired." });
  try {
    return json(...(await withTenant(db, id, () => activate(db, id, body))));
  } catch (e: any) {
    if (e.code === "23505") return json(409, { error: "That email already has an account." });
    throw e;
  }
}

const routes = new Map<string, Route>(Object.entries({
  "POST /api/register": ({ db, body }) => register(db, body),
  "POST /api/platform/approve": async ({ body, ctx }) =>
    json(...(await approve(ctx.platformDb, body, ctx.mfaKey, ctx.requireMfa !== false))),

  "POST /api/login": ({ db, body, ctx }) => login(db, body, ctx),
  "POST /api/logout": ({ db, req }) => logout(db, req),
  "POST /api/mfa/setup": ({ db, req, body, ctx }) => mfa(db, req, "setup", body, ctx),
  "POST /api/mfa/confirm": ({ db, req, body, ctx }) => mfa(db, req, "confirm", body, ctx),
  "POST /api/activate": join,
  "GET /api/me": signedIn(async ({ db }, inst, user) => {
    const school = (await db.query('SELECT name, slug FROM "Institution" WHERE id=$1', [inst])).rows[0];
    return [200, { id: user.id, name: user.name, email: user.email, kind: await kindOf(db, user.id), school }];
  }),

  "GET /api/structure": inStructure("list"),
  "POST /api/units": inStructure("units"),
  "POST /api/programmes": inStructure("programmes"),

  "GET /api/academics": inAcademics("academics"),
  "POST /api/sessions": inAcademics("sessions"),
  "POST /api/terms": inAcademics("terms"),
  "POST /api/courses": inAcademics("courses"),

  "GET /api/people": inPeople("list"),
  "POST /api/students": inPeople("students"),
  "POST /api/students/import": inPeople("import"),
  "POST /api/students/status": inPeople("status"),
  "POST /api/lecturers": inPeople("lecturers"),
  "POST /api/allocations": inPeople("allocations"),
  "POST /api/accounts/invite": inAccounts("invite"),
  "POST /api/registrations": inAccounts("register"),

  "GET /api/my-courses": signedIn(async ({ db }, _inst, user) => [200, { courses: await myCourses(db, user.id) }]),
  "GET /api/my-attendance": inClass("mine"),
  "POST /api/attend": inClass("attend"),
  "POST /api/classes": inClass("start"),
  "POST /api/classes/location": inClass("place"),
  "POST /api/classes/live": inClass("live"),
  "POST /api/classes/mark": inClass("mark"),
  "POST /api/classes/end": inClass("end"),
} satisfies Record<string, Route>));

export async function handle(req: Request, db: Db, ctx: Ctx): Promise<Response> {
  const url = new URL(req.url);
  const route = routes.get(`${req.method} ${url.pathname}`);
  if (!route) return json(404, { error: "Not found." });
  let body: unknown = {};
  if (req.method === "POST") {
    // Refuse requests sent from other websites.
    const origin = req.headers.get("Origin");
    if ((origin && origin !== url.origin) || !req.headers.get("Content-Type")?.startsWith("application/json"))
      return json(403, { error: "Request refused." });
    body = await req.json().catch(() => null);
    if (!body || typeof body !== "object") return json(400, { error: "Invalid JSON." });
  }
  try {
    return await route({ db, req, body, ctx, url });
  } catch (e) {
    if (e instanceof HttpError) return json(e.status, { error: e.message });
    console.error(e);
    return json(500, { error: "Something went wrong. Try again." });
  }
}
