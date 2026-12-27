// The lecturer's view of an open class. It refreshes every 5 seconds.
import { useCallback, useEffect, useState } from "react";
import QRCode from "qrcode";
import { api } from "../lib/api";

type Live = {
  code: string | null;
  records: { matricNo: string; fullName: string; status: string; state: string }[];
  flags: { matricNo: string; type: string }[];
};
type Props = { sessionId: string; run: (work: () => Promise<void>) => Promise<void>; ended: () => void };

export default function LiveClass({ sessionId, run, ended }: Props) {
  const [live, setLive] = useState<Live>();
  const [qr, setQr] = useState("");

  const refresh = useCallback(() => run(async () => {
    const data: Live = await api("/api/classes/live", { sessionId });
    setLive(data);
    setQr(data.code ? await QRCode.toDataURL(`${location.origin}/#mark=${sessionId}.${data.code}`, { width: 280 }) : "");
  }), [run, sessionId]);
  useEffect(() => {
    void refresh();
    const timer = setInterval(refresh, 5000);
    return () => clearInterval(timer);
  }, [refresh]);

  if (!live) return null;
  return (
    <section>
      <h2>{live.code ? "Attendance is open" : "Attendance has closed"}</h2>
      {qr && <img src={qr} alt="QR code for students to scan" style={{ maxWidth: "100%" }} />}
      {live.code && <p className="key pin">PIN {live.code}</p>}
      <p>{live.records.length} recorded</p>
      <ul>{live.records.map((r) => <li key={r.matricNo}><span>{r.fullName}<small>{r.matricNo}</small></span>
        <span>{r.status.toLowerCase()}{r.state !== "CONFIRMED" && ", " + r.state.toLowerCase()}</span></li>)}</ul>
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
      <button onClick={() => {
        if (!window.confirm("End this class? Students who haven’t marked will be recorded as absent.")) return;
        void run(async () => { await api("/api/classes/end", { sessionId }); ended(); });
      }}>End class</button>
    </section>
  );
}
