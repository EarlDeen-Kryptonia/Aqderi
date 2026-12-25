"use client";
import { FormEvent, ReactNode, useEffect, useState } from "react";

type Api = (path: string, body?: object) => Promise<any>;
const STATUS = ["ACTIVE", "DEFERRED", "SUSPENDED", "WITHDRAWN", "GRADUATED"];
const Input = ({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) =>
  <label>{label}<input required {...p} /></label>;
const Pick = ({ label, name, items }: { label: string; name: string; items: [string, string][] }) =>
  <label>{label}<select name={name} required>{items.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>;

export default function People({ api }: { api: Api }) {
  const [data, setData] = useState<any>();
  const [academic, setAcademic] = useState<any>();
  const [q, setQ] = useState("");
  const [message, setMessage] = useState({ error: "", note: "" });
  const [busy, setBusy] = useState(false);
  const fail = (e: Error) => setMessage({ error: e.message, note: "" });
  const load = () => api(`/api/people?q=${encodeURIComponent(q)}`).then(setData).catch(fail);
  useEffect(() => { load(); }, [q]);
  useEffect(() => { api("/api/academics").then(setAcademic).catch(fail); }, []);

  const form = (title: string, path: string, fields: ReactNode, body?: (f: FormData) => Promise<object>) => (
    <form aria-label={title} onSubmit={async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const el = e.currentTarget, f = new FormData(el);
      setBusy(true);
      try {
        const res = await api(path, body ? await body(f) : Object.fromEntries(f));
        el.reset(); setMessage({ error: "", note: res.code ? `Activation code: ${res.code}. Give it only to that person. It lasts 14 days.` : res.registered ? `Students registered: ${res.registered}` : res.added ? `Students added: ${res.added}` : "Saved." }); await load();
      } catch (err) { fail(err as Error); }
      setBusy(false);
    }}><h2>{title}</h2>{fields}<button disabled={busy}>{title}</button></form>
  );

  if (!data || !academic) return <p role="status">{message.error || "Loading people"}</p>;
  return (
    <section>
      <div style={{ position: "sticky", top: 0, background: "var(--paper)" }}>
        {message.error && <p role="alert" className="error">{message.error}</p>}
        {message.note && <p role="status" className="note">{message.note}</p>}
      </div>
      <Input label="Search students" required={false} value={q} onChange={(e) => setQ(e.target.value)} />
      <p>{data.total} found{data.total > 50 ? ", showing the first 50" : ""}</p>
      <ul className="tree">{data.students.map((s: any) => <li key={s.matricNo}>
        <strong>{s.fullName}</strong><small>{s.matricNo}, {s.programme} {s.level}, {s.status.toLowerCase()}</small></li>)}</ul>
      {form("Import students", "/api/students/import", <>
        <Input label="CSV file" name="file" type="file" accept=".csv,text/csv,text/comma-separated-values" />
        <small>Header row: matricNo, fullName, programmeCode, level, admissionYear. Optional: email, phone, admissionNo.</small>
      </>, async (f) => ({ csv: await (f.get("file") as File).text() }))}
      {form("Add student", "/api/students", <>
        <Input label="Matric number" name="matricNo" /><Input label="Full name" name="fullName" />
        <Input label="Programme code" name="programmeCode" /><Input label="Level" name="level" />
        <Input label="Admission year" name="admissionYear" type="number" /></>)}
      {form("Change student status", "/api/students/status", <>
        <Input label="Matric number" name="matricNo" />
        <Pick label="New status" name="status" items={STATUS.map((s) => [s, s.toLowerCase()])} />
        <Input label="Reason" name="reason" /></>)}
      {form("Create activation code", "/api/accounts/invite", <>
        <Pick label="For" name="kind" items={[["student", "Student"], ["lecturer", "Lecturer"]]} />
        <Input label="Matric or staff number" name="number" /></>)}
      {form("Register a class", "/api/registrations", <>
        <Pick label="Semester" name="termId" items={academic.terms.map((t: any) => [t.id, `${academic.sessions.find((s: any) => s.id === t.sessionId)?.name} ${t.name}`])} />
        <Pick label="Course" name="courseId" items={academic.courses.map((c: any) => [c.id, `${c.code} ${c.title}`])} />
        <Pick label="Programme" name="programmeId" items={data.programmes.map((p: any) => [p.id, p.name])} />
        <Input label="Level" name="level" /></>)}
      <h2>Lecturers</h2>
      <ul className="tree">{data.lecturers.map((l: any) => <li key={l.id}>{l.fullName}<small>{l.staffNo}</small></li>)}</ul>
      {form("Add lecturer", "/api/lecturers", <>
        <Input label="Staff number" name="staffNo" /><Input label="Full name" name="fullName" />
        <Pick label="Department" name="orgUnitId" items={academic.units.filter((u: any) => u.type !== "CAMPUS").map((u: any) => [u.id, u.name])} />
      </>)}
      <ul className="tree">{data.allocations.map((a: any, i: number) => <li key={i}>{a.code}: {a.fullName}<small>{a.term}</small></li>)}</ul>
      {form("Assign course", "/api/allocations", <>
        <Pick label="Semester" name="termId" items={academic.terms.map((t: any) => [t.id, `${academic.sessions.find((s: any) => s.id === t.sessionId)?.name} ${t.name}`])} />
        <Pick label="Course" name="courseId" items={academic.courses.map((c: any) => [c.id, `${c.code} ${c.title}`])} />
        <Pick label="Lecturer" name="lecturerId" items={data.lecturers.map((l: any) => [l.id, l.fullName])} />
      </>)}
    </section>
  );
}
