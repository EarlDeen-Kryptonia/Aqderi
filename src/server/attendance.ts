import { randomBytes, randomUUID } from "node:crypto";
import { totp, verifyTotp, hashToken } from "./auth.ts";
import { z } from "zod";
import type { Db, Reply } from "./http.ts";
import { optional, parse, required } from "./input.ts";

export type AttendKind = "start" | "live" | "end" | "mark" | "attend" | "mine";
const no = (status: number, error: string): Reply => [status, { error }];
const request = {
  sessionId: optional(100), termId: optional(100), courseId: optional(100), code: optional(6), deviceId: optional(100),
  minutes: z.coerce.number().catch(30),
};

/** Call inside the tenant transaction. */
export async function attendance(db: Db, inst: string, userId: string, kind: AttendKind, body: unknown): Promise<Reply> {
  const b = parse(request, body, "Check the details.");
  const q = async (sql: string, p: unknown[]) => (await db.query(sql, p)).rows;

  if (kind === "attend" || kind === "mine") {
    const [me] = await q('SELECT id FROM "Student" WHERE "userId"=$1 FOR UPDATE', [userId]);
    if (!me) return no(403, "Only students can do this.");
    if (kind === "mine") return [200, { courses: await q(
      `SELECT c.code, t.name AS term,
         count(*) FILTER (WHERE a.state='CONFIRMED' AND a.status IN ('PRESENT','LATE'))::int AS attended,
         count(*) FILTER (WHERE a.state='CONFIRMED' AND a.status<>'EXCUSED')::int AS held,
         count(*) FILTER (WHERE a.state<>'CONFIRMED')::int AS unconfirmed
       FROM "Attendance" a JOIN "ClassSession" s ON s.id=a."sessionId" JOIN "Course" c ON c.id=s."courseId"
       JOIN "Term" t ON t.id=s."termId" WHERE a."studentId"=$1 AND s."endedAt" IS NOT NULL
       GROUP BY c.code, t.name ORDER BY c.code`, [me.id]) }];

    // A typed PIN has no session id, so try every open class the student is registered for.
    const open = await q(
      `SELECT s.id, s.secret, now() > s."startedAt" + interval '15 minutes' AS late FROM "ClassSession" s
       JOIN "Registration" r ON r."termId"=s."termId" AND r."courseId"=s."courseId" AND r."studentId"=$1
       WHERE s."endedAt" IS NULL AND s."closesAt">now() AND ($2='' OR s.id=$2)`, [me.id, b.sessionId]);
    if (!open.length) return no(404, "No attendance is open for your courses.");
    const flag = (sessionId: string, type: string) => db.query(
      'INSERT INTO "VerificationEvent"("institutionId","sessionId","studentId",type) VALUES ($1,$2,$3,$4)',
      [inst, sessionId, me.id, type]);
    const [{ tries }] = await q(`SELECT count(*)::int AS tries FROM "VerificationEvent"
      WHERE "studentId"=$1 AND "sessionId"=$2 AND type='WRONG_CODE'`, [me.id, open[0].id]);
    if (tries >= 5) return no(429, "Too many wrong codes. Ask your lecturer to mark you.");
    const s = open.find((x) => verifyTotp(Buffer.from(x.secret, "base64"), b.code) !== null);
    if (!s) { await flag(open[0].id, "WRONG_CODE"); return no(400, "That code is wrong or has expired."); }

    const device = b.deviceId ? hashToken(b.deviceId) : null;
    const [shared] = await q('SELECT 1 FROM "Attendance" WHERE "sessionId"=$1 AND "deviceHash"=$2 AND "studentId"<>$3', [s.id, device, me.id]);
    const [last] = await q('SELECT "deviceHash" AS d FROM "Attendance" WHERE "studentId"=$1 AND "deviceHash" IS NOT NULL ORDER BY "markedAt" DESC LIMIT 1', [me.id]);
    // A flag asks for review. It never marks anyone absent or dishonest.
    const state = shared || !device ? "PENDING" : "CONFIRMED";
    const saved = await q(`INSERT INTO "Attendance" VALUES ($1,$2,$3,$4,$5,'CODE',$6)
      ON CONFLICT DO NOTHING RETURNING status`, [inst, s.id, me.id, s.late ? "LATE" : "PRESENT", state, device]);
    if (!saved.length) { await flag(s.id, "DUPLICATE"); return no(409, "You have already been recorded."); }
    if (shared) await flag(s.id, "SHARED_DEVICE");
    if (last && last.d !== device) await flag(s.id, "NEW_DEVICE");
    return [201, { status: saved[0].status, state }];
  }

  const [lecturer] = await q('SELECT id FROM "Lecturer" WHERE "userId"=$1', [userId]);
  if (!lecturer) return no(403, "Only lecturers can do this.");

  if (kind === "start") {
    const minutes = Math.min(Math.max(b.minutes || 30, 1), 180);
    const [slot] = await q('SELECT 1 FROM "Allocation" WHERE "termId"=$1 AND "courseId"=$2 AND "lecturerId"=$3',
      [b.termId, b.courseId, lecturer.id]);
    if (!slot) return no(403, "You are not assigned to this course.");
    const id = randomUUID();
    const made = await q(`INSERT INTO "ClassSession"(id,"institutionId","termId","courseId","lecturerId",secret,"closesAt")
      VALUES ($1,$2,$3,$4,$5,$6, now() + make_interval(mins => $7)) ON CONFLICT DO NOTHING RETURNING id`,
      [id, inst, b.termId, b.courseId, lecturer.id, randomBytes(20).toString("base64"), minutes]);
    return made.length ? [201, { sessionId: id }] : no(409, "Attendance for this course is already open.");
  }

  const [s] = await q(`SELECT * FROM "ClassSession" WHERE id=$1 AND "lecturerId"=$2 FOR UPDATE`, [b.sessionId, lecturer.id]);
  if (!s) return no(404, "That class was not found.");

  if (kind === "live") {
    const records = await q(`SELECT st."matricNo", st."fullName", a.status, a.state FROM "Attendance" a
      JOIN "Student" st ON st.id=a."studentId" WHERE a."sessionId"=$1 ORDER BY a."markedAt" DESC`, [s.id]);
    const flags = await q(`SELECT st."matricNo", e.type FROM "VerificationEvent" e
      JOIN "Student" st ON st.id=e."studentId" WHERE e."sessionId"=$1 ORDER BY e.id DESC LIMIT 50`, [s.id]);
    const accepting = !s.endedAt && new Date(s.closesAt) > new Date();
    return [200, { code: accepting ? totp(Buffer.from(s.secret, "base64")) : null, records, flags }];
  }
  if (kind === "end") {
    await db.query('UPDATE "ClassSession" SET "endedAt"=now() WHERE id=$1 AND "endedAt" IS NULL', [s.id]);
    await db.query(`INSERT INTO "Attendance" SELECT $1,$2,r."studentId",'ABSENT','CONFIRMED','SYSTEM'
      FROM "Registration" r WHERE r."termId"=$3 AND r."courseId"=$4 ON CONFLICT DO NOTHING`, [inst, s.id, s.termId, s.courseId]);
    return [200, { ok: true }];
  }
  const invalid = "Enter a registered matric number, a status and a reason.";
  const m = parse({ matricNo: required(40).toUpperCase(), reason: required(300),
    status: z.enum(["PRESENT", "LATE", "ABSENT", "EXCUSED"]) }, body, invalid);
  const [st] = await q(`SELECT st.id, a.status, a.state FROM "Student" st JOIN "Registration" r ON r."studentId"=st.id
    AND r."termId"=$2 AND r."courseId"=$3 LEFT JOIN "Attendance" a ON a."studentId"=st.id AND a."sessionId"=$4
    WHERE st."matricNo"=$1`, [m.matricNo, s.termId, s.courseId, s.id]);
  if (!st) return no(400, invalid);
  await db.query(`INSERT INTO "Attendance" VALUES ($1,$2,$3,$4,'CONFIRMED','MANUAL')
    ON CONFLICT ("sessionId","studentId") DO UPDATE SET status=$4, state='CONFIRMED', method='MANUAL'`, [inst, s.id, st.id, m.status]);
  await db.query(`INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId",before,after,reason)
    VALUES (gen_random_uuid()::text,$1,$2,'attendance.manual','Attendance',$3,$4,$5,$6)`,
    [inst, userId, `${s.id}:${st.id}`, JSON.stringify({ status: st.status, state: st.state }), JSON.stringify({ status: m.status }), m.reason]);
  return [200, { ok: true }];
}
