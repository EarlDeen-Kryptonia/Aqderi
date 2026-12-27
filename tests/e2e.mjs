// Walks through the whole app in a real browser. Run by tests/e2e.sh against a fresh local database.
import { chromium } from "playwright";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://localhost:8787";
const PW = "local demo password";
const browser = await chromium.launch();
const errors = [];
let step = "start";

let devices = 0;
async function open(path = "/") {
  // Each browser stands for a different device. Without this they share one rate limit (30 requests a minute).
  const context = await browser.newContext({ extraHTTPHeaders: { "CF-Connecting-IP": `10.0.0.${++devices}` } });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  await page.goto(BASE + path);
  return page;
}
const button = (p, name) => p.getByRole("button", { name, exact: true });
const sees = (p, text) => p.getByText(text).first().waitFor();
async function fill(scope, values) {
  for (const [label, value] of Object.entries(values)) {
    const el = scope.getByLabel(label);
    if ((await el.evaluate((n) => n.tagName)) === "SELECT") await el.selectOption({ label: value });
    else await el.fill(value);
  }
}
async function submit(page, form, values) {
  const f = page.getByRole("form", { name: form });
  await fill(f, values);
  const done = page.waitForResponse((r) => r.request().method() === "POST");
  await f.getByRole("button", { name: form, exact: true }).click();
  const res = await done;
  assert.ok(res.ok(), `${form}: ${res.status()} ${await res.text()}`);
  return res.json();
}
async function signIn(email, password = PW, slug = "e2e") {
  const p = await open();
  await fill(p, { "Institution short name": slug, Email: email, Password: password });
  await button(p, "Sign in").click();
  await sees(p, "Welcome,");
  return p;
}

try {
  step = "register and approve";
  let p = await open();
  await button(p, "Register your institution").click();
  await fill(p, { "Institution name": "E2E College", Type: "Polytechnic", "Short name": "e2e",
    "Your name": "Ada Admin", Email: "ada@e2e.test", Password: PW });
  await button(p, "Register").click();
  await sees(p, "Registration sent.");
  const platform = await open("/#platform");
  await fill(platform, { "Platform admin email": "platform@demo.test", Password: PW });
  await button(platform, "Show pending").click();
  await button(platform, "Approve").click();
  await sees(platform, "Approved e2e.");
  await sees(platform, "No institutions are waiting.");

  step = "wrong password";
  p = await open();
  await fill(p, { "Institution short name": "e2e", Email: "ada@e2e.test", Password: "not the password" });
  await button(p, "Sign in").click();
  await sees(p, "Sign-in failed.");

  step = "structure";
  const admin = await signIn("ada@e2e.test");
  await submit(admin, "Add unit", { Type: "School", Name: "Sciences", Code: "SCI" });
  await sees(admin, "school, SCI");
  await submit(admin, "Add unit", { Type: "Department", Inside: "Sciences", Name: "Maths", Code: "MTH" });
  await sees(admin, "department, MTH");
  await submit(admin, "Add programme", { Department: "Maths", Name: "Mathematics", Code: "ND-M", Qualification: "ND", Levels: "ND I, ND II" });
  await sees(admin, "ND Mathematics: ND I, ND II");

  step = "courses";
  await button(admin, "Courses").click();
  await submit(admin, "Add session", { Name: "2026/2027", Starts: "2026-10-01", Ends: "2027-09-30" });
  await submit(admin, "Add semester", { Session: "2026/2027", Name: "First", Starts: "2026-10-05", Ends: "2027-02-20" });
  await submit(admin, "Add course", { Department: "Maths", "Course code": "MTH101", Title: "Algebra", Units: "3", Level: "ND I" });
  await sees(admin, "Level ND I, 3 units, Core lecture");

  step = "people";
  await button(admin, "People").click();
  await submit(admin, "Add student", { "Matric number": "M/1", "Full name": "Bola One", "Programme code": "ND-M", Level: "ND I", "Admission year": "2026" });
  await sees(admin, "Bola One");
  await admin.getByRole("form", { name: "Import students" }).getByLabel("CSV file").setInputFiles({ name: "s.csv", mimeType: "text/csv",
    buffer: Buffer.from("matricNo,fullName,programmeCode,level,admissionYear\nM/2,Chi Two,ND-M,ND I,2026") });
  await submit(admin, "Import students", {});
  await sees(admin, "Students added: 1");
  await submit(admin, "Add lecturer", { "Staff number": "S1", "Full name": "Dr Musa", Department: "Maths" });
  await submit(admin, "Assign course", { Semester: "2026/2027 First", Course: "MTH101 Algebra", Lecturer: "Dr Musa" });
  await submit(admin, "Register a class", { Semester: "2026/2027 First", Course: "MTH101 Algebra", Programme: "Mathematics", Level: "ND I" });
  await sees(admin, "Students registered: 2");
  await submit(admin, "Change student status", { "Matric number": "M/2", "New status": "deferred", Reason: "Asked" });
  await sees(admin, "M/2, ND-M ND I, deferred");
  await admin.getByLabel("Search students").fill("bola");
  await sees(admin, "1 found");

  step = "activate";
  const join = async (kind, number, email) => {
    const { code } = await submit(admin, "Create activation code", { For: kind, "Matric or staff number": number });
    const p = await open();
    await button(p, "I have an activation code").click();
    await fill(p, { "Institution short name": "e2e", "Activation code": code, Email: email, "New password": PW });
    await button(p, "Activate account").click();
    await sees(p, "Account created.");
    return signIn(email);
  };
  const student = await join("Student", "M/1", "bola@e2e.test");
  const lecturer = await join("Lecturer", "S1", "musa@e2e.test");

  step = "attendance";
  await button(lecturer, "Start attendance").click();
  await sees(lecturer, "Attendance is open");
  await lecturer.getByRole("img", { name: "QR code for students to scan" }).waitFor();
  const pin = (await lecturer.getByText(/^PIN \d{6}$/).textContent()).slice(4);
  await student.getByLabel("Class PIN").fill(pin);
  await button(student, "Mark me present").click();
  await sees(student, "Attendance recorded.");
  await sees(lecturer, "1 recorded");
  await fill(lecturer, { "Matric number": "M/2", Status: "EXCUSED", Reason: "Sick note" });
  await button(lecturer, "Mark manually").click();
  await sees(lecturer, "2 recorded");
  await button(lecturer, "End class").click();
  await button(lecturer, "Start attendance").waitFor();
  await student.reload();
  await sees(student, "100% (1 of 1)");

  step = "QR link";
  await button(lecturer, "Start attendance").click();
  const code = (await lecturer.getByText(/^PIN \d{6}$/).textContent()).slice(4);
  const sessions = lecturer.waitForRequest((r) => r.url().endsWith("/api/classes/live"));
  const sessionId = (await sessions).postDataJSON().sessionId;
  await student.goto(`${BASE}/#mark=${sessionId}.${code}`);
  await student.reload();
  await sees(student, "Attendance recorded.");
  assert.equal(new URL(student.url()).hash, "");

  step = "sign out";
  await button(student, "Sign out").click();
  await button(student, "Sign in").waitFor();
  assert.deepEqual(errors, []);
  console.log("BROWSER TEST PASSED");
} catch (e) {
  console.error(`BROWSER TEST FAILED at "${step}":`, e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
