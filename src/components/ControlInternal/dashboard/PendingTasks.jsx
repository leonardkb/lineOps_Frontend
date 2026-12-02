// components/ControlInternal/dashboard/PendingTasks.jsx
// What is left to do: start today's task, containers of today not audited yet,
// spontaneous audits left open. Each row opens its section.
import { Play, CheckCircle2, Circle, Loader2, Sparkles, ChevronRight } from "lucide-react";
import { num, cx, Card } from "../../FabricWH/fabricShared";

export default function PendingTasks({ today, openAudits = [], onGo }) {
  const d = today.data;
  const t = d?.task;
  const toStart = t?.status === "pending" && t.total > 0;
  const todayPending = t?.status === "in_progress" ? d.items.filter((i) => i.state !== "done") : [];
  const openSpont = openAudits.filter((a) => a.kind === "espontanea");
  const count = (toStart ? 1 : 0) + todayPending.length + openSpont.length;
  const nothing = d && count === 0;

  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100">
        <div className="font-semibold text-slate-900">Pendientes</div>
        <div className="text-xs text-slate-500">{d ? `${num(count)} por atender` : "…"}</div>
      </div>
      <ul className="divide-y divide-slate-100">
        {!d && <li className="px-5 py-5 text-sm text-slate-400">Cargando…</li>}
        {toStart && (
          <PendingRow icon={Play} tone="amber" title="Iniciar la auditoría recurrente de hoy"
            text={`${num(t.total)} contenedores · ${num(t.minutes)} min`} action="Iniciar ahora" onClick={() => onGo("recurrent")} />
        )}
        {todayPending.map((i) => (
          <PendingRow key={i.id} icon={i.state === "in_progress" ? Loader2 : Circle} tone="indigo"
            title={`Auditar ${i.box_code}`}
            text={`Lugar ${i.location_code || "—"}${i.container_code ? ` · División ${i.container_code}` : ""}${i.state === "in_progress" ? ` · ${num(i.scanned)} escaneados` : ""}`}
            action="Auditar" onClick={() => onGo("recurrent")} />
        ))}
        {openSpont.map((a) => (
          <PendingRow key={a.id} icon={Sparkles} tone="slate" title={`Terminar auditoría espontánea de ${a.box_code}`}
            text={`${a.location_code || "—"} · ${num(a.scanned_now)} escaneados`} action="Continuar" onClick={() => onGo("spontaneous")} />
        ))}
        {nothing && (
          <li className="px-5 py-6 text-sm text-slate-500 flex items-center gap-2">
            <CheckCircle2 className="w-4 h-4 text-emerald-600" /> No hay pendientes.
          </li>
        )}
      </ul>
    </Card>
  );
}

function PendingRow({ icon: Icon, tone, title, text, action, onClick }) {
  const cls = { amber: "bg-amber-100 text-amber-700", indigo: "bg-indigo-100 text-indigo-700", slate: "bg-slate-100 text-slate-600" }[tone];
  return (
    <li>
      <button onClick={onClick} className="w-full px-5 py-3 flex items-center gap-3 text-left hover:bg-slate-50">
        <span className={cx("w-8 h-8 rounded-lg grid place-items-center shrink-0", cls)}><Icon className="w-4 h-4" /></span>
        <span className="min-w-0 flex-1">
          <span className="block text-sm font-medium text-slate-800 truncate">{title}</span>
          <span className="block text-xs text-slate-500 truncate">{text}</span>
          {action && <span className="block text-xs font-medium text-indigo-700 mt-0.5">{action}</span>}
        </span>
        <ChevronRight className="w-4 h-4 text-slate-300" />
      </button>
    </li>
  );
}