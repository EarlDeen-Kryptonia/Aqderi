import { Client } from "pg";
import { handle } from "./server/api.ts";

type Env = {
  HYPERDRIVE: { connectionString: string };
  LIMITER: { limit(o: { key: string }): Promise<{ success: boolean }> };
};

export default {
  async fetch(req: Request, env: Env): Promise<Response> {
    if (req.method === "POST") {
      const key = req.headers.get("CF-Connecting-IP") ?? "unknown";
      if (!(await env.LIMITER.limit({ key })).success) return new Response("Too many requests", { status: 429 });
    }
    const db = new Client({ connectionString: env.HYPERDRIVE.connectionString });
    await db.connect();
    try {
      return await handle(req, db);
    } finally {
      await db.end();
    }
  },
};
