// components/ControlInternal/audit/MovedRolls.jsx
// «Rollos movidos aquí» — rolls moved into this container since its last audit (or in
// the last days if it was never audited). Shown only once the audit has started.
// Each one must be SCANNED: a count by color never covers them, so any roll of this
// list that is not scanned stays as missing.
//   auditId  open audit        refresh  any value that changes after each scan
import { useState, useEffect } from "react";
import { ArrowRightLeft, CheckCircle2, Circle } from "lucide-react";
import { api, num, cx, Card } from "../../FabricWH/fabricShared";

const when = (d) => (d ? new Date(d).toLocaleDateString("es-MX", { day: "numeric", month: "short" }) : "");

export default function MovedRolls({ auditId, refresh = 0 }) {
  const [rolls, setRolls] = useState(null);
  useEffect(() => {
    api(`/audits/${auditId}/moved`).then((d) => setRolls(d.rolls || [])).catch(() => setRolls([]));
  }, [auditId, refresh]);

  if (!rolls || rolls.length === 0) return null;
  const done = rolls.filter((r) => r.scanned).length;
  return (
    <Card className={cx("overflow-hidden", done < rolls.length && "ring-2 ring-sky-300")}>
      <div className="px-4 py-3 flex items-center gap-3 border-b border-slate-100">
        <span className="w-9 h-9 rounded-lg bg-sky-100 text-sky-700 grid place-items-center shrink-0"><ArrowRightLeft className="w-5 h-5" /></span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-900">Rollos movidos aquí</span>
          <span className="block text-xs text-slate-500">Desde la última auditoría · búsquelos y escanee cada uno</span>
        </span>
        <span className={cx("rounded-full px-2 py-0.5 text-sm font-semibold fab-tnum",
          done === rolls.length ? "bg-emerald-50 text-emerald-700" : "bg-sky-50 text-sky-700")}>{num(done)}/{num(rolls.length)}</span>
      </div>
      <ul className="divide-y divide-slate-100 max-h-60 overflow-y-auto">
        {rolls.map((r) => (
          <li key={r.roll_id} className="px-4 py-2 flex items-center gap-3 text-sm">
            {r.scanned ? <CheckCircle2 className="w-4 h-4 text-emerald-600 shrink-0" /> : <Circle className="w-4 h-4 text-slate-300 shrink-0" />}
            <span className="min-w-0 flex-1">
              <span className={cx("font-mono font-semibold", r.scanned ? "text-slate-400 line-through" : "text-slate-900")}>{r.roll_no}</span>
              <span className="text-xs text-slate-500"> · {r.color || "—"}</span>
            </span>
            <span className="text-xs text-slate-400">{when(r.moved_at)}</span>
          </li>
        ))}
      </ul>
      <p className="px-4 py-2 text-[11px] text-slate-500 bg-slate-50">No los cuente por color: si no los escanea quedan como faltantes.</p>
    </Card>
  );
}