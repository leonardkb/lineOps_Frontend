// components/ControlInternal/dashboard/TaskJourney.jsx
// «Recorrido de la auditoría de hoy»: today's recurring task as four stages
// (asignados → por auditar → auditados → no auditados), like «Recorrido de los rollos»
// in Almacén de Tela. A footer line with the 30-day results and the main action.
import { CalendarCheck, ScanLine, CheckCircle2, XCircle, ArrowRight, Play, Timer } from "lucide-react";
import { num, cx, Card } from "../../FabricWH/fabricShared";
import { TASK_STATUS, accText, mmss, hhmm } from "../ciUtils";

export default function TaskJourney({ today, totals: tt, onGo }) {
  const d = today.data;
  const t = d?.task;
  const total = t?.total || 0;
  const done = t?.done || 0;
  const missed = t?.status === "expired" ? total - done : 0;
  const toDo = t ? Math.max(0, total - done - missed) : 0;
  const S = t ? TASK_STATUS[t.status] || TASK_STATUS.pending : null;
  const pct = (n) => (total ? Math.round((n / total) * 100) : 0);

  const stages = [
    { key: "assigned", label: "Asignados hoy", icon: CalendarCheck, tone: "amber", value: total,
      sub: t ? `${num(t.minutes)} min · elegidos al azar` : "", bar: t && t.status !== "pending" ? 100 : 0 },
    { key: "todo", label: "Por auditar", icon: ScanLine, tone: "sky", value: toDo,
      sub: t?.status === "pending" ? "Se muestran al iniciar" : t?.status === "in_progress" ? "Toque para auditarlos" : "—", bar: pct(toDo) },
    { key: "done", label: "Auditados", icon: CheckCircle2, tone: "emerald", value: done,
      sub: t?.accuracy != null ? `Exactitud ${accText(t.accuracy)}` : "Conteo terminado", bar: pct(done) },
    { key: "missed", label: "No auditados", icon: XCircle, tone: "red", value: missed,
      sub: t?.status === "expired" ? `Tiempo terminado ${hhmm(t.deadline_at)}` : "Al terminar el tiempo", bar: pct(missed) },
  ];
  const TONE = {
    amber: ["bg-amber-50 text-amber-600", "bg-amber-400"],
    sky: ["bg-sky-50 text-sky-600", "bg-sky-500"],
    emerald: ["bg-emerald-50 text-emerald-600", "bg-emerald-500"],
    red: ["bg-red-50 text-red-600", "bg-red-500"],
  };
  const canWork = t && (t.status === "pending" || t.status === "in_progress") && total > 0;

  return (
    <Card className="p-5">
      <div className="flex items-center justify-between gap-3 mb-4">
        <div className="flex items-center gap-2">
          <span className="font-semibold text-slate-900">Recorrido de la auditoría de hoy</span>
          {t?.code && <span className="font-mono text-sm font-semibold text-indigo-700">{t.code}</span>}
          {S && <span className={cx("rounded-full px-2 py-0.5 text-xs font-medium",
            { slate: "bg-slate-100 text-slate-600", indigo: "bg-indigo-50 text-indigo-700", emerald: "bg-emerald-50 text-emerald-700", red: "bg-red-50 text-red-700" }[S.tone])}>{S.label}</span>}
        </div>
        <span className="hidden sm:inline text-xs text-slate-500">Haga clic en una etapa para trabajarla</span>
      </div>

      {!d ? <div className="text-sm text-slate-400 py-6">Cargando la tarea de hoy…</div> : (
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-3">
          {stages.map((s, i) => (
            <div key={s.key} className="relative">
              <button onClick={() => onGo("recurrent")}
                className="w-full h-full rounded-2xl bg-white ring-1 ring-slate-200 p-4 text-left hover:ring-indigo-300 hover:shadow-sm transition">
                <div className="flex items-center gap-2.5">
                  <span className={cx("w-8 h-8 rounded-lg grid place-items-center", TONE[s.tone][0])}><s.icon className="w-4 h-4" /></span>
                  <span className="text-sm font-medium text-slate-800">{s.label}</span>
                </div>
                <div className="mt-3 flex items-baseline gap-1.5">
                  <span className="text-3xl font-semibold text-slate-900 fab-tnum">{num(s.value)}</span>
                  <span className="text-xs text-slate-500">contenedores</span>
                </div>
                <div className="mt-0.5 text-xs text-slate-500 truncate">{s.sub}</div>
                <div className="mt-3 h-1 rounded-full bg-slate-100 overflow-hidden">
                  <div className={cx("h-full rounded-full", TONE[s.tone][1])} style={{ width: `${s.bar}%` }} />
                </div>
              </button>
              {i < stages.length - 1 && <ArrowRight className="hidden lg:block absolute -right-3 top-1/2 -translate-y-1/2 w-3.5 h-3.5 text-slate-300 z-10" />}
            </div>
          ))}
        </div>
      )}

      <div className="mt-4 pt-3 border-t border-dashed border-slate-200 flex flex-wrap items-center gap-x-6 gap-y-2 text-sm text-slate-600">
        <span>Cumplimiento 30 días: <b className="text-slate-900">{tt?.compliance == null ? "—" : `${num(tt.compliance, 1)}%`}</b></span>
        <span>Exactitud: <b className="text-slate-900">{accText(tt?.accuracy)}</b></span>
        <span>Tareas completas: <b className="text-slate-900">{num(tt?.completed || 0)}</b> de {num((tt?.completed || 0) + (tt?.expired || 0))}</span>
        {t?.status === "in_progress" && (
          <span className="inline-flex items-center gap-1 font-semibold text-indigo-700 fab-tnum"><Timer className="w-4 h-4" />{mmss(today.left ?? 0)} restantes</span>
        )}
        {canWork && (
          <button onClick={() => onGo("recurrent")}
            className="ml-auto inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
            {t.status === "pending" ? <Play className="w-4 h-4" /> : <ScanLine className="w-4 h-4" />}
            {t.status === "pending" ? "Iniciar auditoría de hoy" : "Continuar auditoría"}
          </button>
        )}
      </div>
    </Card>
  );
}