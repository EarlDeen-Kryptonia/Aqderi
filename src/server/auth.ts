import { createHash, createHmac, randomBytes, scrypt, timingSafeEqual } from "node:crypto";

const N = 2 ** 15; // 32 MiB per hash: fits the 128 MB Workers isolate
export const localDerive = (pw: string, salt: Buffer) =>
  new Promise<Buffer>((ok, no) =>
    scrypt(pw, salt, 32, { N, r: 8, p: 3, maxmem: 256 * N * 8 }, (e, k) => (e ? no(e) : ok(k))));

let derive = localDerive;
/** The Worker moves hashing into a Durable Object; scripts and tests hash locally. */
export const setDerive = (f: typeof localDerive) => { derive = f; };

export async function hashPassword(pw: string): Promise<string> {
  if (pw.length < 12) throw new Error("Password must be at least 12 characters");
  const salt = randomBytes(16);
  return `${salt.toString("hex")}:${(await derive(pw, salt)).toString("hex")}`;
}

export async function verifyPassword(pw: string, stored: string): Promise<boolean> {
  const [salt, key] = stored.split(":");
  return timingSafeEqual(await derive(pw, Buffer.from(salt, "hex")), Buffer.from(key, "hex"));
}

export const hashToken = (t: string) => createHash("sha256").update(t).digest("hex");
export function newSessionToken() {
  const token = randomBytes(32).toString("base64url");
  return { token, tokenHash: hashToken(token) };
}

/** RFC 6238 TOTP (SHA-1, 6 digits, 30 s). */
export function totp(secret: Buffer, time = Date.now()): string {
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(time / 30000)));
  const h = createHmac("sha1", secret).update(counter).digest();
  const n = (h.readUInt32BE(h[19] & 15) & 0x7fffffff) % 1_000_000;
  return n.toString().padStart(6, "0");
}

/** Returns the matched time step so the caller can reject reuse, else null. */
export function verifyTotp(secret: Buffer, code: string, time = Date.now()): number | null {
  for (const d of [0, -1, 1]) {
    const t = time + d * 30000;
    if (totp(secret, t) === code) return Math.floor(t / 30000);
  }
  return null;
}
