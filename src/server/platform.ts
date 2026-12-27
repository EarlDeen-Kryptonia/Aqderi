import { verifyPassword, verifyTotp, hashPassword } from "./auth.ts";
import { open } from "./mfa.ts";
import { z } from "zod";
import type { Db, Reply } from "./http.ts";
import { optional, parse } from "./input.ts";

let dummy: Promise<string> | undefined;

/** No platform sessions: every call needs password and a fresh code. No slug lists pending. */
export async function approve(db: Db, body: unknown, key: string, requireMfa = true): Promise<Reply> {
  const b = parse({ email: optional(200).transform((s) => s.toLowerCase()), password: z.string().max(128).catch(""),
    code: optional(10), slug: z.string().max(200).default("") }, body, "Sign-in failed.", 401);
  const a = (await db.query('SELECT id, "passwordHash", "mfaSecretEnc" FROM "PlatformAdmin" WHERE email=$1',
    [b.email])).rows[0];
  const ok = await verifyPassword(b.password, a?.passwordHash ?? (await (dummy ??= hashPassword("not-a-real-password"))));
  const step = a && ok && requireMfa ? verifyTotp(open(a.mfaSecretEnc, key), b.code) : null;
  const fresh = !requireMfa ? Boolean(a && ok) : step !== null && (await db.query(
    'UPDATE "PlatformAdmin" SET "mfaStep"=$1 WHERE id=$2 AND ("mfaStep" IS NULL OR "mfaStep"<$1) RETURNING id',
    [step, a.id])).rows.length === 1;
  if (!fresh) return [401, { error: "Sign-in failed." }];
  if (!b.slug) return [200, { pending: (await db.query(
    `SELECT slug, name, type FROM "Institution" WHERE status='PENDING' ORDER BY "createdAt" LIMIT 100`)).rows }];
  const done = (await db.query("SELECT approve_institution($1,$2) AS ok", [b.slug, a.id])).rows[0].ok;
  return done ? [200, { status: "ACTIVE" }] : [404, { error: "No pending institution with that name." }];
}
