// Adding students, their status, accounts and course registration.
import ActionForm from "../ui/action-form";
import { Input, Pick, options } from "../ui/fields";
import { termOptions, courseOptions } from "./people-options";
import type { FormsProps } from "./people";

const STATUS = ["ACTIVE", "DEFERRED", "SUSPENDED", "WITHDRAWN", "GRADUATED"];

export default function StudentForms({ data, academic, busy, send }: FormsProps) {
  const post = (path: string) => (f: FormData, form: HTMLFormElement) => send(path, f, form);
  return <>
    <ActionForm title="Import students" busy={busy} onSubmit={(f, form) =>
      send("/api/students/import", f, form, async (d) => ({ csv: await (d.get("file") as File).text() }))}>
      <Input label="CSV file" name="file" type="file" accept=".csv,text/csv,text/comma-separated-values" />
      <small>Header row: matricNo, fullName, programmeCode, level, admissionYear. Optional: email, phone, admissionNo.</small>
      <a download="students.csv" href={`data:text/csv;charset=utf-8,${encodeURIComponent("matricNo,fullName,programmeCode,level,admissionYear,email,phone,admissionNo\n")}`}>Download a blank template</a>
    </ActionForm>
    <ActionForm title="Add student" busy={busy} onSubmit={post("/api/students")}>
      <Input label="Matric number" name="matricNo" /><Input label="Full name" name="fullName" />
      <Input label="Programme code" name="programmeCode" /><Input label="Level" name="level" />
      <Input label="Admission year" name="admissionYear" type="number" />
    </ActionForm>
    <ActionForm title="Change student status" busy={busy} onSubmit={post("/api/students/status")}>
      <Input label="Matric number" name="matricNo" />
      <Pick label="New status" name="status">{options(STATUS.map((s) => [s, s.toLowerCase()]))}</Pick>
      <Input label="Reason" name="reason" />
    </ActionForm>
    <ActionForm title="Create activation code" busy={busy} onSubmit={post("/api/accounts/invite")}>
      <input type="hidden" name="kind" value="student" />
      <Input label="Matric number" name="number" />
    </ActionForm>
    <ActionForm title="Register a class" busy={busy} onSubmit={post("/api/registrations")}>
      <Pick label="Semester" name="termId">{termOptions(academic)}</Pick>
      <Pick label="Course" name="courseId">{courseOptions(academic)}</Pick>
      <Pick label="Programme" name="programmeId">{options(data.programmes.map((p) => [p.id, p.name]))}</Pick>
      <Input label="Level" name="level" />
    </ActionForm>
  </>;
}
