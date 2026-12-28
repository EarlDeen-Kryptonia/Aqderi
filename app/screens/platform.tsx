import { useState } from "react";
import { api } from "../lib/api";
import { Field } from "../ui/fields";
import { Code, type Submit } from "./sign-in";

type Pending = { slug: string; name: string; type: string };

export default function Platform({ busy, submit, setNote }: { busy: boolean; submit: Submit; setNote: (note: string) => void }) {
  const [pending, setPending] = useState<Pending[]>();
  const [setup, setSetup] = useState<{ key: string; uri: string }>();
  return (
    <form onSubmit={submit(async ({ email, password, code }, slug) => {
      const res = await api("/api/platform/approve", { email, password, code, slug });
      setSetup(res.setup);
      if (res.setup) return setNote("");
      setPending(res.pending ?? pending?.filter((p) => p.slug !== slug));
      setNote(slug ? `Approved ${slug}. Wait for a new code before the next approval.` : "");
    })}>
      <h2>Approve institutions</h2>
      <Field label="Platform admin email" name="email" type="email" />
      <Field label="Password" name="password" type="password" />
      <Code optional />
      {setup ? <>
        <p><strong>Set up your authenticator app.</strong> <a href={setup.uri}>Open in authenticator app</a>, or add this key by hand:</p>
        <p className="key">{setup.key.match(/.{1,4}/g)!.join(" ")}</p>
        <p>Then enter the 6-digit code above and press Show pending.</p>
      </> : <p><small>First time? Leave the code empty and press Show pending.</small></p>}
      <button disabled={busy} value="">Show pending</button>
      {pending && (pending.length === 0 ? <p>No institutions are waiting.</p> : <ul>{pending.map((p) =>
        <li key={p.slug}><span><strong>{p.name}</strong><small>{p.slug}, {p.type.replaceAll("_", " ").toLowerCase()}</small></span>
          <button disabled={busy} value={p.slug}>Approve</button></li>)}</ul>)}
    </form>
  );
}
