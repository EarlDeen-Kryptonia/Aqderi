import { verifyPassword, verifyTotp, hashPassword } from "./auth.ts";
import { open } from "./mfa.ts";
import type { Db } from "./api.ts";

let dummy: Promise<string> | undefined;

/** No platform sessions: every call needs password and a fresh code. No slug lists pending. */
export async function approve(db: Db, b: any, key: string, requireMfa = true): Promise<[number, unknown]> {
  const password = typeof b.password === "string" && b.password.length <= 128 ? b.password : "";
  const a = (await db.query('SELECT id, "passwordHash", "mfaSecretEnc" FROM "PlatformAdmin" WHERE email=$1',
    [String(b.email).toLowerCase()])).rows[0];
  const ok = await verifyPassword(password, a?.passwordHash ?? (await (dummy ??= hashPassword("not-a-real-password"))));
  const step = a && ok && requireMfa ? verifyTotp(open(a.mfaSecretEnc, key), String(b.code)) : null;
  const fresh = !requireMfa ? Boolean(a && ok) : step !== null && (await db.query(
    'UPDATE "PlatformAdmin" SET "mfaStep"=$1 WHERE id=$2 AND ("mfaStep" IS NULL OR "mfaStep"<$1) RETURNING id',
    [step, a.id])).rows.length === 1;
  if (!fresh) return [401, { error: "Sign-in failed." }];
  if (!b.slug) return [200, { pending: (await db.query(
    `SELECT slug, name, type FROM "Institution" WHERE status='PENDING' ORDER BY "createdAt" LIMIT 100`)).rows }];
  const done = (await db.query("SELECT approve_institution($1,$2) AS ok", [String(b.slug), a.id])).rows[0].ok;
  return done ? [200, { status: "ACTIVE" }] : [404, { error: "No pending institution with that name." }];
}
