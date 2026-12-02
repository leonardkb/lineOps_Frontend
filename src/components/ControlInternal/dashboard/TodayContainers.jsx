// components/ControlInternal/dashboard/TodayContainers.jsx
// «Contenedores de hoy»: the containers of today's recurring task with their state.
// Before «Iniciar» the list stays hidden (like «Reservados por llegar» when empty).
import { CalendarCheck } from "lucide-react";
import { num, cx, Card, Pill } from "../../FabricWH/fabricShared";
import { ITEM_STATE, accText, accTone } from "../ciUtils";

export default function TodayContainers({ today, onGo, onOpen }) {
  const d = today.data;
  const t = d?.task;
  const items = d?.items || [];
  return (
    <Card className="overflow-hidden">
      <div className="px-5 py-4 border-b border-slate-100 flex items-start justify-between gap-3">
        <div className="min-w-0">
          <div className="font-semibold text-slate-900 whitespace-nowrap">Contenedores de hoy</div>
          <div className="text-xs text-slate-500">{t ? `${t.code ? `${t.code} · ` : ""}${num(t.done)} de ${num(t.total)} auditados` : "…"}</div>
        </div>
        <button onClick={() => onGo("recurrent")} className="shrink-0 text-sm font-medium text-indigo-700 hover:underline">Abrir</button>
      </div>
      {!t ? <div className="px-5 py-6 text-sm text-slate-400">Cargando…</div>
        : t.status === "pending" ? (
          <div className="px-6 py-10 text-center">
            <span className="mx-auto w-12 h-12 rounded-2xl bg-slate-100 grid place-items-center text-slate-500"><CalendarCheck className="w-5 h-5" /></span>
            <div className="mt-3 font-semibold text-slate-800">Lista oculta hasta iniciar</div>
            <p className="mt-1 text-sm text-slate-500">Al iniciar la auditoría de hoy verá los {num(t.total)} contenedores y empezará el reloj de {num(t.minutes)} minutos.</p>
          </div>
        ) : (
          <ul className="divide-y divide-slate-100">
            {items.map((i) => {
              const S = ITEM_STATE[i.state] || ITEM_STATE.pending;
              return (
                <li key={i.id}>
                  <button onClick={() => (i.state === "done" && i.audit_id ? onOpen(i.audit_id) : onGo("recurrent"))}
                    className="w-full px-5 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50">
                    <S.icon className={cx("w-4 h-4 shrink-0", S.cls, i.state === "in_progress" && "animate-spin")} />
                    <span className="font-mono font-semibold text-slate-900 w-12">{i.box_code}</span>
                    <span className="flex-1 min-w-0 text-xs text-slate-500 truncate">{i.location_code || "—"}{i.container_code ? ` · Div. ${i.container_code}` : ""}</span>
                    {i.state === "done"
                      ? <Pill tone={accTone(Number(i.accuracy))}>{accText(Number(i.accuracy))}</Pill>
                      : <Pill tone={S.tone}>{S.label}</Pill>}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
    </Card>
  );
}