import { randomUUID } from "node:crypto";
import { z } from "zod";
import { can, type Grant } from "./rbac.ts";
import type { Db, Reply } from "./http.ts";
import { date, optional, parse, required } from "./input.ts";

export type Kind = "academics" | "sessions" | "terms" | "courses";
const course = {
  code: required(20).toUpperCase(), title: required(200), level: required(20),
  units: z.union([z.string(), z.number()]).transform(String).pipe(z.string().regex(/^\d{1,2}$/))
    .transform(Number).pipe(z.number().max(30)),
  category: z.enum(["CORE", "ELECTIVE", "GENERAL"]),
  kind: z.enum(["LECTURE", "PRACTICAL", "TUTORIAL", "SEMINAR", "WORKSHOP"]),
};

/** Call inside the tenant transaction. */
export async function academics(db: Db, institutionId: string, userId: string, grants: Grant[],
  kind: Kind, body: unknown): Promise<Reply> {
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
  const { orgUnitId, sessionId } = parse({ orgUnitId: optional(100), sessionId: optional(100) }, body, "Check the details.");
  const unit = units.find((u) => u.id === orgUnitId && u.type !== "CAMPUS");
  // Courses belong to a unit; the calendar belongs to the whole institution.
  if (!can(grants, "structure.manage", { unitPath: kind === "courses" ? unit?.path : undefined }))
    return [403, { error: "You can’t change this." }];

  let saved: object;
  if (kind === "courses") {
    const c = parse(course, body, "Check the course details.");
    if (!unit) return [400, { error: "Check the course details." }];
    await db.query(`INSERT INTO "Course" VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9)`,
      [id, institutionId, unit.id, c.code, c.title, c.units, c.level, c.category, c.kind]);
    saved = { orgUnitId: unit.id, ...c };
  } else {
    const invalid = "Enter a name, and an end date after the start date.";
    const { name, startsOn, endsOn } = parse({ name: required(60), startsOn: date, endsOn: date }, body, invalid);
    if (endsOn <= startsOn) return [400, { error: invalid }];
    if (kind === "sessions") {
      await db.query(`INSERT INTO "AcademicSession" VALUES ($1,$2,$3,$4,$5)`, [id, institutionId, name, startsOn, endsOn]);
      saved = { name, startsOn, endsOn };
    } else {
      const s = sessions.find((x) => x.id === sessionId);
      if (!s || startsOn < s.startsOn || endsOn > s.endsOn) return [400, { error: "Semester dates must fall inside the session." }];
      await db.query(`INSERT INTO "Term" VALUES ($1,$2,$3,$4,$5,$6)`, [id, institutionId, s.id, name, startsOn, endsOn]);
      saved = { sessionId: s.id, name, startsOn, endsOn };
    }
  }
  await db.query(`INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId",after)
    VALUES (gen_random_uuid()::text,$1,$2,'academics.create',$3,$4,$5)`,
    [institutionId, userId, kind, id, JSON.stringify(saved)]);
  return [201, { id }];
}
