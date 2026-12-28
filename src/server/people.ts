import { randomUUID } from "node:crypto";
import { z } from "zod";
import { can, type Grant } from "./rbac.ts";
import { parseCsv } from "./csv.ts";
import type { Db, Reply } from "./http.ts";
import { optional, parse, required } from "./input.ts";

export type PeopleKind = "list" | "students" | "import" | "status" | "lecturers" | "allocations";
const STATUS = ["ACTIVE", "DEFERRED", "SUSPENDED", "WITHDRAWN", "GRADUATED"] as const;
// Lenient, because each row gets its own message below.
const studentRow = z.object({
  matricNo: optional(40).transform((s) => s.toUpperCase()), fullName: optional(150), level: optional(20),
  programmeCode: optional(20).transform((s) => s.toUpperCase()), admissionYear: z.coerce.number().catch(0),
  admissionNo: optional(40), email: optional(150), phone: optional(30),
});

/** Call inside the tenant transaction. */
export async function people(db: Db, institutionId: string, userId: string, grants: Grant[],
  kind: PeopleKind, body: unknown): Promise<Reply> {
  if (!can(grants, "users.manage")) return [403, { error: "You can’t manage people." }];
  const audit = (action: string, id: string, after: object, reason: string | null = null) => db.query(
    `INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId",after,reason)
     VALUES (gen_random_uuid()::text,$1,$2,$3,'people',$4,$5,$6)`,
    [institutionId, userId, action, id, JSON.stringify(after), reason]);

  if (kind === "list") {
    const { q } = parse({ q: optional(60) }, body, "Check the search.");
    const like = `%${q.replace(/[\\%_]/g, "\\$&")}%`;
    const students = (await db.query(
      `SELECT s."matricNo", s."fullName", s.level, s.status, p.code AS programme, count(*) OVER()::int AS total
       FROM "Student" s JOIN "Programme" p ON p.id = s."programmeId"
       WHERE s."matricNo" ILIKE $1 OR s."fullName" ILIKE $1 ORDER BY s."matricNo" LIMIT 50`, [like])).rows;
    const lecturers = (await db.query('SELECT id, "staffNo", "fullName" FROM "Lecturer" ORDER BY "fullName"')).rows;
    const allocations = (await db.query(
      `SELECT c.code, t.name AS term, l."fullName" FROM "Allocation" a JOIN "Course" c ON c.id = a."courseId"
       JOIN "Term" t ON t.id = a."termId" JOIN "Lecturer" l ON l.id = a."lecturerId" ORDER BY c.code`)).rows;
    const programmes = (await db.query('SELECT id, name FROM "Programme" ORDER BY name')).rows;
    return [200, { programmes, students, total: students[0]?.total ?? 0, lecturers, allocations }];
  }

  if (kind === "students" || kind === "import") {
    const { csv } = parse({ csv: optional(200_000) }, body, "Check the file.");
    const rows = (kind === "students" ? [body] : parseCsv(csv)).map((r) => studentRow.parse(r));
    if (!rows.length || rows.length > 500) return [400, { error: "Send 1 to 500 students, with a header row." }];
    const programmes = (await db.query('SELECT id, code, levels FROM "Programme"')).rows;
    const matrics = rows.map((r) => r.matricNo);
    const taken = new Set((await db.query('SELECT "matricNo" FROM "Student" WHERE "matricNo" = ANY($1)', [matrics])).rows.map((r) => r.matricNo));
    const errors: string[] = [];
    const clean = rows.map((r, i) => {
      const { matricNo, fullName, level, admissionYear: year } = r;
      const p = programmes.find((x) => x.code === r.programmeCode);
      const problem = !matricNo || !fullName ? "needs a matric number and name"
        : taken.has(matricNo) ? `${matricNo} is already registered`
        : matrics.indexOf(matricNo) !== i ? `${matricNo} appears twice`
        : !p ? "has an unknown programme code"
        : !p.levels.includes(level) ? `level must be one of: ${p.levels.join(", ")}`
        : !Number.isInteger(year) || year < 1950 || year > 2100 ? "needs an admission year" : "";
      if (problem) errors.push(`Row ${i + 1} ${problem}.`);
      return { programmeId: p?.id, matricNo, fullName, level, admissionYear: year,
        admissionNo: r.admissionNo || null, email: r.email || null, phone: r.phone || null };
    });
    // All or nothing, so a corrected file can simply be sent again.
    if (errors.length) return [400, { error: `Nothing was saved. ${errors.slice(0, 5).join(" ")}` }];
    await db.query(
      `INSERT INTO "Student"("institutionId","programmeId","matricNo","admissionNo","fullName",email,phone,level,"admissionYear")
       SELECT $1, x."programmeId", x."matricNo", x."admissionNo", x."fullName", x.email, x.phone, x.level, x."admissionYear"
       FROM jsonb_to_recordset($2::jsonb) AS x("programmeId" text,"matricNo" text,"admissionNo" text,"fullName" text,
         email text, phone text, level text, "admissionYear" int)`, [institutionId, JSON.stringify(clean)]);
    await audit("students.create", randomUUID(), { count: clean.length, matricNos: matrics });
    return [201, { added: clean.length }];
  }

  if (kind === "status") {
    const invalid = "Choose a status and give a reason.";
    const b = parse({ status: z.enum(STATUS), reason: required(500), matricNo: optional(40).transform((s) => s.toUpperCase()) }, body, invalid);
    const old = (await db.query('SELECT id, status FROM "Student" WHERE "matricNo"=$1 FOR UPDATE', [b.matricNo])).rows[0];
    if (!old) return [404, { error: "No student has that matric number." }];
    await db.query('UPDATE "Student" SET status=$1 WHERE id=$2', [b.status, old.id]);
    await audit("students.status", old.id, { from: old.status, to: b.status }, b.reason);
    return [200, { ok: true }];
  }

  const id = randomUUID();
  let saved: object;
  if (kind === "lecturers") {
    const invalid = "Enter a staff number, name and department.";
    const b = parse({ staffNo: required(40).toUpperCase(), fullName: required(150), orgUnitId: optional(100), email: optional(150) }, body, invalid);
    const unit = (await db.query(`SELECT id FROM "OrgUnit" WHERE id=$1 AND type<>'CAMPUS'`, [b.orgUnitId])).rows[0];
    if (!unit) return [400, { error: invalid }];
    await db.query('INSERT INTO "Lecturer" VALUES ($1,$2,$3,$4,$5,$6)', [id, institutionId, unit.id, b.staffNo, b.fullName, b.email || null]);
    saved = b;
  } else {
    const b = parse({ termId: optional(100), courseId: optional(100), lecturerId: optional(100) }, body, "Choose a semester, course and lecturer.");
    try {
      await db.query('INSERT INTO "Allocation" VALUES ($1,$2,$3,$4)', [institutionId, b.termId, b.courseId, b.lecturerId]);
    } catch (e: any) {
      if (e.code === "23503") return [400, { error: "Choose a semester, course and lecturer." }];
      throw e;
    }
    saved = b;
  }
  await audit(`${kind}.create`, id, saved);
  return [201, { id }];
}
