import { useData } from "../lib/use-data";
import { useError, useSave } from "../lib/use-save";
import ActionForm from "../ui/action-form";
import { Input } from "../ui/fields";

type Data = {
  units: { id: string; parentId: string | null; type: string; name: string; code: string }[];
  programmes: { id: string; orgUnitId: string; name: string; qualification: string; levels: string[] }[];
};

export default function Structure() {
  const { error, setError, fail } = useError();
  const [data, reload] = useData<Data>("/api/structure", fail);
  const { busy, saved, save } = useSave(reload);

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
  const units = data.units.map((u) => <option key={u.id} value={u.id}>{u.name}</option>);

  return (
    <section>
      {error && <p role="alert" className="error">{error}</p>}
      {saved && !error && <p role="status" className="note">{saved}</p>}
      {data.units.length ? tree(null) : <p>Start by adding a faculty, school or campus.</p>}
      <ActionForm title="Add unit" busy={busy} onSubmit={save("/api/units", setError)}>
        <label>Type<select name="type">
          <option value="FACULTY">Faculty</option><option value="SCHOOL">School</option>
          <option value="DEPARTMENT">Department</option><option value="CAMPUS">Campus</option></select></label>
        <label>Inside<select name="parentId"><option value="">The institution</option>{units}</select></label>
        <Input label="Name" name="name" />
        <Input label="Code" name="code" maxLength={20} />
      </ActionForm>
      <ActionForm title="Add programme" busy={busy} onSubmit={save("/api/programmes", setError)}>
        <label>Department<select name="parentId" required>{units}</select></label>
        <Input label="Name" name="name" />
        <Input label="Code" name="code" maxLength={20} />
        <Input label="Qualification" name="qualification" placeholder="B.Sc, ND, HND, NCE" />
        <label>Levels<input name="levels" required placeholder="ND I, ND II" /><small>Separate levels with commas.</small></label>
      </ActionForm>
    </section>
  );
}
