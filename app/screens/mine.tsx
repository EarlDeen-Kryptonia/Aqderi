// The home screen for students and lecturers: their own courses.
import { useCallback, useEffect, useRef, useState } from "react";
import { api } from "../lib/api";
import { whereAmI } from "../lib/location";
import LiveClass from "./live-class";

type Course = { courseId: string; termId: string; code: string; title: string; term: string; students: number };
type History = { code: string; term: string; attended: number; held: number; unconfirmed: number };

// Why a record is waiting, in words for the student.
const waiting: Record<string, string> = {
  OTHER_PHONE: "This is not the phone registered to you. Show your ID card to your lecturer.",
  OTHERS_PHONE: "This phone is registered to another student. Show your ID card to your lecturer.",
  SHARED_DEVICE: "Someone else already used this phone. Show your ID card to your lecturer.",
  NO_DEVICE: "Your phone could not be recognised. Show your ID card to your lecturer.",
  NO_LOCATION: "Your location wasn’t shared. Allow it and send the PIN again, or ask your lecturer to confirm you.",
  IMPRECISE_LOCATION: "Your location isn’t exact enough. Move near a window and send the PIN again, or ask your lecturer to confirm you.",
  FAR_FROM_CLASS: "You seem to be away from the class. If you are in it, ask your lecturer to confirm you.",
};

const deviceId = () => {
  try {
    const id = localStorage.getItem("device") ?? crypto.randomUUID();
    localStorage.setItem("device", id);
    return id;
  } catch { return ""; }
};

export default function Mine({ student }: { student: boolean }) {
  const [courses, setCourses] = useState<Course[]>([]);
  const [history, setHistory] = useState<History[]>([]);
  const [open, setOpen] = useState("");
  const [message, setMessage] = useState("");
  const scanned = useRef(false);

  const run = useCallback(async (work: () => Promise<void>) => {
    try { setMessage(""); await work(); } catch (e) { setMessage((e as Error).message); }
  }, []);
  const attend = useCallback((code: string, sessionId = "") => run(async () => {
    setMessage("Checking your location…");
    const place = await whereAmI();
    const r = await api("/api/attend", { code, sessionId, deviceId: deviceId(), ...place });
    setMessage(r.state !== "PENDING" ? "Attendance recorded."
      : `Not confirmed yet. ${waiting[r.reason] ?? "Ask your lecturer to confirm you."}`);
  }), [run]);

  useEffect(() => {
    void run(async () => {
      setCourses((await api("/api/my-courses")).courses);
      if (student) setHistory((await api("/api/my-attendance")).courses);
    });
    // Arriving from a scanned QR code marks attendance once.
    const link = /^#mark=([\w-]+)\.(\d{6})$/.exec(location.hash);
    if (student && link && !scanned.current) {
      scanned.current = true;
      window.history.replaceState(null, "", location.pathname);
      void attend(link[2], link[1]);
    }
  }, [student, run, attend]);

  return (
    <section>
      {message && <p role="status" className="note">{message}</p>}
      {student && <form onSubmit={(e) => {
        e.preventDefault();
        void attend(String(new FormData(e.currentTarget).get("code")));
      }}>
        <label>Class PIN<input className="pin" name="code" required onFocus={() => void whereAmI()} inputMode="numeric" pattern="\d{6}" maxLength={6} /></label>
        <button>Mark me present</button>
        <small>Your location is checked once, to confirm you are in class. It is not saved. Use your own phone if you have one, because the app remembers it.</small>
      </form>}

      {open && <LiveClass sessionId={open} run={run} ended={() => setOpen("")} />}

      <ul className="tree">{courses.map((c) => {
        const h = history.find((x) => x.code === c.code && x.term === c.term);
        return <li key={c.code + c.term}><strong>{c.code}</strong> {c.title}
          <small>{c.term}{!student && `, ${c.students} students`}</small>
          {h && <small>{h.held ? `${Math.round((100 * h.attended) / h.held)}% (${h.attended} of ${h.held})` : "No confirmed classes yet"}{h.unconfirmed > 0 && `, ${h.unconfirmed} unconfirmed`}</small>}
          {!student && !open && <button onClick={() => run(async () => {
            setMessage("Finding the class location…");
            const place = await whereAmI();
            setOpen((await api("/api/classes", { termId: c.termId, courseId: c.courseId, minutes: 30, ...place })).sessionId);
            setMessage("");
          })}>Start attendance</button>}
        </li>;
      })}</ul>
      {!courses.length && <p>No courses yet. Ask your department to register or assign you.</p>}
    </section>
  );
}
