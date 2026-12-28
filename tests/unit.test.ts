import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, totp } from "../src/server/auth.ts";
import { withinLimits, type Limiters } from "../src/server/limits.ts";
import { can } from "../src/server/rbac.ts";
import { optional, parse, required } from "../src/server/input.ts";
import { distance, placeProblem, readPlace } from "../src/server/location.ts";
import { deviceCookie, phoneProblem, readDevice } from "../src/server/device.ts";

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

test("location check passes people near the class and questions the rest", () => {
  const room = { lat: 6.5, lng: 3.4, accuracy: 20 };
  const north = (metres: number, accuracy = 20) => ({ lat: room.lat + metres / 111_195, lng: room.lng, accuracy });
  assert.ok(Math.abs(distance(room, north(1000)) - 1000) < 1);
  assert.equal(placeProblem(room, north(0)), null);
  assert.equal(placeProblem(room, north(135)), null); // inside 100 m plus both phones' error
  assert.equal(placeProblem(room, north(145)), "FAR_FROM_CLASS");
  assert.equal(placeProblem(room, null), "NO_LOCATION");
  assert.equal(placeProblem(room, north(0, 5000)), "IMPRECISE_LOCATION");
  assert.equal(placeProblem(room, north(20000, 5000)), "FAR_FROM_CLASS");
  assert.equal(placeProblem(null, null), null); // the lecturer shared no position
  for (const bad of [{}, { lat: 91, lng: 0, accuracy: 1 }, { lat: "6.5", lng: 3.4, accuracy: 1 }, { lat: 6.5, lng: 3.4, accuracy: -1 }])
    assert.equal(readPlace(bad), null);
});

test("only a student's own phone is approved without a check", () => {
  const own = { device: "a", registered: "a", owner: false, used: false };
  assert.equal(phoneProblem(own), null);
  assert.equal(phoneProblem({ ...own, used: true }), null); // someone borrowed it earlier
  assert.equal(phoneProblem({ ...own, registered: null }), null); // first time
  assert.equal(phoneProblem({ ...own, registered: null, used: true }), "SHARED_DEVICE");
  assert.equal(phoneProblem({ ...own, registered: "b" }), "OTHER_PHONE");
  assert.equal(phoneProblem({ ...own, registered: "b", owner: true }), "OTHERS_PHONE");
  assert.equal(phoneProblem({ ...own, device: null, registered: null }), "NO_DEVICE");
  const req = new Request("https://x.test", { headers: { Cookie: "a=1; __Host-device=abc-1; b=2" } });
  assert.equal(readDevice(req), "abc-1");
  assert.match(deviceCookie("abc-1")["Set-Cookie"], /HttpOnly; Secure; SameSite=Strict/);
  assert.deepEqual(deviceCookie("x; Domain=evil"), {});
});
