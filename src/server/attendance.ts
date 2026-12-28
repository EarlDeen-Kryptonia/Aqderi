import { randomBytes, randomUUID } from "node:crypto";
import { totp, verifyTotp, hashToken } from "./auth.ts";
import { z } from "zod";
import type { Db, Reply } from "./http.ts";
import { optional, parse, required } from "./input.ts";
import { MAX_ACCURACY, placeProblem, readPlace } from "./location.ts";
import { deviceCookie, phoneProblem } from "./device.ts";

export type AttendKind = "start" | "place" | "live" | "end" | "mark" | "attend" | "mine";
// Holds that trying again must not clear. Only the lecturer can.
const FOR_LECTURER = ["SHARED_DEVICE", "OTHERS_PHONE", "OTHER_PHONE", "NO_DEVICE", "SPOT_CHECK"];
// Reasons shown beside a waiting record.
const REASONS = [...FOR_LECTURER, "NO_LOCATION", "IMPRECISE_LOCATION", "FAR_FROM_CLASS"];
const no = (status: number, error: string): Reply => [status, { error }];
const request = {
  sessionId: optional(100), termId: optional(100), courseId: optional(100), code: optional(6), deviceId: optional(100),
  minutes: z.coerce.number().catch(30),
};

/** How many to check: one in twenty, never fewer than 3 or more than 10. */
const spotChecks = (approved: number) => Math.min(10, Math.max(3, Math.ceil(approved / 20)));

/** A class position too vague to compare against is no position. */
const roomPlace = (body: unknown) => {
  const place = readPlace(body);
  return place && place.accuracy <= MAX_ACCURACY ? place : null;
};

