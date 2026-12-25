"use client";
import { FormEvent, useEffect, useState } from "react";
import QRCode from "qrcode";

type Api = (path: string, body?: object) => Promise<any>;
const deviceId = () => {
  try {
    const id = localStorage.getItem("device") ?? crypto.randomUUID();
    localStorage.setItem("device", id);
    return id;
  } catch { return ""; }
};

export default function Mine({ api, student }: { api: Api; student: boolean }) {
  const [courses, setCourses] = useState<any[]>([]);
  const [history, setHistory] = useState<any[]>([]);
  const [open, setOpen] = useState("");
  const [live, setLive] = useState<any>();
  const [qr, setQr] = useState("");
  const [message, setMessage] = useState("");

  const run = async (work: () => Promise<void>) => {
    try { setMessage(""); await work(); } catch (e) { setMessage((e as Error).message); }
  };
  const load = () => run(async () => {
    setCourses((await api("/api/my-courses")).courses);
    if (student) setHistory((await api("/api/my-attendance")).courses);
  });
  const attend = (code: string, sessionId = "") => run(async () => {
    const r = await api("/api/attend", { code, sessionId, deviceId: deviceId() });
    setMessage(r.state === "PENDING" ? "Recorded, waiting for your lecturer to confirm." : "Attendance recorded.");
  });

  useEffect(() => {
    load();
    const scanned = /^#mark=([\w-]+)\.(\d{6})$/.exec(location.hash);
    if (student && scanned) { history_clear(); attend(scanned[2], scanned[1]); }
  }, []);
  const history_clear = () => window.history.replaceState(null, "", location.pathname);

  const refresh = () => run(async () => {
    const data = await api("/api/classes/live", { sessionId: open });
    setLive(data);
    setQr(data.code ? await QRCode.toDataURL(`${location.origin}/#mark=${open}.${data.code}`, { width: 280 }) : "");
  });
  useEffect(() => {
    if (!open) return;
    refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [open]);

  const submit = (work: (d: any) => Promise<void>) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    work(Object.fromEntries(new FormData(e.currentTarget)));
  };

  return (
    <section>
      {message && <p role="status" className="note">{message}</p>}
      {student && <form onSubmit={submit((d) => attend(d.code))}>
        <label>Class PIN<input name="code" required inputMode="numeric" pattern="\d{6}" maxLength={6} /></label>
        <button>Mark me present</button>
      </form>}

      {open && live && <section>
        <h2>{live.code ? "Attendance is open" : "Attendance has closed"}</h2>
        {qr && <img src={qr} alt="QR code for students to scan" style={{ maxWidth: "100%" }} />}
        {live.code && <p className="key">PIN {live.code}</p>}
        <p>{live.records.length} recorded</p>
        <ul>{live.records.map((r: any) => <li key={r.matricNo}><span>{r.fullName}<small>{r.matricNo}</small></span>
          <span>{r.status.toLowerCase()}{r.state !== "CONFIRMED" && ", " + r.state.toLowerCase()}</span></li>)}</ul>
        {live.flags.length > 0 && <><h2>To review</h2><ul className="tree">{live.flags.map((f: any, i: number) =>
          <li key={i}>{f.matricNo}: {f.type.replaceAll("_", " ").toLowerCase()}</li>)}</ul></>}
        <form onSubmit={submit((d) => run(async () => { await api("/api/classes/mark", { ...d, sessionId: open }); await refresh(); }))}>
          <label>Matric number<input name="matricNo" required /></label>
          <label>Status<select name="status"><option>PRESENT</option><option>LATE</option><option>ABSENT</option><option>EXCUSED</option></select></label>
          <label>Reason<input name="reason" required /></label>
          <button>Mark manually</button>
        </form>
        <button onClick={() => run(async () => { await api("/api/classes/end", { sessionId: open }); setOpen(""); setLive(undefined); })}>End class</button>
      </section>}

      <ul className="tree">{courses.map((c) => {
        const h = history.find((x) => x.code === c.code && x.term === c.term);
        return <li key={c.code + c.term}><strong>{c.code}</strong> {c.title}
          <small>{c.term}{!student && `, ${c.students} students`}</small>
          {h && <small>{h.held ? `${Math.round((100 * h.attended) / h.held)}% (${h.attended} of ${h.held})` : "No confirmed classes yet"}{h.unconfirmed > 0 && `, ${h.unconfirmed} unconfirmed`}</small>}
          {!student && !open && <button onClick={() => run(async () => {
            const r = await api("/api/classes", { termId: c.termId, courseId: c.courseId, minutes: 30 });
            setOpen(r.sessionId);
          })}>Start attendance</button>}
        </li>;
      })}</ul>
      {!courses.length && <p>No courses yet. Ask your department to register or assign you.</p>}
    </section>
  );
}
