// The authenticator app setup, in a real browser, with MFA on. Run by tests/e2e.sh.
import { chromium } from "playwright";
import assert from "node:assert/strict";
import { totp } from "../src/server/auth.ts";

const BASE = process.env.BASE_URL ?? "http://localhost:8787";
const PW = "local demo password";
const browser = await chromium.launch();
let step = "start";

const page = await (await browser.newContext({ viewport: { width: 360, height: 780 }, deviceScaleFactor: 2 })).newPage();
page.setDefaultTimeout(15000);
const errors = [];
page.on("pageerror", (e) => errors.push(e.message));

const button = (name) => page.getByRole("button", { name, exact: true });
const sees = (text) => page.getByText(text).first().waitFor();
const status = (path) => page.evaluate(async (p) => (await fetch(p)).status, path);
async function look(name) {
  assert.ok(await page.evaluate(() => document.documentElement.scrollWidth <= innerWidth), `${name} scrolls sideways`);
  if (process.env.SHOTS) await page.screenshot({ path: `${process.env.SHOTS}/${name}.png` });
}
async function signIn(code = "") {
  await page.getByLabel("Institution short name").fill("demo");
  await page.getByLabel("Email").fill("admin@demo.test");
  await page.getByLabel("Password").fill(PW);
  await page.getByLabel("Authenticator or recovery code").fill(code);
  await button("Sign in").click();
}
const signOut = async () => { await button("Sign out").click(); await button("Sign in").waitFor(); };
/** The setup key is in base32, as authenticator apps expect. */
const decode = (key) => Buffer.from([...key].map((c) => "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567".indexOf(c).toString(2).padStart(5, "0"))
  .join("").match(/.{8}/g).map((b) => parseInt(b, 2)));

try {
  step = "first sign-in asks for setup";
  await page.goto(BASE);
  await signIn();
  await sees("Set up your authenticator app");
  await look("mfa-setup");
  const secret = decode((await page.locator("p.key").textContent()).replaceAll(" ", ""));
  assert.equal(await status("/api/structure"), 401); // nothing is open until setup is finished

  step = "confirm";
  const wrong = [-30000, 0, 30000].map((d) => totp(secret, Date.now() + d)).includes("000000") ? "111111" : "000000";
  await page.getByLabel("6-digit code").fill(wrong);
  await button("Confirm code").click();
  await sees("Wrong code.");
  await page.getByLabel("6-digit code").fill(totp(secret));
  await button("Confirm code").click();
  await sees("Save your recovery codes");
  await look("mfa-recovery-codes");
  const recovery = (await page.locator("p.key").innerText()).split(/\s+/).filter(Boolean);
  assert.equal(recovery.length, 8);
  await button("I have saved them").click();
  await button("Sign out").waitFor();

  step = "a password alone no longer works";
  await signOut();
  await signIn();
  await sees("Sign-in failed.");

  step = "recovery code works once";
  await signIn(recovery[0]);
  await button("Sign out").waitFor();
  await signOut();
  await signIn(recovery[0]);
  await sees("Sign-in failed.");

  step = "authenticator code";
  // Each time step is accepted once, so use the next one, which the server allows.
  await signIn(totp(secret, Date.now() + 30000));
  await button("Sign out").waitFor();
  await signOut();

  step = "platform approval needs a code";
  await page.goto(`${BASE}/#platform`);
  await page.reload();
  await page.getByLabel("Platform admin email").fill("platform@demo.test");
  await page.getByLabel("Password").fill(PW);
  await button("Show pending").click(); // never used a code, so this issues a key
  await sees("Set up your authenticator app.");
  await look("platform-setup");
  const platformSecret = decode((await page.locator("p.key").textContent()).replaceAll(" ", ""));
  await page.getByLabel("6-digit authenticator code").fill(totp(platformSecret));
  await button("Show pending").click();
  await sees("No institutions are waiting.");
  await page.getByLabel("6-digit authenticator code").fill("");
  await button("Show pending").click(); // once used, the password alone is refused
  await sees("Sign-in failed.");

  assert.deepEqual(errors, []);
  console.log("MFA BROWSER TEST PASSED");
} catch (e) {
  console.error(`MFA BROWSER TEST FAILED at "${step}":`, e.message);
  process.exitCode = 1;
} finally {
  await browser.close();
}
