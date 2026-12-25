import { randomUUID } from "node:crypto";
import { can, type Grant } from "./rbac.ts";
import type { Db } from "./api.ts";

const text = (v: unknown, max: number) => (typeof v === "string" && v.trim().length <= max ? v.trim() : "");
const PARENTS: Record<string, (string | null)[]> = {
  CAMPUS: [null], FACULTY: [null, "CAMPUS"], SCHOOL: [null, "CAMPUS"],
  DEPARTMENT: [null, "CAMPUS", "FACULTY", "SCHOOL"],
};

export async function grantsFor(db: Db, userId: string): Promise<Grant[]> {
  return (await db.query(
    `SELECT r.permissions, u.path AS "unitPath", a."offeringId" FROM "RoleAssignment" a
     JOIN "Role" r ON r.id = a."roleId" LEFT JOIN "OrgUnit" u ON u.id = a."orgUnitId"
     WHERE a."userId" = $1`, [userId])).rows;
}

/** Call inside the tenant transaction. */
export async function structure(db: Db, institutionId: string, userId: string,
  kind: "list" | "units" | "programmes", b: any): Promise<[number, unknown]> {
  const grants = await grantsFor(db, userId);
  const units = (await db.query('SELECT id, "parentId", type, name, code, path FROM "OrgUnit" ORDER BY name')).rows;
  const allowed = (path?: string) => can(grants, "structure.manage", { unitPath: path });
  if (kind === "list") {
    if (!allowed()) return [403, { error: "You can’t view the academic structure." }];
    const programmes = (await db.query(
      'SELECT id, "orgUnitId", name, code, qualification, levels FROM "Programme" ORDER BY name')).rows;
    return [200, { units, programmes }];
  }
  const name = text(b.name, 150), code = text(b.code, 20).toUpperCase();
  const parent = units.find((u) => u.id === b.parentId);
  if (!name || !code || (b.parentId && !parent)) return [400, { error: "Enter a name and a code." }];
  if (!allowed(parent?.path)) return [403, { error: "You can’t change this part of the institution." }];
  const id = randomUUID();
  if (kind === "units") {
    if (!PARENTS[b.type]?.includes(parent?.type ?? null))
      return [400, { error: "That type can’t sit there." }];
    await db.query('INSERT INTO "OrgUnit"(id,"institutionId","parentId",type,name,code,path) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [id, institutionId, parent?.id ?? null, b.type, name, code, `${parent?.path ?? "/"}${id}/`]);
  } else {
    const qualification = text(b.qualification, 40);
    const levels = text(b.levels, 200).split(",").map((s) => s.trim()).filter(Boolean);
    if (!parent || parent.type === "CAMPUS" || !qualification || !levels.length || levels.length > 12)
      return [400, { error: "Choose a department, a qualification and the levels." }];
    await db.query('INSERT INTO "Programme" VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [id, institutionId, parent.id, name, code, qualification, levels]);
  }
  await db.query(`INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId",after)
    VALUES (gen_random_uuid()::text,$1,$2,$3,$4,$5,$6)`,
    [institutionId, userId, "structure.create", kind, id, JSON.stringify({ name, code })]);
  return [201, { id }];
}
