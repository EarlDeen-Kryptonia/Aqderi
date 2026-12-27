import { useCallback, useState } from "react";
import { api } from "../lib/api";
import type { Academic, People as Directory } from "../lib/types";
import { useData } from "../lib/use-data";
import LecturerForms from "./people-lecturers";
import StudentForms from "./people-students";

export type Send = (path: string, data: FormData, form: HTMLFormElement, body?: (f: FormData) => Promise<object>) => void;
export type FormsProps = { data: Directory; academic: Academic; busy: boolean; send: Send };

const outcome = (res: { code?: string; registered?: number; added?: number }) =>
  res.code ? `Activation code: ${res.code}. Give it only to that person. It lasts 14 days.`
    : res.registered ? `Students registered: ${res.registered}` : res.added ? `Students added: ${res.added}` : "Saved.";

export default function People() {
  const [q, setQ] = useState("");
  const [message, setMessage] = useState({ error: "", note: "" });
  const [busy, setBusy] = useState(false);
  const fail = useCallback((e: Error) => setMessage({ error: e.message, note: "" }), []);
  const [data, reload] = useData<Directory>(`/api/people?q=${encodeURIComponent(q)}`, fail);
  const [academic] = useData<Academic>("/api/academics", fail);

  const send: Send = async (path, f, form, body) => {
    setBusy(true);
    try {
      const res = await api(path, body ? await body(f) : Object.fromEntries(f));
      form.reset(); setMessage({ error: "", note: outcome(res) }); await reload();
    } catch (e) { fail(e as Error); }
    setBusy(false);
  };

  if (!data || !academic) return <p role="status">{message.error || "Loading people"}</p>;
  const forms = { data, academic, busy, send };
  return (
    <section>
      <div style={{ position: "sticky", top: 0, background: "var(--paper)" }}>
        {message.error && <p role="alert" className="error">{message.error}</p>}
        {message.note && <p role="status" className="note">{message.note}</p>}
      </div>
      <label>Search students<input value={q} onChange={(e) => setQ(e.target.value)} /></label>
      <p>{data.total} found{data.total > 50 ? ", showing the first 50" : ""}</p>
      <ul className="tree">{data.students.map((s) => <li key={s.matricNo}>
        <strong>{s.fullName}</strong><small>{s.matricNo}, {s.programme} {s.level}, {s.status.toLowerCase()}</small></li>)}</ul>
      <StudentForms {...forms} />
      <LecturerForms {...forms} />
    </section>
  );
}
