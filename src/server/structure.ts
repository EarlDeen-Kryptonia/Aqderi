import { randomUUID } from "node:crypto";
import { z } from "zod";
import { can, type Grant } from "./rbac.ts";
import type { Db, Reply } from "./http.ts";
import { optional, parse, required } from "./input.ts";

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
  kind: "list" | "units" | "programmes", body: unknown): Promise<Reply> {
  const grants = await grantsFor(db, userId);
  const units = (await db.query('SELECT id, "parentId", type, name, code, path FROM "OrgUnit" ORDER BY name')).rows;
  const allowed = (path?: string) => can(grants, "structure.manage", { unitPath: path });
  if (kind === "list") {
    if (!allowed()) return [403, { error: "You can’t view the academic structure." }];
    const programmes = (await db.query(
      'SELECT id, "orgUnitId", name, code, qualification, levels FROM "Programme" ORDER BY name')).rows;
    return [200, { units, programmes }];
  }
  const invalid = "Enter a name and a code.";
  const { name, code, parentId } = parse(
    { name: required(150), code: required(20).toUpperCase(), parentId: optional(100) }, body, invalid);
  const parent = units.find((u) => u.id === parentId);
  if (parentId && !parent) return [400, { error: invalid }];
  if (!allowed(parent?.path)) return [403, { error: "You can’t change this part of the institution." }];
  const id = randomUUID();
  if (kind === "units") {
    const misplaced = "That type can’t sit there.";
    const { type } = parse({ type: z.enum(["CAMPUS", "FACULTY", "SCHOOL", "DEPARTMENT"]) }, body, misplaced);
    if (!PARENTS[type].includes(parent?.type ?? null)) return [400, { error: misplaced }];
    await db.query('INSERT INTO "OrgUnit"(id,"institutionId","parentId",type,name,code,path) VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [id, institutionId, parent?.id ?? null, type, name, code, `${parent?.path ?? "/"}${id}/`]);
  } else {
    const incomplete = "Choose a department, a qualification and the levels.";
    const b = parse({ qualification: required(40), levels: required(200) }, body, incomplete);
    const levels = b.levels.split(",").map((s) => s.trim()).filter(Boolean);
    if (!parent || parent.type === "CAMPUS" || !levels.length || levels.length > 12) return [400, { error: incomplete }];
    await db.query('INSERT INTO "Programme" VALUES ($1,$2,$3,$4,$5,$6,$7)',
      [id, institutionId, parent.id, name, code, b.qualification, levels]);
  }
  await db.query(`INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId",after)
    VALUES (gen_random_uuid()::text,$1,$2,$3,$4,$5,$6)`,
    [institutionId, userId, "structure.create", kind, id, JSON.stringify({ name, code })]);
  return [201, { id }];
}
