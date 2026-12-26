import { Buffer } from "node:buffer";
import { Client } from "pg";
import { handle } from "./server/api.ts";
import { localDerive, setDerive } from "./server/auth.ts";

/** A normal request on the free plan gets 10 ms of CPU, too little for scrypt. A Durable Object gets more. */
export class Hasher {
  async fetch(req: Request): Promise<Response> {
    const { pw, salt } = (await req.json()) as { pw: string; salt: string };
    return new Response((await localDerive(pw, Buffer.from(salt, "hex"))).toString("hex"));
  }
}

type Env = {
  HYPERDRIVE: { connectionString: string };
  PLATFORM_HYPERDRIVE: { connectionString: string };
  MFA_KEY: string;
  REQUIRE_MFA?: string;
  HASHER: { idFromName(n: string): unknown; get(id: unknown): { fetch(url: string, init: object): Promise<Response> } };
  LIMITER: { limit(o: { key: string }): Promise<{ success: boolean }> };
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "POST") {
      const key = req.headers.get("CF-Connecting-IP") ?? "unknown";
      if (!(await env.LIMITER.limit({ key })).success) return new Response("Too many requests", { status: 429 });
    }
    setDerive(async (pw, salt) => {
      // A few objects share the load.
      const stub = env.HASHER.get(env.HASHER.idFromName(String(salt[0] % 8)));
      const res = await stub.fetch("https://hasher/", { method: "POST", body: JSON.stringify({ pw, salt: salt.toString("hex") }) });
      if (!res.ok) throw new Error("Password hashing failed");
      return Buffer.from(await res.text(), "hex");
    });
    const db = new Client({ connectionString: env.HYPERDRIVE.connectionString });
    const platformDb = new Client({ connectionString: env.PLATFORM_HYPERDRIVE.connectionString });
    await Promise.all([db.connect(), platformDb.connect()]);
    try {
      return await handle(req, db, { mfaKey: env.MFA_KEY, platformDb, requireMfa: env.REQUIRE_MFA !== "false" });
    } finally {
      await Promise.all([db.end(), platformDb.end()]);
    }
  },
};
