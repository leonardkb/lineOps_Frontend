// components/ControlInternal/dashboard/TodayActivity.jsx
// «Hoy»: three counters and the audits of today, newest first (like «Hoy» in Almacén de Tela).
import { CheckCircle2, Sparkles, Loader2 } from "lucide-react";
import { num, cx, Card } from "../../FabricWH/fabricShared";
import { KIND_LABEL, accText, accTone, ACC_TEXT_CLS, hhmm } from "../ciUtils";

export default function TodayActivity({ audits = [], loading = false, onOpen }) {
  const closed = audits.filter((a) => a.status === "closed");
  const diffs = closed.reduce((s, a) => s + (a.missing || 0) + (a.extra || 0) + (a.unknown || 0), 0);
  const counters = [
    [num(closed.length), "Auditados", "text-emerald-600"],
    [num(closed.filter((a) => a.kind === "espontanea").length), "Espontáneas", "text-indigo-600"],
    [num(diffs), "Diferencias", diffs ? "text-red-600" : "text-slate-800"],
  ];
  const list = [...audits].sort((a, b) => new Date(b.finished_at || b.started_at) - new Date(a.finished_at || a.started_at));
  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 font-semibold text-slate-900">Hoy</div>
      <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100">
        {counters.map(([v, l, c]) => (
          <div key={l} className="py-3 text-center">
            <div className={cx("text-2xl font-semibold fab-tnum", c)}>{loading ? "·" : v}</div>
            <div className="text-xs text-slate-500">{l}</div>
          </div>
        ))}
      </div>
      {loading ? <div className="px-5 py-5 text-sm text-slate-400">Cargando…</div>
        : list.length === 0 ? <div className="px-5 py-6 text-sm text-slate-400 text-center">Aún no hay auditorías hoy.</div>
        : (
          <ul className="max-h-80 overflow-y-auto">
            {list.map((a) => {
              const open = a.status === "open";
              const Icon = open ? Loader2 : a.kind === "espontanea" ? Sparkles : CheckCircle2;
              return (
                <li key={a.id}>
                  <button onClick={() => onOpen(a.id)} className="w-full px-5 py-2 flex items-center gap-3 text-left hover:bg-slate-50">
                    <Icon className={cx("w-4 h-4 shrink-0", open ? "text-indigo-500" : a.kind === "espontanea" ? "text-indigo-500" : "text-emerald-600")} />
                    <span className="font-mono text-sm font-semibold text-slate-900 w-12">{a.box_code}</span>
                    {a.audit_code && <span className="font-mono text-[11px] text-indigo-700">{a.audit_code}</span>}
                    <span className="flex-1 min-w-0 text-sm text-slate-500 truncate">
                      {open ? "en curso" : (KIND_LABEL[a.kind] || "").toLowerCase()}
                      {!open && <span className={cx("ml-1.5 font-medium", ACC_TEXT_CLS[accTone(Number(a.accuracy))])}>{accText(Number(a.accuracy))}</span>}
                    </span>
                    <span className="text-xs text-slate-400 fab-tnum">{hhmm(a.finished_at || a.started_at)}</span>
                  </button>
                </li>
              );
            })}
          </ul>
        )}
    </Card>
  );
}