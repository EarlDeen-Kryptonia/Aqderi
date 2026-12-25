import { createCipheriv, createDecipheriv, randomBytes } from "node:crypto";

/** AES-256-GCM. key is 32 random bytes, base64, held as a Worker secret. */
export function seal(secret: Buffer, key: string): string {
  const iv = randomBytes(12);
  const c = createCipheriv("aes-256-gcm", Buffer.from(key, "base64"), iv);
  const data = Buffer.concat([c.update(secret), c.final()]);
  return Buffer.concat([iv, c.getAuthTag(), data]).toString("base64");
}
export function open(sealed: string, key: string): Buffer {
  const b = Buffer.from(sealed, "base64");
  const d = createDecipheriv("aes-256-gcm", Buffer.from(key, "base64"), b.subarray(0, 12), { authTagLength: 16 });
  d.setAuthTag(b.subarray(12, 28));
  return Buffer.concat([d.update(b.subarray(28)), d.final()]);
}
export function base32(buf: Buffer): string {
  const bits = [...buf].map((x) => x.toString(2).padStart(8, "0")).join("");
  return bits.match(/.{1,5}/g)!.map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567"[parseInt(c.padEnd(5, "0"), 2)]).join("");
}
