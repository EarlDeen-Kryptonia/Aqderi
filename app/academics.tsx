"use client";
import { FormEvent, ReactNode, useEffect, useState } from "react";

type Data = {
  units: { id: string; name: string; type: string }[];
  sessions: { id: string; name: string; startsOn: string; endsOn: string }[];
  terms: { id: string; sessionId: string; name: string; startsOn: string; endsOn: string }[];
  courses: { id: string; code: string; title: string; units: number; level: string; category: string; kind: string }[];
};
type Api = (path: string, body?: object) => Promise<any>;

const Input = ({ label, ...p }: { label: string } & React.InputHTMLAttributes<HTMLInputElement>) =>
  <label>{label}<input required {...p} /></label>;
const Pick = ({ label, name, children }: { label: string; name: string; children: ReactNode }) =>
  <label>{label}<select name={name} required>{children}</select></label>;
const word = (w: string) => w[0] + w.slice(1).toLowerCase();

export default function Academics({ api }: { api: Api }) {
  const [data, setData] = useState<Data>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api("/api/academics").then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const form = (path: string, title: string, fields: ReactNode) => (
    <form aria-label={title} onSubmit={async (e: FormEvent<HTMLFormElement>) => {
      e.preventDefault();
      const el = e.currentTarget;
      setBusy(true); setError("");
      try { await api(path, Object.fromEntries(new FormData(el))); el.reset(); await load(); }
      catch (err) { setError((err as Error).message); }
      setBusy(false);
    }}>
      <h2>{title}</h2>{fields}<button disabled={busy}>{title}</button>
    </form>
  );

  if (!data) return <p role="status">{error || "Loading academic records"}</p>;
  const dates = <><Input label="Starts" name="startsOn" type="date" /><Input label="Ends" name="endsOn" type="date" /></>;
  return (
    <section>
      {error && <p role="alert" className="error">{error}</p>}
      <ul className="tree">{data.sessions.map((s) => <li key={s.id}>
        <strong>{s.name}</strong><small>{s.startsOn} to {s.endsOn}</small>
        {data.terms.filter((t) => t.sessionId === s.id).map((t) => <small key={t.id}>{t.name}: {t.startsOn} to {t.endsOn}</small>)}
      </li>)}</ul>
      <ul className="tree">{data.courses.map((c) => <li key={c.id}>
        <strong>{c.code}</strong> {c.title}
        <small>Level {c.level}, {c.units} units, {word(c.category)} {c.kind.toLowerCase()}</small>
      </li>)}</ul>
      {form("/api/sessions", "Add session", <><Input label="Name" name="name" placeholder="2026/2027" />{dates}</>)}
      {data.sessions.length > 0 && form("/api/terms", "Add semester", <>
        <Pick label="Session" name="sessionId">{data.sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Pick>
        <Input label="Name" name="name" placeholder="First semester" />{dates}</>)}
      {data.units.some((u) => u.type !== "CAMPUS") ? form("/api/courses", "Add course", <>
        <Pick label="Department" name="orgUnitId">{data.units.filter((u) => u.type !== "CAMPUS").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Pick>
        <Input label="Course code" name="code" maxLength={20} />
        <Input label="Title" name="title" />
        <Input label="Units" name="units" type="number" min={0} max={30} />
        <Input label="Level" name="level" placeholder="100, ND I, NCE II" />
        <Pick label="Category" name="category">{["CORE", "ELECTIVE", "GENERAL"].map((v) => <option key={v} value={v}>{word(v)}</option>)}</Pick>
        <Pick label="Format" name="kind">{["LECTURE", "PRACTICAL", "TUTORIAL", "SEMINAR", "WORKSHOP"].map((v) => <option key={v} value={v}>{word(v)}</option>)}</Pick>
      </>) : <p>Add a department under Structure before adding courses.</p>}
    </section>
  );
}
