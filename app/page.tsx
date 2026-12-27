"use client";
import { useCallback, useEffect, useState } from "react";
import { api } from "./lib/api";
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
  const [me, setMe] = useState({ name: "", kind: "admin" });
  const [mfa, setMfa] = useState<{ key: string; uri: string }>();
  const [codes, setCodes] = useState<string[]>([]);

  const go = useCallback((v: View) => { setView(v); setError(""); setNote(""); }, []);
  const signedIn = useCallback(async () => { setMe(await api("/api/me")); go("home"); }, [go]);

  useEffect(() => {
    if (location.hash === "#platform") setView("platform");
    else signedIn().catch(() => {});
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
      <h1>Aqderi</h1>
      {note && <p role="status" className="note">{note}</p>}
      {error && <p role="alert" className="error">{error}</p>}

      {view === "signin" && <SignIn {...form} signedIn={signedIn} needsMfa={(setup) => { setMfa(setup); go("setup"); }} />}
      {view === "activate" && <Activate {...form} done={done} />}
      {view === "register" && <Register {...form} done={done} />}
      {view === "setup" && mfa && <SetUpMfa {...form} mfa={mfa} confirmed={(c) => { setCodes(c); go("codes"); }} />}
      {view === "codes" && <RecoveryCodes codes={codes} busy={busy}
        saved={() => run(async () => { await signedIn(); setCodes([]); })} />}
      {view === "home" && <section>
        <h2>Welcome, {me.name}</h2>
        {me.kind === "admin" ? <Admin /> : <Mine student={me.kind === "student"} />}
        <button disabled={busy} onClick={() => run(async () => { await api("/api/logout", {}); go("signin"); })}>Sign out</button>
      </section>}
      {view === "platform" && <Platform busy={busy} submit={submit} setNote={setNote} />}
    </main>
  );
}
