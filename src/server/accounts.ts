import { randomBytes, randomUUID } from "node:crypto";
import { hashPassword, hashToken } from "./auth.ts";
import { can, type Grant } from "./rbac.ts";
import { z } from "zod";
import { HttpError, type Db, type Reply } from "./http.ts";
import { email as emailAddress, optional, parse, password } from "./input.ts";

const PEOPLE = { student: ['"Student"', '"matricNo"'], lecturer: ['"Lecturer"', '"staffNo"'] } as const;
const audit = (db: Db, inst: string, actor: string, action: string, id: string) => db.query(
  `INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId")
   VALUES (gen_random_uuid()::text,$1,$2,$3,'account',$4)`, [inst, actor, action, id]);

export async function kindOf(db: Db, userId: string): Promise<"student" | "lecturer" | "admin"> {
  const r = (await db.query(`SELECT EXISTS(SELECT 1 FROM "Student" WHERE "userId"=$1) AS s,
    EXISTS(SELECT 1 FROM "Lecturer" WHERE "userId"=$1) AS l`, [userId])).rows[0];
  return r.s ? "student" : r.l ? "lecturer" : "admin";
}

/** Staff actions. Call inside the tenant transaction. */
export async function manage(db: Db, inst: string, userId: string, grants: Grant[],
  kind: "invite" | "register", body: unknown): Promise<Reply> {
  if (!can(grants, "users.manage")) return [403, { error: "You can’t manage people." }];
  if (kind === "invite") {
    const b = parse({ kind: z.enum(["student", "lecturer"]), number: optional(40).transform((s) => s.toUpperCase()) }, body, "No one has that number.", 404);
    const [table, column] = PEOPLE[b.kind];
    const row = (await db.query(`SELECT id, "userId" FROM ${table} WHERE ${column}=$1`, [b.number])).rows[0];
    if (!row) return [404, { error: "No one has that number." }];
    if (row.userId) return [409, { error: "That person already has an account." }];
    const code = randomBytes(8).toString("hex");
    await db.query(`INSERT INTO "Activation" VALUES ($1,$2,$3,$4, now() + interval '14 days')
      ON CONFLICT (kind,"personId") DO UPDATE SET "codeHash"=excluded."codeHash", "expiresAt"=excluded."expiresAt"`,
      [hashToken(code), inst, b.kind, row.id]);
    await audit(db, inst, userId, "account.invite", row.id);
    return [201, { code }];
  }
  const b = parse({ termId: optional(100), courseId: optional(100), programmeId: optional(100), level: optional(20) },
    body, "Check the class details.");
  const { rows } = await db.query(
    `INSERT INTO "Registration" SELECT $1, t.id, c.id, s.id FROM "Term" t, "Course" c, "Student" s
     WHERE t.id=$2 AND c.id=$3 AND s."programmeId"=$4 AND s.level=$5 AND s.status='ACTIVE'
     ON CONFLICT DO NOTHING RETURNING "studentId"`,
    [inst, b.termId, b.courseId, b.programmeId, b.level]);
  if (!rows.length) return [400, { error: "No new active students match that programme and level." }];
  await audit(db, inst, userId, "registration.class", b.courseId);
  return [201, { registered: rows.length }];
}

/** The code proves identity; an email already on record takes priority. Call inside the tenant transaction. */
export async function activate(db: Db, inst: string, body: unknown): Promise<Reply> {
  const b = parse({ password }, body, "Passwords need 12 to 128 characters.");
  const given = parse({ code: optional(16).transform((s) => s.toLowerCase()), email: optional(200).transform((s) => s.toLowerCase()) }, body, "That code is wrong or has expired.");
  const invite = (await db.query(`DELETE FROM "Activation" WHERE "codeHash"=$1 AND "expiresAt">now() RETURNING kind, "personId"`,
    [hashToken(given.code)])).rows[0];
  if (!invite) return [400, { error: "That code is wrong or has expired." }];
  const table = PEOPLE[invite.kind as keyof typeof PEOPLE][0];
  const person = (await db.query(`SELECT "fullName", email FROM ${table} WHERE id=$1`, [invite.personId])).rows[0];
  // Throwing rolls back, so the code stays usable.
  const wrongEmail = "Use the email address your institution has for you.";
  const { email } = parse({ email: emailAddress }, { email: person.email || given.email }, wrongEmail);
  if (email !== given.email) throw new HttpError(400, wrongEmail);
  const id = randomUUID();
  await db.query('INSERT INTO "User"(id,"institutionId",email,name,"passwordHash") VALUES ($1,$2,$3,$4,$5)',
    [id, inst, email, person.fullName, await hashPassword(b.password)]);
  await db.query(`UPDATE ${table} SET "userId"=$1 WHERE id=$2`, [id, invite.personId]);
  await audit(db, inst, id, "account.activate", invite.personId);
  return [201, { ok: true }];
}

/** Only the caller's own courses. */
export async function myCourses(db: Db, userId: string) {
  return (await db.query(
    `SELECT c.id AS "courseId", t.id AS "termId", c.code, c.title, t.name AS term, NULL::int AS students FROM "Student" s
       JOIN "Registration" r ON r."studentId"=s.id JOIN "Course" c ON c.id=r."courseId" JOIN "Term" t ON t.id=r."termId"
       WHERE s."userId"=$1
     UNION ALL
     SELECT c.id, t.id, c.code, c.title, t.name, (SELECT count(*)::int FROM "Registration" r WHERE r."termId"=a."termId" AND r."courseId"=a."courseId")
       FROM "Lecturer" l JOIN "Allocation" a ON a."lecturerId"=l.id JOIN "Course" c ON c.id=a."courseId" JOIN "Term" t ON t.id=a."termId"
       WHERE l."userId"=$1 ORDER BY 3`, [userId])).rows;
}
