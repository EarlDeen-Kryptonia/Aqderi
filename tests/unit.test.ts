import { test } from "node:test";
import assert from "node:assert/strict";
import { hashPassword, verifyPassword, totp } from "../src/server/auth.ts";
import { can } from "../src/server/rbac.ts";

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
