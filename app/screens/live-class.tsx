// The lecturer's view of an open class. It refreshes every 5 seconds.
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { api } from "../lib/api";
import { whereAmI } from "../lib/location";

type Live = {
  code: string | null;
  checksLocation: boolean;
  spotChecked: boolean;
  records: { matricNo: string; fullName: string; status: string; state: string; reasons: string[] }[];
  flags: { matricNo: string; type: string }[];
};
const labels: Record<string, string> = {
  SPOT_CHECK: "random ID check", OTHER_PHONE: "not their registered phone", OTHERS_PHONE: "another student’s phone",
  SHARED_DEVICE: "phone already used in this class", NO_DEVICE: "phone not recognised",
  FAR_FROM_CLASS: "far from class", NO_LOCATION: "no location", IMPRECISE_LOCATION: "location not exact",
};
type Props = { sessionId: string; run: (work: () => Promise<void>) => Promise<void>; ended: () => void };

export default function LiveClass({ sessionId, run, ended }: Props) {
  const [live, setLive] = useState<Live>();
  const [qr, setQr] = useState("");

  // Only a failure goes through run, so a routine refresh does not wipe the message on screen.
  const refresh = useCallback(async () => {
    try {
      const data: Live = await api("/api/classes/live", { sessionId });
      setLive(data);
      setQr(data.code ? await QRCode.toDataURL(`${location.origin}/#mark=${sessionId}.${data.code}`, { width: 280 }) : "");
    } catch (e) { await run(() => Promise.reject(e)); }
  }, [run, sessionId]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  const act = (path: string, body: object = {}) => run(async () => { await api(path, { ...body, sessionId }); await refresh(); });

  if (!live) return null;
  const waiting = live.records.filter((r) => r.state !== "CONFIRMED").length;
  return (
    <section>
      <h2>{live.code ? "Attendance is open" : "Attendance has closed"}</h2>
      {qr && <img src={qr} alt="QR code for students to scan" style={{ maxWidth: "100%" }} />}
      {live.code && <p className="key pin">PIN {live.code}</p>}
      {live.checksLocation
        ? <p><small>Location check is on. Your position is kept only until you end the class.</small></p>
        : <><p className="error">Location check is off, so a shared PIN or QR code works from anywhere.</p>
          <button onClick={() => run(async () => {
            const place = await whereAmI();
            if (!place) throw new Error("Allow location access for this site, then try again.");
            await api("/api/classes/location", { sessionId, ...place });
            await refresh();
          })}>Turn on location check</button></>}
      <p>{live.records.length} recorded{waiting > 0 && `, ${waiting} waiting for you`}</p>
      {/* Matching locations are approved without a tap. The lecturer can still overrule any record. */}
      {waiting > 0 && <p><strong>Check each waiting student’s ID card before confirming.</strong>
        <small>Choose “own phone” only if the phone is theirs. It is then remembered for them.</small></p>}
      <ul>{live.records.map((r) => {
        const held = r.state !== "CONFIRMED";
        const set = (status: string, reason: string, extra: object = {}) =>
          act("/api/classes/mark", { matricNo: r.matricNo, status, reason, ...extra });
        const phone = r.reasons.some((x) => ["OTHER_PHONE", "OTHERS_PHONE", "SHARED_DEVICE"].includes(x));
        return <li key={r.matricNo} className="record"><span>{r.fullName}<small>{r.matricNo}</small></span>
          <span>{r.status.toLowerCase()}{held && ", " + r.state.toLowerCase()}
            {r.reasons.length > 0 && <small>{r.reasons.map((x) => labels[x] ?? x).join(", ")}</small>}</span>
          <span className={held ? "decide" : undefined}>
            {held && <button onClick={() => set(r.status, "ID card checked by lecturer in class")} aria-label={`Confirm ${r.matricNo}`}>Confirm</button>}
            {held && phone && <button onClick={() => set(r.status, "ID card checked, phone registered by lecturer", { registerPhone: "yes" })}
              aria-label={`Confirm ${r.matricNo} and register this phone`}>Confirm, own phone</button>}
            {!held && r.status === "ABSENT"
              ? <button onClick={() => set("PRESENT", "Marked present by lecturer in class")} aria-label={`Mark ${r.matricNo} present`}>Mark present</button>
              : <button onClick={() => set("ABSENT", "Marked absent by lecturer in class")} aria-label={`Mark ${r.matricNo} absent`}>Mark absent</button>}
          </span></li>;
      })}</ul>
      {live.flags.length > 0 && <><h2>To review</h2><ul className="tree">{live.flags.map((f, i) =>
        <li key={i}>{f.matricNo}: {f.type.replaceAll("_", " ").toLowerCase()}</li>)}</ul></>}
      <form onSubmit={(e) => {
        e.preventDefault();
        const d = Object.fromEntries(new FormData(e.currentTarget));
        void run(async () => { await api("/api/classes/mark", { ...d, sessionId }); await refresh(); });
      }}>
        <label>Matric number<input name="matricNo" required /></label>
        <label>Status<select name="status"><option>PRESENT</option><option>LATE</option><option>ABSENT</option><option>EXCUSED</option></select></label>
        <label>Reason<input name="reason" required /></label>
        <button>Mark manually</button>
      </form>
      {waiting > 0 && <p><small>Confirm the waiting students, or mark them absent, to end the class.</small></p>}
      <button disabled={waiting > 0} onClick={() => {
        if (!window.confirm(live.spotChecked ? "End this class? Students who haven’t marked will be recorded as absent."
          : "Close marking? A few students will be picked for an ID check before the class ends.")) return;
        void run(async () => {
          if ((await api("/api/classes/end", { sessionId })).ended) ended();
          else await refresh();
        });
      }}>End class</button>
    </section>
  );
}
