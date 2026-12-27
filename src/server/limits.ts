// Rate limits. A campus can put hundreds of people behind one address, so signed-in people are
// counted individually and the per-address limits are generous. The numbers are in wrangler.jsonc.
import { hashToken } from "./auth.ts";

export type Limiter = { limit(o: { key: string }): Promise<{ success: boolean }> };
export type Limiters = {
  NETWORK_LIMIT: Limiter; // every POST, per address
  SIGNIN_LIMIT: Limiter; // sign-in and activation, per address
  USER_LIMIT: Limiter; // per signed-in session
  ATTEMPT_LIMIT: Limiter; // anything where a secret could be guessed
};

export async function withinLimits(req: Request, limits: Limiters): Promise<boolean> {
  if (req.method !== "POST") return true;
  const ip = req.headers.get("CF-Connecting-IP") ?? "unknown";
  const { pathname } = new URL(req.url);
  const ok = async (limiter: Limiter, key: string) => (await limiter.limit({ key })).success;
  if (!(await ok(limits.NETWORK_LIMIT, ip))) return false;

  if (pathname === "/api/register" || pathname === "/api/platform/approve")
    return ok(limits.ATTEMPT_LIMIT, `${pathname}:${ip}`);
  if (pathname === "/api/login" || pathname === "/api/activate") {
    const body: any = await req.clone().json().catch(() => null);
    const account = `${String(body?.slug).trim()}:${String(body?.email).trim()}`.toLowerCase().slice(0, 250);
    return (await ok(limits.SIGNIN_LIMIT, ip)) && ok(limits.ATTEMPT_LIMIT, `${pathname}:${ip}:${account}`);
  }
  // A made-up cookie only reaches the address limit above, and is then refused as not signed in.
  const cookie = /(?:^|; )__Host-session=([\w.-]+)/.exec(req.headers.get("Cookie") ?? "")?.[1];
  if (!cookie) return true;
  return ok(pathname.startsWith("/api/mfa/") ? limits.ATTEMPT_LIMIT : limits.USER_LIMIT, hashToken(cookie));
}
