import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, totp } from "../src/server/auth.ts";
import { withinLimits, type Limiters } from "../src/server/limits.ts";
import { can } from "../src/server/rbac.ts";
import { optional, parse, required } from "../src/server/input.ts";

test("password hashing", async () => {
  const h = await hashPassword("correct horse battery");
  assert.equal(await verifyPassword("correct horse battery", h), true);
  assert.equal(await verifyPassword("wrong horse battery!", h), false);
});
test("TOTP matches RFC 6238 vector", () => {
  assert.equal(totp(Buffer.from("12345678901234567890"), 59000), "287082");
});
test("scoped grants deny outside scope", () => {
  const g = [{ permissions: ["report.read"], unitPath: "/sci/cs/" }];
  assert.equal(can(g, "report.read", { unitPath: "/sci/cs/" }), true);
  assert.equal(can(g, "report.read", { unitPath: "/sci/physics/" }), false);
  assert.equal(can(g, "report.read"), false);
});

test("input checks keep only declared fields and reject bad text", () => {
  const shape = { name: required(5), note: optional(5) };
  assert.deepEqual(parse(shape, { name: " Ada ", note: 7, extra: "x" }, "Bad."), { name: "Ada", note: "" });
  for (const name of ["", "toolong", "a\0b", 3, undefined])
    assert.throws(() => parse(shape, { name }, "Bad."), { message: "Bad.", status: 400 });
});

test("rate limits count signed-in people individually and attempts per account", async () => {
  const seen = new Map<string, number>();
  const limiter = (name: string, max: number) => ({ limit: async ({ key }: { key: string }) => {
    const n = (seen.get(name + key) ?? 0) + 1;
    seen.set(name + key, n);
    return { success: n <= max };
  } });
  const limits: Limiters = { NETWORK_LIMIT: limiter("n", 1200), SIGNIN_LIMIT: limiter("s", 300),
    USER_LIMIT: limiter("u", 60), ATTEMPT_LIMIT: limiter("a", 10) };
  const post = (path: string, body: object, cookie = "") => withinLimits(new Request("https://x.test" + path,
    { method: "POST", headers: { "CF-Connecting-IP": "1.1.1.1", Cookie: cookie }, body: JSON.stringify(body) }), limits);
  // 100 students on one campus address can all mark attendance.
  for (let i = 0; i < 100; i++) assert.equal(await post("/api/attend", {}, `__Host-session=i.t${i}`), true);
  for (let i = 0; i < 10; i++) assert.equal(await post("/api/login", { slug: "a", email: "x@y.z" }), true);
  assert.equal(await post("/api/login", { slug: "a", email: "X@Y.Z " }), false);
  assert.equal(await post("/api/login", { slug: "a", email: "other@y.z" }), true);
});