/** Call inside the tenant transaction. */
export async function attendance(db: Db, inst: string, userId: string, kind: AttendKind, body: unknown, cookie = ""): Promise<Reply> {
  const b = parse(request, body, "Check the details.");
  const q = async (sql: string, p: unknown[]) => (await db.query(sql, p)).rows;

  if (kind === "attend" || kind === "mine") {
    const [me] = await q('SELECT id, "deviceHash" AS phone FROM "Student" WHERE "userId"=$1 FOR UPDATE', [userId]);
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
      `SELECT s.id, s.secret, s.lat, s.lng, s.accuracy, now() > s."startedAt" + interval '15 minutes' AS late FROM "ClassSession" s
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

    const id = cookie || b.deviceId;
    const device = id ? hashToken(id) : null;
    const [owner] = await q('SELECT 1 FROM "Student" WHERE "deviceHash"=$1 AND id<>$2', [device, me.id]);
    const [used] = await q('SELECT 1 FROM "Attendance" WHERE "sessionId"=$1 AND "deviceHash"=$2 AND "studentId"<>$3', [s.id, device, me.id]);
    const phone = phoneProblem({ device, registered: me.phone, owner: !!owner, used: !!used });
    const where = placeProblem(readPlace(s), readPlace(body));
    // A hold asks the lecturer to check. It never marks anyone absent or dishonest.
    const state = phone || where ? "PENDING" : "CONFIRMED";
    const reason = phone ?? where;
    // A student's first approved mark registers their phone.
    const register = () => state === "CONFIRMED" && !me.phone
      ? db.query('UPDATE "Student" SET "deviceHash"=$2 WHERE id=$1', [me.id, device]) : null;
    const reply = (code: number, status: string): Reply => [code, { status, state, reason }, deviceCookie(id)];

    const [mine] = await q('SELECT status, state, method FROM "Attendance" WHERE "sessionId"=$1 AND "studentId"=$2', [s.id, me.id]);
    if (mine) {
      // Someone who is waiting only because of their location may try again.
      const [held] = await q('SELECT 1 FROM "VerificationEvent" WHERE "sessionId"=$1 AND "studentId"=$2 AND type = ANY($3)',
        [s.id, me.id, FOR_LECTURER]);
      if (mine.method !== "CODE" || mine.state !== "PENDING" || held) {
        await flag(s.id, "DUPLICATE");
        return no(409, "You have already been recorded.");
      }
      if (state === "CONFIRMED") {
        await db.query(`UPDATE "Attendance" SET state=$3, "deviceHash"=$4 WHERE "sessionId"=$1 AND "studentId"=$2`, [s.id, me.id, state, device]);
        await register();
      } else if (phone) await flag(s.id, phone);
      return reply(200, mine.status);
    }
    const status = s.late ? "LATE" : "PRESENT";
    await db.query(`INSERT INTO "Attendance" VALUES ($1,$2,$3,$4,$5,'CODE',$6)`, [inst, s.id, me.id, status, state, device]);
    if (phone) await flag(s.id, phone);
    if (where) await flag(s.id, where);
    await register();
    return reply(201, status);
  }

  const [lecturer] = await q('SELECT id FROM "Lecturer" WHERE "userId"=$1', [userId]);
  if (!lecturer) return no(403, "Only lecturers can do this.");

  if (kind === "start") {
    const minutes = Math.min(Math.max(b.minutes || 30, 1), 180);
    const [slot] = await q('SELECT 1 FROM "Allocation" WHERE "termId"=$1 AND "courseId"=$2 AND "lecturerId"=$3',
      [b.termId, b.courseId, lecturer.id]);
    if (!slot) return no(403, "You are not assigned to this course.");
    const id = randomUUID();
    const room = roomPlace(body);
    const made = await q(`INSERT INTO "ClassSession"(id,"institutionId","termId","courseId","lecturerId",secret,"closesAt",lat,lng,accuracy)
      VALUES ($1,$2,$3,$4,$5,$6, now() + make_interval(mins => $7), $8,$9,$10) ON CONFLICT DO NOTHING RETURNING id`,
      [id, inst, b.termId, b.courseId, lecturer.id, randomBytes(20).toString("base64"), minutes,
        room?.lat ?? null, room?.lng ?? null, room?.accuracy ?? null]);
    if (made.length) return [201, { sessionId: id }];
    // A lecturer who reloaded the page gets their open class back.
    const [mine] = await q('SELECT id FROM "ClassSession" WHERE "termId"=$1 AND "courseId"=$2 AND "lecturerId"=$3 AND "endedAt" IS NULL',
      [b.termId, b.courseId, lecturer.id]);
    return mine ? [200, { sessionId: mine.id }] : no(409, "Attendance for this course is already open.");
  }

  const [s] = await q(`SELECT * FROM "ClassSession" WHERE id=$1 AND "lecturerId"=$2 FOR UPDATE`, [b.sessionId, lecturer.id]);
  if (!s) return no(404, "That class was not found.");

  if (kind === "place") {
    const room = roomPlace(body);
    if (!room) return no(400, "Your location is not exact enough. Move near a window and try again.");
    // Set once, so a class cannot be moved to where an absent student is.
    await db.query('UPDATE "ClassSession" SET lat=$2, lng=$3, accuracy=$4 WHERE id=$1 AND lat IS NULL AND "endedAt" IS NULL',
      [s.id, room.lat, room.lng, room.accuracy]);
    return [200, { ok: true }];
  }
  if (kind === "live") {
    // Students waiting for a decision come first, with the reason.
    const records = await q(`SELECT st."matricNo", st."fullName", a.status, a.state,
        ARRAY(SELECT DISTINCT e.type FROM "VerificationEvent" e WHERE a.state<>'CONFIRMED' AND e."sessionId"=a."sessionId"
          AND e."studentId"=a."studentId" AND e.type = ANY($2)) AS reasons
      FROM "Attendance" a JOIN "Student" st ON st.id=a."studentId" WHERE a."sessionId"=$1
      ORDER BY a.state='CONFIRMED', a."markedAt" DESC`, [s.id, REASONS]);
    // A spot check is the only live reason for a record it picked. Earlier flags are history.
    for (const r of records) if (r.reasons.includes("SPOT_CHECK")) r.reasons = ["SPOT_CHECK"];
    const [checked] = await q(`SELECT 1 FROM "VerificationEvent" WHERE "sessionId"=$1 AND type='SPOT_CHECK' LIMIT 1`, [s.id]);
    const flags = await q(`SELECT st."matricNo", e.type FROM "VerificationEvent" e
      JOIN "Student" st ON st.id=e."studentId" WHERE e."sessionId"=$1 ORDER BY e.id DESC LIMIT 50`, [s.id]);
    const accepting = !s.endedAt && new Date(s.closesAt) > new Date();
    return [200, { code: accepting ? totp(Buffer.from(s.secret, "base64")) : null, checksLocation: s.lat !== null, spotChecked: !!checked, records, flags }];
  }
  if (kind === "end") {
    const [{ waiting }] = await q(`SELECT count(*)::int AS waiting FROM "Attendance" WHERE "sessionId"=$1 AND state='PENDING'`, [s.id]);
    if (waiting && !s.endedAt) return no(409, "Confirm or reject the waiting students first.");
    // Before the class ends, marking closes and a few approved students are picked for an ID check.
    const [done] = await q(`SELECT 1 FROM "VerificationEvent" WHERE "sessionId"=$1 AND type='SPOT_CHECK' LIMIT 1`, [s.id]);
    if (!done && !s.endedAt) {
      const approved = `"sessionId"=$1 AND method='CODE' AND state='CONFIRMED' AND status IN ('PRESENT','LATE')`;
      const [{ total }] = await q(`SELECT count(*)::int AS total FROM "Attendance" WHERE ${approved}`, [s.id]);
      if (total) {
        const picked = await q(`UPDATE "Attendance" SET state='PENDING' WHERE "sessionId"=$1 AND "studentId" IN
          (SELECT "studentId" FROM "Attendance" WHERE ${approved} ORDER BY random() LIMIT $2) RETURNING "studentId"`,
          [s.id, spotChecks(total)]);
        for (const p of picked) {
          await db.query(`INSERT INTO "VerificationEvent"("institutionId","sessionId","studentId",type) VALUES ($1,$2,$3,'SPOT_CHECK')`,
            [inst, s.id, p.studentId]);
        }
        await db.query('UPDATE "ClassSession" SET "closesAt"=now() WHERE id=$1', [s.id]);
        return [200, { ended: false, check: picked.length }];
      }
    }
    // The class position is not needed once marking is over.
    await db.query('UPDATE "ClassSession" SET lat=NULL, lng=NULL, accuracy=NULL, "endedAt"=now() WHERE id=$1 AND "endedAt" IS NULL', [s.id]);
    await db.query(`INSERT INTO "Attendance" SELECT $1,$2,r."studentId",'ABSENT','CONFIRMED','SYSTEM'
      FROM "Registration" r WHERE r."termId"=$3 AND r."courseId"=$4 ON CONFLICT DO NOTHING`, [inst, s.id, s.termId, s.courseId]);
    return [200, { ended: true }];
  }
  const invalid = "Enter a registered matric number, a status and a reason.";
  const m = parse({ matricNo: required(40).toUpperCase(), reason: required(300),
    status: z.enum(["PRESENT", "LATE", "ABSENT", "EXCUSED"]), registerPhone: optional(3) }, body, invalid);
  const [st] = await q(`SELECT st.id, a.status, a.state, a.method, a."deviceHash" AS device FROM "Student" st JOIN "Registration" r ON r."studentId"=st.id
    AND r."termId"=$2 AND r."courseId"=$3 LEFT JOIN "Attendance" a ON a."studentId"=st.id AND a."sessionId"=$4
    WHERE st."matricNo"=$1`, [m.matricNo, s.termId, s.courseId, s.id]);
  if (!st) return no(400, invalid);
  await db.query(`INSERT INTO "Attendance" VALUES ($1,$2,$3,$4,'CONFIRMED','MANUAL')
    ON CONFLICT ("sessionId","studentId") DO UPDATE SET status=$4, state='CONFIRMED', method='MANUAL'`, [inst, s.id, st.id, m.status]);
  const own = st.method === "CODE" && st.device;
  // A rejected mark does not keep its phone registered.
  if (own && m.status === "ABSENT")
    await db.query('UPDATE "Student" SET "deviceHash"=NULL WHERE id=$1 AND "deviceHash"=$2', [st.id, st.device]);
  // The lecturer has seen the ID card and says the phone is the student's own.
  const moved = !!own && m.registerPhone === "yes" && st.state === "PENDING" && m.status !== "ABSENT";
  if (moved) {
    await db.query('UPDATE "Student" SET "deviceHash"=NULL WHERE "deviceHash"=$1 AND id<>$2', [st.device, st.id]);
    await db.query('UPDATE "Student" SET "deviceHash"=$2 WHERE id=$1', [st.id, st.device]);
  }
  await db.query(`INSERT INTO "AuditLog"(id,"institutionId","actorId",action,entity,"entityId",before,after,reason)
    VALUES (gen_random_uuid()::text,$1,$2,'attendance.manual','Attendance',$3,$4,$5,$6)`,
    [inst, userId, `${s.id}:${st.id}`, JSON.stringify({ status: st.status, state: st.state }), JSON.stringify({ status: m.status, ...(moved && { registeredPhone: true }) }), m.reason]);
  return [200, { ok: true }];
}
