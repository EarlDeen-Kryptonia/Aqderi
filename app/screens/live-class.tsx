// The lecturer's view of an open class. It refreshes every 5 seconds.
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { api } from "../lib/api";
import { whereAmI } from "../lib/location";

type Live = {
  code: string | null;
  checksLocation: boolean;
  records: { matricNo: string; fullName: string; status: string; state: string; reasons: string[] }[];
  flags: { matricNo: string; type: string }[];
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
      <ul>{live.records.map((r) => {
        const held = r.state !== "CONFIRMED";
        const set = (status: string, reason: string) => act("/api/classes/mark", { matricNo: r.matricNo, status, reason });
        return <li key={r.matricNo} className="record"><span>{r.fullName}<small>{r.matricNo}</small></span>
          <span>{r.status.toLowerCase()}{held && ", " + r.state.toLowerCase()}
            {r.reasons.length > 0 && <small>{r.reasons.join(", ").replaceAll("_", " ").toLowerCase()}</small>}</span>
          <span className={held ? "decide" : undefined}>
            {held && <button onClick={() => set(r.status, "Confirmed by lecturer in class")} aria-label={`Confirm ${r.matricNo}`}>Confirm</button>}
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
        if (!window.confirm("End this class? Students who haven’t marked will be recorded as absent.")) return;
        void run(async () => { await api("/api/classes/end", { sessionId }); ended(); });
      }}>End class</button>
    </section>
  );
}
