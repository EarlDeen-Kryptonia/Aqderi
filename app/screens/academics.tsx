import type { Academic } from "../lib/types";
import { useData } from "../lib/use-data";
import { useError, useSave } from "../lib/use-save";
import ActionForm from "../ui/action-form";
import { Input, Pick, word } from "../ui/fields";

const CATEGORIES = ["CORE", "ELECTIVE", "GENERAL"];
const FORMATS = ["LECTURE", "PRACTICAL", "TUTORIAL", "SEMINAR", "WORKSHOP"];
const words = (values: string[]) => values.map((v) => <option key={v} value={v}>{word(v)}</option>);

export default function Academics() {
  const { error, setError, fail } = useError();
  const [data, reload] = useData<Academic>("/api/academics", fail);
  const { busy, saved, save } = useSave(reload);

  if (!data) return <p role="status">{error || "Loading academic records"}</p>;
  const dates = <><Input label="Starts" name="startsOn" type="date" /><Input label="Ends" name="endsOn" type="date" /></>;
  const departments = data.units.filter((u) => u.type !== "CAMPUS");
  return (
    <section>
      {error && <p role="alert" className="error">{error}</p>}
      {saved && !error && <p role="status" className="note">{saved}</p>}
      <ul className="tree">{data.sessions.map((s) => <li key={s.id}>
        <strong>{s.name}</strong><small>{s.startsOn} to {s.endsOn}</small>
        {data.terms.filter((t) => t.sessionId === s.id).map((t) => <small key={t.id}>{t.name}: {t.startsOn} to {t.endsOn}</small>)}
      </li>)}</ul>
      <ul className="tree">{data.courses.map((c) => <li key={c.id}>
        <strong>{c.code}</strong> {c.title}
        <small>Level {c.level}, {c.units} units, {word(c.category)} {c.kind.toLowerCase()}</small>
      </li>)}</ul>
      <ActionForm title="Add session" busy={busy} onSubmit={save("/api/sessions", setError)}>
        <Input label="Name" name="name" placeholder="2026/2027" />{dates}
      </ActionForm>
      {data.sessions.length > 0 && <ActionForm title="Add semester" busy={busy} onSubmit={save("/api/terms", setError)}>
        <Pick label="Session" name="sessionId">{data.sessions.map((s) => <option key={s.id} value={s.id}>{s.name}</option>)}</Pick>
        <Input label="Name" name="name" placeholder="First semester" />{dates}
      </ActionForm>}
      {departments.length ? <ActionForm title="Add course" busy={busy} onSubmit={save("/api/courses", setError)}>
        <Pick label="Department" name="orgUnitId">{departments.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Pick>
        <Input label="Course code" name="code" maxLength={20} />
        <Input label="Title" name="title" />
        <Input label="Units" name="units" type="number" min={0} max={30} />
        <Input label="Level" name="level" placeholder="100, ND I, NCE II" />
        <Pick label="Category" name="category">{words(CATEGORIES)}</Pick>
        <Pick label="Format" name="kind">{words(FORMATS)}</Pick>
      </ActionForm> : <p>Add a department under Structure before adding courses.</p>}
    </section>
  );
}
