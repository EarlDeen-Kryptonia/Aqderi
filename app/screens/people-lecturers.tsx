import ActionForm from "../ui/action-form";
import { Input, Pick, options } from "../ui/fields";
import { termOptions, courseOptions } from "./people-options";
import type { FormsProps } from "./people";

export default function LecturerForms({ data, academic, busy, send }: FormsProps) {
  const post = (path: string) => (f: FormData, form: HTMLFormElement) => send(path, f, form);
  return <>
    <h2>Lecturers</h2>
    <ul className="tree">{data.lecturers.map((l) => <li key={l.id}>{l.fullName}<small>{l.staffNo}</small></li>)}</ul>
    <ActionForm title="Add lecturer" busy={busy} onSubmit={post("/api/lecturers")}>
      <Input label="Staff number" name="staffNo" /><Input label="Full name" name="fullName" />
      <Pick label="Department" name="orgUnitId">{options(academic.units.filter((u) => u.type !== "CAMPUS").map((u) => [u.id, u.name]))}</Pick>
    </ActionForm>
    <ActionForm title="Create activation code" busy={busy} onSubmit={post("/api/accounts/invite")}>
      <input type="hidden" name="kind" value="lecturer" />
      <Input label="Staff number" name="number" />
    </ActionForm>
    <ul className="tree">{data.allocations.map((a, i) => <li key={i}>{a.code}: {a.fullName}<small>{a.term}</small></li>)}</ul>
    <ActionForm title="Assign course" busy={busy} onSubmit={post("/api/allocations")}>
      <Pick label="Semester" name="termId">{termOptions(academic)}</Pick>
      <Pick label="Course" name="courseId">{courseOptions(academic)}</Pick>
      <Pick label="Lecturer" name="lecturerId">{options(data.lecturers.map((l) => [l.id, l.fullName]))}</Pick>
    </ActionForm>
  </>;
}
