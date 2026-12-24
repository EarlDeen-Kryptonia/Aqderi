import { test } from "node:test";
import assert from "node:assert/strict";
import pg from "pg";
import { handle } from "../src/server/api.ts";

test("register, approval, sign-in and session", async () => {
  const db = new pg.Client({ connectionString: process.env.DATABASE_URL });
  const admin = new pg.Client({ connectionString: process.env.PLATFORM_URL });
  await db.connect(); await admin.connect();
  const post = (p: string, b: object) => handle(new Request("https://x.test" + p,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(b) }), db);
  const who = { slug: "gamma", email: "g@gamma.test", password: "a long test password" };
  const reg = { ...who, name: "Gamma College", adminName: "G", type: "COLLEGE_OF_EDUCATION" };
  assert.equal((await post("/api/register", reg)).status, 201);
  assert.equal((await post("/api/register", reg)).status, 409);
  assert.equal((await post("/api/login", who)).status, 401); // still pending
  await admin.query(`UPDATE "Institution" SET status='ACTIVE' WHERE slug='gamma'`);
  assert.equal((await post("/api/login", { ...who, password: "wrong password!!" })).status, 401);
  const ok = await post("/api/login", who);
  assert.equal(ok.status, 200);
  const cookie = ok.headers.get("Set-Cookie")!.split(";")[0];
  const res = await handle(new Request("https://x.test/api/me", { headers: { Cookie: cookie } }), db);
  assert.equal(((await res.json()) as any).email, who.email);
  await db.end(); await admin.end();
});
