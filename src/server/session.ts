import { hashToken } from "./auth.ts";
import { withTenant, type Db } from "./http.ts";

export async function session(db: Db, req: Request) {
  const m = /(?:^|; )__Host-session=([\w-]+)\.([\w-]+)/.exec(req.headers.get("Cookie") ?? "");
  if (!m) return null;
  const hash = hashToken(m[2]);
  const user = await withTenant(db, m[1], async () => (await db.query(
    `SELECT u.id, u.name, u.email, u."mfaSecretEnc", u."mfaStep", s.mfa FROM "Session" s JOIN "User" u ON u.id = s."userId"
     WHERE s."tokenHash" = $1 AND s."expiresAt" > now() at time zone 'utc' AND u.active`, [hash])).rows[0]);
  return user ? { institutionId: m[1], hash, user } : null;
}
export const sessionCookie = (value: string, maxAge: number) =>
  `__Host-session=${value}; Path=/; HttpOnly; Secure; SameSite=Strict; Max-Age=${maxAge}`;
