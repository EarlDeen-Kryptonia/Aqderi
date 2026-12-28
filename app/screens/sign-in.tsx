// Everything before the signed-in area.
import type { FormEvent } from "react";
import { api } from "../lib/api";
import { Field, options } from "../ui/fields";
import type { View } from "../page";

export type Submit = (action: (data: Record<string, string>, button: string) => Promise<void>) =>
  (e: FormEvent<HTMLFormElement>) => void;
type FormProps = { busy: boolean; submit: Submit; go: (view: View) => void };

const TYPES: [string, string][] = [["UNIVERSITY", "University"], ["POLYTECHNIC", "Polytechnic"],
  ["COLLEGE_OF_EDUCATION", "College of Education"], ["MONOTECHNIC", "Monotechnic"], ["OTHER", "Other"]];
const NewPassword = ({ label }: { label: string }) =>
  <Field label={label} name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" hint="At least 12 characters." />;
export const Code = ({ optional }: { optional?: boolean }) => <Field required={!optional}
  label={optional ? "6-digit authenticator code" : "6-digit code"} name="code"
  inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" />;
const Back = ({ go }: { go: (view: View) => void }) =>
  <button type="button" className="link" onClick={() => go("signin")}>Back to sign in</button>;

type Done = (message: string, school: string) => void;

export function SignIn({ busy, submit, go, school, signedIn, needsMfa }: FormProps & {
  school: string; signedIn: () => Promise<void>; needsMfa: (setup: { key: string; uri: string }) => void;
}) {
  return (
    <form onSubmit={submit(async (d) => {
      const res = await api("/api/login", d);
      if (!res.mfaSetupRequired) return signedIn();
      needsMfa(await api("/api/mfa/setup", {}));
    })}>
      <h2>Sign in</h2>
      <Field label="Institution short name" name="slug" defaultValue={school} hint="Your institution’s sign-in link fills this in." />
      <Field label="Email" name="email" type="email" autoComplete="username" />
      <Field label="Password" name="password" type="password" autoComplete="current-password" />
      <Field label="Authenticator or recovery code" name="code" maxLength={16} autoComplete="one-time-code" required={false}
        hint="Students leave this empty. So do staff who haven’t set up an authenticator app yet." />
      <button disabled={busy}>Sign in</button>
      <button type="button" className="link" onClick={() => go("register")}>Register your institution</button>
      <button type="button" className="link" onClick={() => go("activate")}>I have an activation code</button>
    </form>
  );
}

export function Activate({ busy, submit, go, school, code, done }: FormProps & { school: string; code: string; done: Done }) {
  return (
    <form onSubmit={submit(async (d) => {
      await api("/api/activate", d);
      done("Account created. Sign in with your email and new password.", d.slug);
    })}>
      <h2>Activate your account</h2>
      <Field label="Institution short name" name="slug" defaultValue={school} />
      <Field label="Activation code" name="code" maxLength={16} defaultValue={code} />
      <Field label="Email" name="email" type="email" />
      <NewPassword label="New password" />
      <button disabled={busy}>Activate account</button>
      <Back go={go} />
    </form>
  );
}

export function Register({ busy, submit, go, done }: FormProps & { done: Done }) {
  return (
    <form onSubmit={submit(async (d) => {
      await api("/api/register", d);
      done("Registration sent. You can sign in once your institution is approved.", d.slug);
    })}>
      <h2>Register your institution</h2>
      <Field label="Institution name" name="name" autoCapitalize="words" />
      <label>Type<select name="type">{options(TYPES)}</select></label>
      <Field label="Short name" name="slug" pattern="[a-z0-9\-]{3,40}" hint="3 to 40 lowercase letters, numbers or hyphens. Staff use it to sign in." />
      <Field label="Your name" name="adminName" autoCapitalize="words" />
      <Field label="Email" name="email" type="email" />
      <NewPassword label="Password" />
      <button disabled={busy}>Register</button>
      <Back go={go} />
    </form>
  );
}

export function SetUpMfa({ busy, submit, mfa, confirmed }: FormProps & {
  mfa: { key: string; uri: string }; confirmed: (codes: string[]) => void;
}) {
  return (
    <form onSubmit={submit(async (d) => confirmed((await api("/api/mfa/confirm", d)).recoveryCodes))}>
      <h2>Set up your authenticator app</h2>
      <p><a href={mfa.uri}>Open in authenticator app</a>, or add this key by hand:</p>
      <p className="key">{mfa.key.match(/.{1,4}/g)!.join(" ")}</p>
      <Code />
      <button disabled={busy}>Confirm code</button>
    </form>
  );
}

export function RecoveryCodes({ codes, busy, saved }: { codes: string[]; busy: boolean; saved: () => void }) {
  return (
    <section>
      <h2>Save your recovery codes</h2>
      <p>If you lose your phone, each code signs you in once, with your password. They are shown only now.</p>
      <p className="key">{codes.map((c) => <span key={c}>{c}<br /></span>)}</p>
      <button disabled={busy} onClick={saved}>I have saved them</button>
    </section>
  );
}
