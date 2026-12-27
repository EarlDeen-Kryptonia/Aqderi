"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "./lib/api";
import { readLink, rememberSchool, rememberedSchool } from "./lib/links";
import type { Me } from "./lib/types";
import { Activate, RecoveryCodes, Register, SetUpMfa, SignIn, type Submit } from "./screens/sign-in";
import Admin from "./screens/admin";
import Mine from "./screens/mine";
import Platform from "./screens/platform";

export type View = "signin" | "register" | "setup" | "activate" | "codes" | "home" | "platform";

export default function Page() {
  const [view, setView] = useState<View>("signin");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [note, setNote] = useState("");
  const [me, setMe] = useState<Me>();
  const [link, setLink] = useState({ school: "", code: "" });
  const [mfa, setMfa] = useState<{ key: string; uri: string }>();
  const [codes, setCodes] = useState<string[]>([]);

  const go = useCallback((v: View) => { setView(v); setError(""); setNote(""); }, []);
  const signedIn = useCallback(async () => {
    const user: Me = await api("/api/me");
    rememberSchool(user.school.slug);
    setMe(user);
    go("home");
  }, [go]);

  useEffect(() => {
    if (location.hash === "#platform") return setView("platform");
    const opened = readLink(location.hash);
    const school = opened.school || rememberedSchool();
    setLink((now) => ({ school: school || now.school, code: opened.code || now.code }));
    if (opened.school) window.history.replaceState(null, "", location.pathname);
    // An activation link is for someone without an account yet.
    if (opened.code) return setView("activate");
    signedIn().catch(() => {});
  }, [signedIn]);

  async function run(work: () => Promise<void>) {
    setBusy(true); setError("");
    try { await work(); } catch (e) { setError((e as Error).message); }
    setBusy(false);
  }

  /** Turns a form's fields into an object and runs the action with them. */
  const submit: Submit = (action) => (e) => {
    e.preventDefault();
    const data = Object.fromEntries(new FormData(e.currentTarget)) as Record<string, string>;
    const by = (e.nativeEvent as SubmitEvent).submitter?.getAttribute("value") ?? "";
    run(() => action(data, by));
  };
  const form = { busy, submit, go };
  const done = (message: string) => { go("signin"); setNote(message); };

  return (
    <main>
      <header>
        <h1>Aqderi</h1>
        {view === "home" && me && <button className="link" disabled={busy}
          onClick={() => run(async () => { await api("/api/logout", {}); go("signin"); })}>Sign out</button>}
      </header>
      {note && <p role="status" className="note">{note}</p>}
      {error && <p role="alert" className="error">{error}</p>}

      {view === "signin" && <SignIn key={link.school} {...form} school={link.school} signedIn={signedIn}
        needsMfa={(setup) => { setMfa(setup); go("setup"); }} />}
      {view === "activate" && <Activate key={link.school + link.code} {...form} {...link}
        done={(message, school) => { setLink({ school, code: "" }); done(message); }} />}
      {view === "register" && <Register {...form} done={(message, school) => { setLink({ school, code: "" }); done(message); }} />}
      {view === "setup" && mfa && <SetUpMfa {...form} mfa={mfa} confirmed={(c) => { setCodes(c); go("codes"); }} />}
      {view === "codes" && <RecoveryCodes codes={codes} busy={busy}
        saved={() => run(async () => { await signedIn(); setCodes([]); })} />}
      {view === "home" && me && <section>
        <p className="who"><strong>{me.name}</strong><small>{me.school.name}</small></p>
        {me.kind === "admin" ? <Admin school={me.school.slug} /> : <Mine student={me.kind === "student"} />}
      </section>}
      {view === "platform" && <Platform busy={busy} submit={submit} setNote={setNote} />}
    </main>
  );
}
