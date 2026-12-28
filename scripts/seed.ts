// Creates the local demo accounts. Safe to run again. Refuses any database that is not on this machine.
import { randomBytes, randomUUID } from "node:crypto";
import pg from "pg";
import { handle } from "../src/server/api.ts";
import { hashPassword } from "../src/server/auth.ts";
import { seal } from "../src/server/mfa.ts";

const PASSWORD = "local demo password";
const { APP_URL = "", PLATFORM_URL = "", OWNER_URL = "", MFA_KEY = "" } = process.env;
for (const url of [APP_URL, PLATFORM_URL, OWNER_URL])
  if (new URL(url).hostname !== "127.0.0.1") throw new Error("Seeding is for a local database only.");

const [db, platformDb, owner] = [APP_URL, PLATFORM_URL, OWNER_URL].map((connectionString) => new pg.Client({ connectionString }));
await Promise.all([db.connect(), platformDb.connect(), owner.connect()]);
try {
  await owner.query(`INSERT INTO "PlatformAdmin"(id,email,"passwordHash","mfaSecretEnc") VALUES ($1,$2,$3,$4)
    ON CONFLICT DO NOTHING`, [randomUUID(), "platform@demo.test", await hashPassword(PASSWORD), seal(randomBytes(20), MFA_KEY)]);
  const post = (path: string, body: object) => handle(new Request("http://localhost" + path,
    { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }),
    db, { mfaKey: MFA_KEY, platformDb, requireMfa: false });
  const made = await post("/api/register", { slug: "demo", name: "Demo Polytechnic", type: "POLYTECHNIC",
    adminName: "Demo Admin", email: "admin@demo.test", password: PASSWORD });
  if (made.status === 201) {
    const ok = await post("/api/platform/approve", { email: "platform@demo.test", password: PASSWORD, slug: "demo" });
    if (ok.status !== 200) throw new Error("Could not approve the demo institution.");
  } else if (made.status !== 409) throw new Error("Could not create the demo institution.");
} finally {
  await Promise.all([db.end(), platformDb.end(), owner.end()]);
}
