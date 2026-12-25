// Usage: MFA_KEY=... ADMIN_PASSWORD=... node --experimental-strip-types scripts-admin.ts you@example.com
import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword } from "./src/server/auth.ts";
import { seal, base32 } from "./src/server/mfa.ts";

const email = (process.argv[2] ?? "").toLowerCase();
if (!/^[\w.+-]+@[\w.-]+$/.test(email)) throw new Error("Give a valid email");
const secret = randomBytes(20);
console.log(`INSERT INTO "PlatformAdmin"(id,email,"passwordHash","mfaSecretEnc") VALUES ('${randomUUID()}','${email}','${await hashPassword(process.env.ADMIN_PASSWORD!)}','${seal(secret, process.env.MFA_KEY!)}');`);
console.error("Add this key to your authenticator app:", base32(secret));
