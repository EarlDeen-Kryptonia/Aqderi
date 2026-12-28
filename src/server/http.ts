export type Db = { query(sql: string, params?: unknown[]): Promise<{ rows: any[] }> };
export type Ctx = { mfaKey: string; platformDb: Db; requireMfa?: boolean };
/** Status and body. Returning one commits the transaction; throwing rolls it back. */
export type Reply = [number, unknown, Record<string, string>?];

export class HttpError extends Error {
  status: number;
  constructor(status: number, message: string) {
    super(message);
    this.status = status;
  }
}

export const json = (status: number, body: unknown, headers: Record<string, string> = {}) =>
  Response.json(body, { status, headers: { "Cache-Control": "no-store", ...headers } });

/** db must be a single connection, not a pool, so the transaction stays on it. */
export async function withTenant<T>(db: Db, id: string, work: () => Promise<T>): Promise<T> {
  await db.query("BEGIN");
  try {
    await db.query("SELECT set_config('app.institution_id', $1, true)", [id]);
    const out = await work();
    await db.query("COMMIT");
    return out;
  } catch (e) {
    await db.query("ROLLBACK");
    throw e;
  }
}
