import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { handle } from "../src/server/api.ts";
import { totp } from "../src/server/auth.ts";
import { execFileSync } from "node:child_process";

const MFA_KEY = Buffer.alloc(32, 7).toString("base64");
const decode = (s: string) => {
  const bits = [...s].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0")).join("");
  return Buffer.from(bits.match(/.{8}/g)!.map((b) => parseInt(b, 2)));
};

test("register, approval, sign-in and session", async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  const admin = new pg.Client({ connectionString: process.env.PLATFORM_URL });
  await db.connect(); await admin.connect();
  const ctx = { mfaKey: MFA_KEY, platformDb: admin };
  const call = (p: string, b?: object, cookie = "") => handle(new Request("https://x.test" + p, b
    ? { method: "POST", headers: { "Content-Type": "application/json", Cookie: cookie }, body: JSON.stringify(b) }
    : { headers: { Cookie: cookie } }), db, ctx);
  const sql = execFileSync("node", ["--experimental-strip-types", "-e",
    `process.argv.splice(1,0,"x");import("./scripts-admin.ts")`, "root@x.test"],
    { env: { ...process.env, MFA_KEY, ADMIN_PASSWORD: "platform test password" }, encoding: "utf8", stdio: ["pipe", "pipe", "pipe"] });
  const owner = new pg.Client({ connectionString: process.env.OWNER_URL });
  await owner.connect(); await owner.query(sql);
  const platformKey = (await import("../src/server/mfa.ts")).open(sql.split("'").at(-2)!, MFA_KEY).toString("base64");

  const who = { slug: "gamma", email: "g@gamma.test", password: "a long test password" };
  const reg = { ...who, name: "Gamma College", adminName: "G", type: "COLLEGE_OF_EDUCATION" };
  assert.equal((await call("/api/register", reg)).status, 201);
  assert.equal((await call("/api/register", reg)).status, 409);
  assert.equal((await call("/api/login", who)).status, 401); // still pending
  // Before any code has been accepted, the password can set up a new authenticator key.
  const admin1 = { email: "root@x.test", password: "platform test password" };
  assert.equal((await call("/api/platform/approve", { ...admin1, password: "wrong password!!" })).status, 401);
  const { setup } = (await (await call("/api/platform/approve", admin1)).json()) as any;
  assert.notDeepEqual(decode(setup.key), Buffer.from(platformKey, "base64"));
  const old = totp(Buffer.from(platformKey, "base64"));
  if (old !== totp(decode(setup.key))) assert.equal((await call("/api/platform/approve", { ...admin1, code: old })).status, 401);
  const ok = await call("/api/platform/approve", { ...admin1, code: totp(decode(setup.key)), slug: "gamma" });
  assert.equal(ok.status, 200);
  const first = await call("/api/login", who);
  const cookie = first.headers.get("Set-Cookie")!.split(";")[0];
  assert.equal((await call("/api/me", undefined, cookie)).status, 401); // MFA still needed
  const { key } = (await (await call("/api/mfa/setup", {}, cookie)).json()) as any;
  const done = await call("/api/mfa/confirm", { code: totp(decode(key), Date.now() - 30000) }, cookie);
  const { recoveryCodes } = (await done.json()) as any;
  const recover = { ...who, code: recoveryCodes[0] };
  assert.equal((await call("/api/login", recover)).status, 200);
  assert.equal((await call("/api/login", recover)).status, 401); // single use

  const add = async (path: string, body: object) => {
    const r = await call(path, body, cookie);
    return { status: r.status, ...((await r.json()) as any) };
  };
  const fac = await add("/api/units", { type: "SCHOOL", name: "Sciences", code: "SCI" });
  const dep = await add("/api/units", { type: "DEPARTMENT", name: "Maths", code: "MTH", parentId: fac.id });
  assert.equal(dep.status, 201);
  assert.equal((await add("/api/units", { type: "CAMPUS", name: "X", code: "X", parentId: dep.id })).status, 400);
  assert.equal((await add("/api/units", { type: "SCHOOL", name: "Again", code: "sci" })).status, 409);
  const prog = { parentId: dep.id, name: "Mathematics", code: "NCE-M", qualification: "NCE", levels: "NCE I, NCE II" };
  assert.equal((await add("/api/programmes", prog)).status, 201);
  assert.equal((await add("/api/programmes", { ...prog, code: "Z", parentId: "not-mine" })).status, 400);
  const year = await add("/api/sessions", { name: "2026/2027", startsOn: "2026-10-01", endsOn: "2027-09-30" });
  assert.equal(year.status, 201);
  const term = { sessionId: year.id, name: "First semester", startsOn: "2026-10-05", endsOn: "2027-02-20" };
  assert.equal((await add("/api/terms", term)).status, 201);
  assert.equal((await add("/api/terms", { ...term, name: "Late", endsOn: "2028-01-01" })).status, 400);
  assert.equal((await add("/api/terms", { ...term, name: "Bad", startsOn: "2026-02-30" })).status, 400);
  const course = { orgUnitId: dep.id, code: "mth101", title: "Algebra", units: "3", level: "NCE I", category: "CORE", kind: "LECTURE" };
  assert.equal((await add("/api/courses", course)).status, 201);
  assert.equal((await add("/api/courses", course)).status, 409);
  const csv = 'matricNo,fullName,programmeCode,level,admissionYear\r\ng/1,"Bello, Aisha",NCE-M,NCE I,2026\r\nG/2,Chidi Okafor,NCE-M,NCE I,2026';
  assert.equal((await add("/api/students/import", { csv: csv + "\nG/3,X,NOPE,NCE I,2026" })).status, 400);
  assert.equal((await add("/api/students/import", { csv })).added, 2); // the bad file saved nothing
  assert.equal((await add("/api/students/import", { csv })).status, 400);
  assert.equal((await add("/api/students/status", { matricNo: "G/1", status: "DEFERRED", reason: "Requested" })).status, 200);
  const lec = await add("/api/lecturers", { staffNo: "S1", fullName: "Dr Musa", orgUnitId: dep.id });
  assert.equal(lec.status, 201);
  const view = (await (await call("/api/academics", undefined, cookie)).json()) as any;
  const slot = { termId: view.terms[0].id, courseId: view.courses[0].id, lecturerId: lec.id };
  assert.equal((await add("/api/allocations", slot)).status, 201);
  assert.equal((await add("/api/allocations", { ...slot, courseId: "other" })).status, 400);
  const found = (await (await call("/api/people?q=aisha", undefined, cookie)).json()) as any;
  assert.equal(found.students[0].fullName, "Bello, Aisha");
  assert.equal(found.total, 1);

  const cls = { termId: slot.termId, courseId: slot.courseId, programmeId: found.programmes[0].id, level: "NCE I" };
  assert.equal((await add("/api/registrations", cls)).registered, 1); // G/1 is deferred
  const enter = async (kind: string, number: string, email: string) => {
    const { code } = await add("/api/accounts/invite", { kind, number });
    const body = { slug: "gamma", code, email, password: "another long password" };
    assert.equal((await call("/api/activate", body)).status, 201);
    assert.equal((await call("/api/activate", body)).status, 400); // single use
    const res = await call("/api/login", body.slug ? { slug: "gamma", email, password: body.password } : body);
    return { res, cookie: res.headers.get("Set-Cookie")!.split(";")[0] };
  };
  const s = await enter("student", "g/2", "chidi@gamma.test");
  assert.equal(((await s.res.json()) as any).mfaSetupRequired, false);
  const mine = (await (await call("/api/my-courses", undefined, s.cookie)).json()) as any;
  assert.equal(mine.courses.length, 1);
  assert.equal((await call("/api/people", undefined, s.cookie)).status, 403);
  assert.equal((await call("/api/academics", undefined, s.cookie)).status, 403);
  assert.equal((await call("/api/accounts/invite", { kind: "student", number: "G/1" }, s.cookie)).status, 403);
  const l = await enter("lecturer", "S1", "musa@gamma.test");
  assert.equal((await call("/api/my-courses", undefined, l.cookie)).status, 401); // MFA first

  const key2 = ((await (await call("/api/mfa/setup", {}, l.cookie)).json()) as any).key;
  assert.equal((await call("/api/mfa/confirm", { code: totp(decode(key2)) }, l.cookie)).status, 200);
  const as = async (c: string, path: string, body?: object) => {
    const r = await call(path, body, c);
    return { status: r.status, ...((await r.json()) as any) };
  };
  await add("/api/students/status", { matricNo: "G/1", status: "ACTIVE", reason: "Returned" });
  await add("/api/registrations", cls);
  const one = await enter("student", "G/1", "aisha@gamma.test");
  const room = { lat: 6.5, lng: 3.4, accuracy: 20 };
  const faraway = { lat: 6.6, lng: 3.4, accuracy: 20 };
  const started = await as(l.cookie, "/api/classes", { termId: slot.termId, courseId: slot.courseId, ...room });
  assert.equal(started.status, 201);
  const id = { sessionId: started.sessionId };
  // Starting again returns the same class, so a reloaded page can carry on.
  const again = await as(l.cookie, "/api/classes", { termId: slot.termId, courseId: slot.courseId });
  assert.deepEqual([again.status, again.sessionId], [200, id.sessionId]);
  assert.equal((await as(s.cookie, "/api/classes/live", id)).status, 403);
  const { code: pin } = await as(l.cookie, "/api/classes/live", id);
  const wrong = pin === "000000" ? "111111" : "000000";
  assert.equal((await as(s.cookie, "/api/attend", { code: wrong, deviceId: "phone-a" })).status, 400);
  // Away from class it is held, without recording where the student was. From inside class it confirms.
  const away = await as(s.cookie, "/api/attend", { code: pin, deviceId: "phone-a", ...faraway });
  assert.deepEqual([away.status, away.state, away.reason], ["PRESENT", "PENDING", "FAR_FROM_CLASS"]);
  const silent = await as(s.cookie, "/api/attend", { code: pin, deviceId: "phone-a" });
  assert.deepEqual([silent.status, silent.state, silent.reason], ["PRESENT", "PENDING", "NO_LOCATION"]);
  const held = await as(l.cookie, "/api/classes/live", id);
  assert.equal(held.checksLocation, true);
  assert.deepEqual(held.records[0].reasons, ["FAR_FROM_CLASS"]);
  assert.equal((await as(l.cookie, "/api/classes/end", id)).status, 409);
  assert.equal((await as(s.cookie, "/api/attend", { code: pin, deviceId: "phone-a", ...room })).state, "CONFIRMED");
  assert.equal((await as(s.cookie, "/api/attend", { code: pin, deviceId: "phone-a", ...room })).status, 409);
  assert.equal((await as(one.cookie, "/api/attend", { code: pin, deviceId: "phone-a", ...room })).state, "PENDING"); // shared phone
  // Trying again from another phone does not clear a shared-phone hold.
  assert.equal((await as(one.cookie, "/api/attend", { code: pin, deviceId: "phone-b", ...room })).status, 409);
  const mark = { ...id, matricNo: "G/1", status: "ABSENT", reason: "Not in the room" };
  assert.equal((await as(l.cookie, "/api/classes/mark", mark)).status, 200);
  // The lecturer's decision stands, even if the student marks again from inside the class.
  assert.equal((await as(s.cookie, "/api/attend", { code: pin, deviceId: "phone-a", ...room })).status, 409);
  // Ending first closes marking and picks an approved student for an ID check.
  assert.deepEqual(await as(l.cookie, "/api/classes/end", id), { status: 200, ended: false, check: 1 });
  const picked = await as(l.cookie, "/api/classes/live", id);
  assert.deepEqual([picked.code, picked.spotChecked, picked.records[0].reasons], [null, true, ["SPOT_CHECK"]]);
  assert.equal((await as(l.cookie, "/api/classes/end", id)).status, 409);
  const confirm = (session: string, matricNo: string, extra = {}) => as(l.cookie, "/api/classes/mark",
    { sessionId: session, matricNo, status: "PRESENT", reason: "ID card checked", ...extra });
  const matric = picked.records[0].matricNo;
  assert.equal((await confirm(id.sessionId, matric)).status, 200);
  assert.equal((await as(l.cookie, "/api/classes/end", id)).ended, true);
  assert.equal((await as(one.cookie, "/api/attend", { code: pin, deviceId: "x" })).status, 404);
  assert.equal((await as(s.cookie, "/api/my-attendance")).courses[0].attended, 1);
  assert.equal((await as(one.cookie, "/api/my-attendance")).courses[0].attended, 0);
  // A class opened without a position can be given one later, once.
  const later = await as(l.cookie, "/api/classes", { termId: slot.termId, courseId: slot.courseId });
  const open2 = { sessionId: later.sessionId };
  assert.equal((await as(l.cookie, "/api/classes/live", open2)).checksLocation, false);
  assert.equal((await as(l.cookie, "/api/classes/location", { ...open2, ...room, accuracy: 900 })).status, 400);
  assert.equal((await as(l.cookie, "/api/classes/location", { ...open2, ...room })).status, 200);
  assert.equal((await as(l.cookie, "/api/classes/live", open2)).checksLocation, true);
  // A new phone is held until the lecturer registers it.
  const { code: pin2 } = await as(l.cookie, "/api/classes/live", open2);
  const moved = await as(s.cookie, "/api/attend", { code: pin2, deviceId: "phone-new", ...room });
  assert.deepEqual([moved.state, moved.reason], ["PENDING", "OTHER_PHONE"]);
  assert.equal((await confirm(open2.sessionId, matric, { registerPhone: "yes" })).status, 200);
  assert.equal((await as(l.cookie, "/api/classes/end", open2)).ended, true); // nothing was auto-approved
  const third = await as(l.cookie, "/api/classes", { termId: slot.termId, courseId: slot.courseId, ...room });
  const { code: pin3 } = await as(l.cookie, "/api/classes/live", { sessionId: third.sessionId });
  // The phone's cookie counts for more than whatever the page sends.
  const own = await as(`${s.cookie}; __Host-device=phone-new`, "/api/attend", { code: pin3, deviceId: "other", ...room });
  assert.deepEqual([own.state, own.reason], ["CONFIRMED", null]);
  const lender = await as(one.cookie, "/api/attend", { code: pin3, deviceId: "phone-new", ...room });
  assert.deepEqual([lender.state, lender.reason], ["PENDING", "OTHERS_PHONE"]);
  const profile = (await (await call("/api/me", undefined, cookie)).json()) as any;
  assert.deepEqual(profile.school, { name: "Gamma College", slug: "gamma" });
  // Unexpected input gets a clear refusal, never a server error.
  for (const [path, body, status] of [
    ["/api/accounts/invite", { kind: "toString", number: "G/1" }, 404],
    ["/api/units", { type: "toString", name: "N", code: "N1" }, 400],
    ["/api/units", { type: "SCHOOL", name: "A\0B", code: "N2" }, 400],
    ["/api/courses", [], 400],
    ["/api/students/import", { csv: 5 }, 400],
  ] as const) assert.equal((await call(path, body, cookie)).status, status, `${path} ${JSON.stringify(body)}`);
  assert.equal((await call("/api/me", undefined, cookie)).status, 200);
  assert.equal((await call("/api/login", who)).status, 401); // code now required
  const code = totp(decode(key));
  assert.equal((await call("/api/login", { ...who, code })).status, 200);
  assert.equal((await call("/api/login", { ...who, code })).status, 401); // no reuse
  assert.equal((await call("/api/logout", {}, cookie)).status, 200);
  assert.equal((await call("/api/me", undefined, cookie)).status, 401);
  const off = async (path: string, body: object) => handle(new Request("https://x.test" + path,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }), db, { ...ctx, requireMfa: false });
  const root = { email: "root@x.test", password: "platform test password" };
  assert.equal((await off("/api/platform/approve", root)).status, 200);
  assert.equal((await off("/api/platform/approve", { ...root, password: "wrong password!!" })).status, 401);
  assert.equal((await call("/api/platform/approve", root)).status, 401); // on by default
  assert.equal((await off("/api/login", who)).status, 200);
  await db.end(); await admin.end(); await owner.end();
});
