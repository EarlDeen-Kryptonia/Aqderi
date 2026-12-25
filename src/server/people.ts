import { randomUUID } from "node:crypto";
import { can, type Grant } from "./rbac.ts";
import { parseCsv } from "./csv.ts";
import type { Db } from "./api.ts";

export type PeopleKind = "list" | "students" | "import" | "status" | "lecturers" | "allocations";
const text = (v: unknown, max = 150) => (typeof v === "string" && v.trim().length <= max ? v.trim() : "");
const STATUS = ["ACTIVE", "DEFERRED", "SUSPENDED", "WITHDRAWN", "GRADUATED"];

/** Call inside the tenant transaction. */
export async function people(db: Db, institutionId: string, userId: string, grants: Grant[],
  kind: PeopleKind, b: any): Promise<[number, unknown]> {
  if (!can(grants, "users.manage")) return [403, { error: "You can’t manage people." }];
  const audit = (action: string, id: string, after: object, reason: string | null = null) => db.query(
    `INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId",after,reason)
     VALUES (gen_random_uuid()::text,$1,$2,$3,'people',$4,$5,$6)`,
    [institutionId, userId, action, id, JSON.stringify(after), reason]);

  if (kind === "list") {
    const like = `%${text(b.q, 60).replace(/[\\%_]/g, "\\$&")}%`;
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
    const rows = kind === "students" ? [b] : parseCsv(typeof b.csv === "string" && b.csv.length <= 200_000 ? b.csv : "");
    if (!rows.length || rows.length > 500) return [400, { error: "Send 1 to 500 students, with a header row." }];
    const programmes = (await db.query('SELECT id, code, levels FROM "Programme"')).rows;
    const matrics = rows.map((r) => text(r.matricNo, 40).toUpperCase());
    const taken = new Set((await db.query('SELECT "matricNo" FROM "Student" WHERE "matricNo" = ANY($1)', [matrics])).rows.map((r) => r.matricNo));
    const errors: string[] = [];
    const clean = rows.map((r, i) => {
      const matricNo = matrics[i], fullName = text(r.fullName), level = text(r.level, 20);
      const p = programmes.find((x) => x.code === text(r.programmeCode, 20).toUpperCase());
      const year = Number(r.admissionYear);
      const problem = !matricNo || !fullName ? "needs a matric number and name"
        : taken.has(matricNo) ? `${matricNo} is already registered`
        : matrics.indexOf(matricNo) !== i ? `${matricNo} appears twice`
        : !p ? "has an unknown programme code"
        : !p.levels.includes(level) ? `level must be one of: ${p.levels.join(", ")}`
        : !Number.isInteger(year) || year < 1950 || year > 2100 ? "needs an admission year" : "";
      if (problem) errors.push(`Row ${i + 1} ${problem}.`);
      return { programmeId: p?.id, matricNo, fullName, level, admissionYear: year,
        admissionNo: text(r.admissionNo, 40) || null, email: text(r.email) || null, phone: text(r.phone, 30) || null };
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
    const reason = text(b.reason, 500), matric = text(b.matricNo, 40).toUpperCase();
    if (!STATUS.includes(b.status) || !reason) return [400, { error: "Choose a status and give a reason." }];
    const old = (await db.query('SELECT id, status FROM "Student" WHERE "matricNo"=$1 FOR UPDATE', [matric])).rows[0];
    if (!old) return [404, { error: "No student has that matric number." }];
    await db.query('UPDATE "Student" SET status=$1 WHERE id=$2', [b.status, old.id]);
    await audit("students.status", old.id, { from: old.status, to: b.status }, reason);
    return [200, { ok: true }];
  }

  const id = randomUUID();
  if (kind === "lecturers") {
    const staffNo = text(b.staffNo, 40).toUpperCase(), fullName = text(b.fullName);
    const unit = (await db.query(`SELECT id FROM "OrgUnit" WHERE id=$1 AND type<>'CAMPUS'`, [text(b.orgUnitId)])).rows[0];
    if (!staffNo || !fullName || !unit) return [400, { error: "Enter a staff number, name and department." }];
    await db.query('INSERT INTO "Lecturer" VALUES ($1,$2,$3,$4,$5,$6)', [id, institutionId, unit.id, staffNo, fullName, text(b.email) || null]);
  } else {
    try {
      await db.query('INSERT INTO "Allocation" VALUES ($1,$2,$3,$4)', [institutionId, text(b.termId), text(b.courseId), text(b.lecturerId)]);
    } catch (e: any) {
      if (e.code === "23503") return [400, { error: "Choose a semester, course and lecturer." }];
      throw e;
    }
  }
  await audit(`${kind}.create`, id, b);
  return [201, { id }];
}
