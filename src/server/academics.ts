import { randomUUID } from "node:crypto";
import { can, type Grant } from "./rbac.ts";
import type { Db } from "./api.ts";

export type Kind = "academics" | "sessions" | "terms" | "courses";
const text = (v: unknown, max: number) => (typeof v === "string" && v.trim().length <= max ? v.trim() : "");
const date = (v: unknown) => {
  const s = text(v, 10);
  const d = new Date(`${s}T00:00:00Z`);
  return /^\d{4}-\d\d-\d\d$/.test(s) && !isNaN(+d) && d.toISOString().startsWith(s) ? s : "";
};

/** Call inside the tenant transaction. */
export async function academics(db: Db, institutionId: string, userId: string, grants: Grant[],
  kind: Kind, b: any): Promise<[number, unknown]> {
  const units = (await db.query(`SELECT id, name, type, path FROM "OrgUnit" ORDER BY name`)).rows;
  const sessions = (await db.query(
    `SELECT id, name, "startsOn"::text, "endsOn"::text FROM "AcademicSession" ORDER BY "startsOn" DESC`)).rows;
  if (kind === "academics") {
    if (!can(grants, "structure.manage")) return [403, { error: "You can’t view academic records." }];
    const terms = (await db.query(`SELECT id, "sessionId", name, "startsOn"::text, "endsOn"::text FROM "Term" ORDER BY "startsOn"`)).rows;
    const courses = (await db.query(`SELECT id, "orgUnitId", code, title, units, level, category, kind FROM "Course" ORDER BY code`)).rows;
    return [200, { units, sessions, terms, courses }];
  }
  const id = randomUUID();
  const unit = units.find((u) => u.id === b.orgUnitId && u.type !== "CAMPUS");
  // Courses belong to a unit; the calendar belongs to the whole institution.
  if (!can(grants, "structure.manage", { unitPath: kind === "courses" ? unit?.path : undefined }))
    return [403, { error: "You can’t change this." }];

  if (kind === "courses") {
    const code = text(b.code, 20).toUpperCase(), title = text(b.title, 200), level = text(b.level, 20);
    const load = /^\d{1,2}$/.test(String(b.units)) ? Number(b.units) : -1;
    if (!unit || !code || !title || !level || load < 0 || load > 30 ||
        !["CORE", "ELECTIVE", "GENERAL"].includes(b.category) ||
        !["LECTURE", "PRACTICAL", "TUTORIAL", "SEMINAR", "WORKSHOP"].includes(b.kind))
      return [400, { error: "Check the course details." }];
    await db.query(`INSERT INTO "Course" VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, institutionId, unit.id, code, title, load, level, b.category, b.kind]);
  } else {
    const name = text(b.name, 60), from = date(b.startsOn), to = date(b.endsOn);
    if (!name || !from || !to || to <= from) return [400, { error: "Enter a name, and an end date after the start date." }];
    if (kind === "sessions") {
      await db.query(`INSERT INTO "AcademicSession" VALUES ($1,$2,$3,$4,$5)`, [id, institutionId, name, from, to]);
    } else {
      const s = sessions.find((x) => x.id === b.sessionId);
      if (!s || from < s.startsOn || to > s.endsOn) return [400, { error: "Semester dates must fall inside the session." }];
      await db.query(`INSERT INTO "Term" VALUES ($1,$2,$3,$4,$5,$6)`, [id, institutionId, s.id, name, from, to]);
    }
  }
  await db.query(`INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId",after)
    VALUES (gen_random_uuid()::text,$1,$2,'academics.create',$3,$4,$5)`,
    [institutionId, userId, kind, id, JSON.stringify(b)]);
  return [201, { id }];
}
