// Walks through the whole app in a real browser. Run by tests/e2e.sh against a fresh local database.
import { chromium } from "playwright";
import assert from "node:assert/strict";

const BASE = process.env.BASE_URL ?? "http://localhost:8787";
const PW = "local demo password";
const browser = await chromium.launch();
const errors = [];
let step = "start";

// Every device shares one address, as on a campus network, and is the size of a phone.
const CLASSROOM = { latitude: 6.5, longitude: 3.4, accuracy: 20 };
async function open(path = "/") {
  const context = await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2,
    geolocation: CLASSROOM, permissions: ["geolocation"] });
  const page = await context.newPage();
  page.setDefaultTimeout(15000);
  page.on("pageerror", (e) => errors.push(e.message));
  page.on("dialog", (d) => d.accept());
  await page.goto(BASE + path);
  return page;
}
// Fails if anything pushes the page wider than the phone. Saves a picture when SHOTS is set.
async function look(page, name) {
  const wide = await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth ? [] :
    [...document.querySelectorAll("body *")].filter((e) => e.getBoundingClientRect().right > innerWidth)
      .map((e) => `${e.tagName} "${e.textContent.slice(0, 30)}"`).slice(0, 5));
  assert.deepEqual(wide, [], `${name} scrolls sideways`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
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
async function unfold(page, title) {
  const panel = page.locator("details").filter({ has: page.locator("summary", { hasText: title }) });
  if ((await panel.getAttribute("open")) === null) await panel.locator("summary").click();
  return page.getByRole("form", { name: title });
}
async function submit(page, form, values) {
  const f = await unfold(page, form);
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
  await button(p, "Sign out").waitFor();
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

  await look(admin, "admin-structure");

  step = "courses";
  await button(admin, "Courses").click();
  await submit(admin, "Add session", { Name: "2026/2027", Starts: "2026-10-01", Ends: "2027-09-30" });
  await submit(admin, "Add semester", { Session: "2026/2027", Name: "First", Starts: "2026-10-05", Ends: "2027-02-20" });
  await submit(admin, "Add course", { Department: "Maths", "Course code": "MTH101", Title: "Algebra", Units: "3", Level: "ND I" });
  await sees(admin, "Level ND I, 3 units, Core lecture");

  step = "people";
  await button(admin, "Students").click();
  await submit(admin, "Add student", { "Matric number": "M/1", "Full name": "Bola One", "Programme code": "ND-M", Level: "ND I", "Admission year": "2026" });
  await sees(admin, "Bola One");
  await (await unfold(admin, "Import students")).getByLabel("CSV file").setInputFiles({ name: "s.csv", mimeType: "text/csv",
    buffer: Buffer.from("matricNo,fullName,programmeCode,level,admissionYear\nM/2,Chi Two,ND-M,ND I,2026") });
  await submit(admin, "Import students", {});
  await sees(admin, "Students added: 1");
  await button(admin, "Lecturers").click();
  await submit(admin, "Add lecturer", { "Staff number": "S1", "Full name": "Dr Musa", Department: "Maths" });
  await submit(admin, "Assign course", { Semester: "2026/2027 First", Course: "MTH101 Algebra", Lecturer: "Dr Musa" });
  await button(admin, "Students").click();
  await submit(admin, "Register a class", { Semester: "2026/2027 First", Course: "MTH101 Algebra", Programme: "Mathematics", Level: "ND I" });
  await sees(admin, "Students registered: 2");
  const result = await admin.getByText("Students registered: 2").boundingBox();
  assert.ok(result && result.y >= 0 && result.y < 780, "the result message is off screen");
  await submit(admin, "Change student status", { "Matric number": "M/2", "New status": "deferred", Reason: "Asked" });
  await sees(admin, "M/2, ND-M ND I, deferred");
  await admin.getByLabel("Search students").fill("bola");
  await sees(admin, "1 found");
  await look(admin, "admin-students");

  step = "activate";
  // The student types the code. The lecturer opens the link, which fills everything in.
  const { code: studentCode } = await submit(admin, "Create activation code", { "Matric number": "M/1" });
  const s1 = await open();
  await button(s1, "I have an activation code").click();
  await fill(s1, { "Institution short name": "e2e", "Activation code": studentCode, Email: "bola@e2e.test", "New password": PW });
  await button(s1, "Activate account").click();
  await sees(s1, "Account created.");
  const student = await signIn("bola@e2e.test");

  await button(admin, "Lecturers").click();
  await submit(admin, "Create activation code", { "Staff number": "S1" });
  const invite = await admin.getByRole("link", { name: /code=/ }).getAttribute("href");
  const lecturer = await open(invite.slice(BASE.length));
  assert.equal(await lecturer.getByLabel("Institution short name").inputValue(), "e2e");
  await fill(lecturer, { Email: "musa@e2e.test", "New password": PW });
  await button(lecturer, "Activate account").click();
  await sees(lecturer, "Account created.");
  // The short name is already filled in.
  await fill(lecturer, { Email: "musa@e2e.test", Password: PW });
  await button(lecturer, "Sign in").click();
  await button(lecturer, "Sign out").waitFor();

  step = "sign-in link";
  const visitor = await open("/#school=e2e");
  assert.equal(await visitor.getByLabel("Institution short name").inputValue(), "e2e");
  await look(visitor, "sign-in");

  step = "attendance";
  await button(lecturer, "Start attendance").click();
  await sees(lecturer, "Attendance is open");
  await sees(lecturer, "Location check is on.");
  await lecturer.getByRole("img", { name: "QR code for students to scan" }).waitFor();
  const pin = (await lecturer.getByText(/^PIN \d{6}$/).textContent()).slice(4);
  await look(lecturer, "lecturer-live");
  await student.getByLabel("Class PIN").fill(pin);
  await button(student, "Mark me present").click();
  await sees(student, "Attendance recorded.");
  await sees(lecturer, "1 recorded");
  // On their own phone in class: approved without a tap.
  assert.equal(await button(lecturer, "Confirm M/1").count(), 0);
  await look(lecturer, "lecturer-approved");
  await fill(lecturer, { "Matric number": "M/2", Status: "EXCUSED", Reason: "Sick note" });
  await button(lecturer, "Mark manually").click();
  await sees(lecturer, "2 recorded");
  // Ending picks approved students for an ID check first.
  await button(lecturer, "End class").click();
  await sees(lecturer, "random ID check");
  await look(lecturer, "lecturer-spot-check");
  await button(lecturer, "Confirm M/1").click();
  await lecturer.getByText("waiting for you").waitFor({ state: "detached" });
  await button(lecturer, "End class").click();
  await button(lecturer, "Start attendance").waitFor();
  await student.reload();
  await sees(student, "100% (1 of 1)");
  await look(student, "student-home");

  step = "QR link";
  await button(lecturer, "Start attendance").click();
  const code = (await lecturer.getByText(/^PIN \d{6}$/).textContent()).slice(4);
  const sessions = lecturer.waitForRequest((r) => r.url().endsWith("/api/classes/live"));
  const sessionId = (await sessions).postDataJSON().sessionId;
  // Scanned from far away: held until the lecturer decides.
  await student.context().setGeolocation({ ...CLASSROOM, latitude: 6.6 });
  await student.goto(`${BASE}/#mark=${sessionId}.${code}`);
  await student.reload();
  await sees(student, "You seem to be away from the class.");
  assert.equal(new URL(student.url()).hash, "");
  await look(student, "student-held");
  await sees(lecturer, "1 waiting for you");
  assert.equal(await button(lecturer, "End class").isDisabled(), true);
  await look(lecturer, "lecturer-waiting");
  await button(lecturer, "Confirm M/1").click();
  await lecturer.getByText("waiting for you").waitFor({ state: "detached" });
  // The lecturer can overrule any record, and undo it.
  await button(lecturer, "Mark M/1 absent").click();
  await button(lecturer, "Mark M/1 present").click();
  await button(lecturer, "Mark M/1 absent").waitFor();
  await button(lecturer, "End class").click();
  await button(lecturer, "Start attendance").waitFor();

  step = "another phone";
  await button(lecturer, "Start attendance").click();
  const pin3 = (await lecturer.getByText(/^PIN \d{6}$/).textContent()).slice(4);
  const borrowed = await signIn("bola@e2e.test");
  await borrowed.getByLabel("Class PIN").fill(pin3);
  await button(borrowed, "Mark me present").click();
  await sees(borrowed, "This is not the phone registered to you.");
  await look(borrowed, "student-other-phone");
  await sees(lecturer, "not their registered phone");
  await look(lecturer, "lecturer-other-phone");
  await button(lecturer, "Confirm M/1 and register this phone").click();
  await lecturer.getByText("waiting for you").waitFor({ state: "detached" });
  await button(lecturer, "End class").click();
  await button(lecturer, "Start attendance").waitFor();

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
