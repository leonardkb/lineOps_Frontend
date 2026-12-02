// components/ControlInternal/dashboard/PastDaysAudits.jsx
// One row per past day: the daily task result + every audit of that day.
// Opening a day lists its audits and the containers not audited in time.
import { useState } from "react";
import { RefreshCw, ChevronRight, History } from "lucide-react";
import { num, cx, Card, Button, EmptyState, Pill } from "../../FabricWH/fabricShared";
import { TASK_STATUS, accTone, accText, ACC_TEXT_CLS, fmtDay } from "../ciUtils";
import AuditList from "../audit/AuditList";

export default function PastDaysAudits({ days = [], loading = false, onReload, onOpen }) {
  const [openDay, setOpenDay] = useState(null);
  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-3">
        <span className="font-semibold text-slate-800">Auditorías de días anteriores</span>
        <span className="text-xs text-slate-400">Últimos 30 días</span>
        <Button size="sm" variant="ghost" icon={RefreshCw} className="ml-auto" onClick={onReload}>Actualizar</Button>
      </div>
      {loading ? <div className="px-5 py-5 text-sm text-slate-400">Cargando…</div>
        : days.length === 0 ? <EmptyState icon={History} title="Aún no hay auditorías anteriores" text="Desde mañana aquí verá el resultado de cada día." />
        : (
          <ul className="divide-y divide-slate-100">
            {days.map((g) => (
              <DayRow key={g.date} day={g} open={openDay === g.date}
                onToggle={() => setOpenDay(openDay === g.date ? null : g.date)} onOpen={onOpen} />
            ))}
          </ul>
        )}
    </Card>
  );
}

function DayRow({ day: g, open, onToggle, onOpen }) {
  const S = g.task ? TASK_STATUS[g.task.status] || TASK_STATUS.pending : null;
  const closed = g.audits.filter((a) => a.status === "closed");
  const f = closed.reduce((s, a) => s + (a.found || 0), 0);
  const c = closed.reduce((s, a) => s + (a.found || 0) + (a.missing || 0) + (a.extra || 0) + (a.unknown || 0), 0);
  const acc = c ? Math.round((f / c) * 1000) / 10 : null;
  const missed = g.task ? (g.task.items || []).filter((i) => i.audit_status !== "closed") : [];
  return (
    <li>
      <button onClick={onToggle} className="w-full px-5 py-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-left hover:bg-slate-50">
        <ChevronRight className={cx("w-4 h-4 text-slate-400 transition-transform", open && "rotate-90")} />
        <span className="w-28 text-sm font-medium text-slate-800 capitalize">{fmtDay(g.date)}</span>
        {g.task?.code && <span className="font-mono text-xs font-semibold text-indigo-700">{g.task.code}</span>}
        {g.task
          ? <Pill tone={g.task.status === "pending" ? "slate" : S.tone}>
              {g.task.status === "pending" ? "Tarea no iniciada" : `Recurrente ${num(g.task.done)}/${num(g.task.total)}`}
            </Pill>
          : <Pill tone="slate">Sin tarea</Pill>}
        <span className="flex-1 text-sm text-slate-500">{num(closed.length)} auditoría(s)</span>
        <span className={cx("text-sm font-semibold fab-tnum", ACC_TEXT_CLS[accTone(acc)])}>{accText(acc)}</span>
      </button>
      {open && (
        <div className="bg-slate-50/60 border-t border-slate-100">
          {g.audits.length > 0 && <AuditList rows={g.audits} onOpen={onOpen} showKind />}
          {missed.map((i, k) => (
            <div key={`m${k}`} className="px-4 py-2.5 flex items-center gap-3 text-sm">
              <span className="font-mono font-semibold text-slate-900 w-12">{i.box_code}</span>
              <span className="flex-1 text-slate-500">{i.location_code || "—"}{i.container_code ? ` · División ${i.container_code}` : ""}</span>
              <span className="hidden sm:inline text-xs text-slate-500">Recurrente</span>
              <Pill tone="red">No auditado</Pill>
            </div>
          ))}
          {!g.audits.length && !missed.length && <div className="px-5 py-3 text-sm text-slate-400">Sin auditorías este día.</div>}
        </div>
      )}
    </li>
  );
}