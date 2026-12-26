"use client";
import { FormEvent, useEffect, useState } from "react";
import Structure from "./structure";
import Academics from "./academics";
import People from "./people";
import Mine from "./mine";

type View = "signin" | "register" | "setup" | "activate" | "codes" | "home" | "platform";
type Pending = { slug: string; name: string; type: string };
const TYPES = [["UNIVERSITY", "University"], ["POLYTECHNIC", "Polytechnic"],
  ["COLLEGE_OF_EDUCATION", "College of Education"], ["MONOTECHNIC", "Monotechnic"], ["OTHER", "Other"]];

async function api(path: string, body?: object) {
  const res = await fetch(path, body
    ? { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : {});
  const data = await res.json().catch(() => ({}));
  if (!res.ok) throw new Error(data.error ?? (res.status === 429
    ? "Too many attempts. Wait a minute, then try again." : "The server could not be reached. Try again."));
  return data;
}

function Field({ label, hint, ...props }: { label: string; hint?: string } & React.InputHTMLAttributes<HTMLInputElement>) {
  return <label>{label}<input required autoCapitalize="none" {...props} />{hint && <small>{hint}</small>}</label>;
}
const Code = ({ optional }: { optional?: boolean }) => <Field required={!optional} label={optional ? "6-digit code (leave empty if switched off)" : "6-digit code"} name="code" inputMode="numeric" pattern="\d{6}" maxLength={6} autoComplete="one-time-code" />;

export default function Page() {
  const [view, setView] = useState<View>("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [name, setName] = useState("");
  const [mfa, setMfa] = useState<{ key: string; uri: string }>();
  const [tab, setTab] = useState<"structure" | "academics" | "people">("structure");
  const [kind, setKind] = useState("admin");
  const [codes, setCodes] = useState<string[]>([]);
  const [pending, setPending] = useState<Pending[]>();

  const go = (v: View) => { setView(v); setError(""); setNote(""); setPending(undefined); };
  const signedIn = async () => { const me = await api("/api/me"); setName(me.name); setKind(me.kind); go("home"); };

  useEffect(() => {
    if (location.hash === "#platform") setView("platform");
    else signedIn().catch(() => {});
  }, []);

  async function run(work: () => Promise<void>) {
    setBusy(true); setError("");
    try { await work(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }

  const form = (action: (d: Record<string, string>, submitter: string) => Promise<void>) => (e: FormEvent<HTMLFormElement>) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const by = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ?? "";
    run(() => action(data, by));
  };

  const signIn = form(async (d) => {
    const res = await api("/api/login", d);
    if (!res.mfaSetupRequired) return signedIn();
    setMfa(await api("/api/mfa/setup", {}));
    go("setup");
  });
  const register = form(async (d) => {
    await api("/api/register", d);
    go("signin");
    setNote("Registration sent. You can sign in once your institution is approved.");
  });
  const activate = form(async (d) => {
    await api("/api/activate", d);
    go("signin");
    setNote("Account created. Sign in with your email and new password.");
  });
  const confirm = form(async (d) => { setCodes((await api("/api/mfa/confirm", d)).recoveryCodes); go("codes"); });
  const platform = form(async ({ email, password, code }, slug) => {
    const res = await api("/api/platform/approve", { email, password, code, slug });
    setPending(res.pending ?? pending?.filter((p) => p.slug !== slug));
    setNote(slug ? `Approved ${slug}. Wait for a new code before the next approval.` : "");
  });

  return (
    <main>
      <h1>Aqderi</h1>
      {note && <p role="status" className="note">{note}</p>}
      {error && <p role="alert" className="error">{error}</p>}

      {view === "signin" && <form key="signin" onSubmit={signIn}>
        <h2>Sign in</h2>
        <Field label="Institution short name" name="slug" />
        <Field label="Email" name="email" type="email" autoComplete="username" />
        <Field label="Password" name="password" type="password" autoComplete="current-password" />
        <Field label="Authenticator or recovery code" name="code" maxLength={16} autoComplete="one-time-code" required={false}
          hint="Leave empty if you haven’t set up an authenticator app yet." />
        <button disabled={busy}>Sign in</button>
        <button type="button" className="link" onClick={() => go("register")}>Register your institution</button>
        <button type="button" className="link" onClick={() => go("activate")}>I have an activation code</button>
      </form>}

      {view === "activate" && <form key="activate" onSubmit={activate}>
        <h2>Activate your account</h2>
        <Field label="Institution short name" name="slug" />
        <Field label="Activation code" name="code" maxLength={16} />
        <Field label="Email" name="email" type="email" />
        <Field label="New password" name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" hint="At least 12 characters." />
        <button disabled={busy}>Activate account</button>
        <button type="button" className="link" onClick={() => go("signin")}>Back to sign in</button>
      </form>}

      {view === "register" && <form key="register" onSubmit={register}>
        <h2>Register your institution</h2>
        <Field label="Institution name" name="name" autoCapitalize="words" />
        <label>Type<select name="type">{TYPES.map(([v, t]) => <option key={v} value={v}>{t}</option>)}</select></label>
        <Field label="Short name" name="slug" pattern="[a-z0-9\-]{3,40}" hint="3 to 40 lowercase letters, numbers or hyphens. Staff use it to sign in." />
        <Field label="Your name" name="adminName" autoCapitalize="words" />
        <Field label="Email" name="email" type="email" />
        <Field label="Password" name="password" type="password" minLength={12} maxLength={128} autoComplete="new-password" hint="At least 12 characters." />
        <button disabled={busy}>Register</button>
        <button type="button" className="link" onClick={() => go("signin")}>Back to sign in</button>
      </form>}

      {view === "setup" && mfa && <form key="setup" onSubmit={confirm}>
        <h2>Set up your authenticator app</h2>
        <p><a href={mfa.uri}>Open in authenticator app</a>, or add this key by hand:</p>
        <p className="key">{mfa.key.match(/.{1,4}/g)!.join(" ")}</p>
        <Code />
        <button disabled={busy}>Confirm code</button>
      </form>}

      {view === "codes" && <section>
        <h2>Save your recovery codes</h2>
        <p>If you lose your phone, each code signs you in once, with your password. They are shown only now.</p>
        <p className="key">{codes.map((c) => <span key={c}>{c}<br /></span>)}</p>
        <button disabled={busy} onClick={() => run(async () => { await signedIn(); setCodes([]); })}>I have saved them</button>
      </section>}

      {view === "home" && <section>
        <h2>Welcome, {name}</h2>
        {kind !== "admin" ? <Mine api={api} student={kind === "student"} /> : <><nav>{(["structure", "academics", "people"] as const).map((t) =>
          <button key={t} type="button" aria-pressed={tab === t} onClick={() => setTab(t)}>{{ structure: "Structure", academics: "Courses", people: "People" }[t]}</button>)}</nav>
        {tab === "structure" ? <Structure api={api} /> : tab === "academics" ? <Academics api={api} /> : <People api={api} />}</>}
        <button disabled={busy} onClick={() => run(async () => { await api("/api/logout", {}); go("signin"); })}>Sign out</button>
      </section>}

      {view === "platform" && <form key="platform" onSubmit={platform}>
        <h2>Approve institutions</h2>
        <Field label="Platform admin email" name="email" type="email" />
        <Field label="Password" name="password" type="password" />
        <Code optional />
        <button disabled={busy} value="">Show pending</button>
        {pending && (pending.length === 0 ? <p>No institutions are waiting.</p> : <ul>{pending.map((p) =>
          <li key={p.slug}><span><strong>{p.name}</strong><small>{p.slug}, {p.type.replaceAll("_", " ").toLowerCase()}</small></span>
            <button disabled={busy} value={p.slug}>Approve</button></li>)}</ul>)}
      </form>}
    </main>
  );
}
