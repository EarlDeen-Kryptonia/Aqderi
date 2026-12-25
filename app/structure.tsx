"use client";
import { FormEvent, useEffect, useState } from "react";

type Unit = { id: string; parentId: string | null; type: string; name: string; code: string };
type Programme = { id: string; orgUnitId: string; name: string; code: string; qualification: string; levels: string[] };
type Api = (path: string, body?: object) => Promise<any>;

export default function Structure({ api }: { api: Api }) {
  const [data, setData] = useState<{ units: Unit[]; programmes: Programme[] }>();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);
  const load = () => api("/api/structure").then(setData).catch((e) => setError(e.message));
  useEffect(() => { load(); }, []);

  const save = (path: string) => async (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const form = e.currentTarget;
    setBusy(true); setError("");
    try { await api(path, Object.fromEntries(new FormData(form))); form.reset(); await load(); }
    catch (err) { setError((err as Error).message); }
    setBusy(false);
  };

  if (!data) return <p role="status">{error || "Loading your structure"}</p>;
  const tree = (parentId: string | null) => (
    <ul className="tree">
      {data.units.filter((u) => u.parentId === parentId).map((u) => (
        <li key={u.id}>
          <strong>{u.name}</strong> <small>{u.type.toLowerCase()}, {u.code}</small>
          {data.programmes.filter((p) => p.orgUnitId === u.id).map((p) =>
            <small key={p.id}>{p.qualification} {p.name}: {p.levels.join(", ")}</small>)}
          {tree(u.id)}
        </li>
      ))}
    </ul>
  );
  const options = data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>);

  return (
    <section>
      {error && <p role="alert" className="error">{error}</p>}
      {data.units.length ? tree(null) : <p>Start by adding a faculty, school or campus.</p>}
      <form onSubmit={save("/api/units")} aria-label="Add unit">
        <h2>Add a unit</h2>
        <label>Type<select name="type">
          <option value="FACULTY">Faculty</option><option value="SCHOOL">School</option>
          <option value="DEPARTMENT">Department</option><option value="CAMPUS">Campus</option></select></label>
        <label>Inside<select name="parentId"><option value="">The institution</option>{options}</select></label>
        <label>Name<input name="name" required /></label>
        <label>Code<input name="code" required maxLength={20} /></label>
        <button disabled={busy}>Add unit</button>
      </form>
      <form onSubmit={save("/api/programmes")} aria-label="Add programme">
        <h2>Add a programme</h2>
        <label>Department<select name="parentId" required>{options}</select></label>
        <label>Name<input name="name" required /></label>
        <label>Code<input name="code" required maxLength={20} /></label>
        <label>Qualification<input name="qualification" required placeholder="B.Sc, ND, HND, NCE" /></label>
        <label>Levels<input name="levels" required placeholder="ND I, ND II" /><small>Separate levels with commas.</small></label>
        <button disabled={busy}>Add programme</button>
      </form>
    </section>
  );
}
