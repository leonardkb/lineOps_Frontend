// components/ControlInternal/audit/AuditResult.jsx
// Result of one audit: accuracy, counts and the rolls by result. Read only.
import { num, cx, Pill, fmtDateTime } from "../../FabricWH/fabricShared";
import { RESULT, KIND_LABEL, accTone, accText, ACC_TEXT_CLS } from "../ciUtils";
import AuditItemRow from "./AuditItemRow";

export default function AuditResult({ audit: a, items = [] }) {
  const acc = a.accuracy != null ? Number(a.accuracy) : null;
  const sections = [
    ["missing", "Faltantes", "El sistema los tiene en este contenedor, pero no se escanearon."],
    ["extra", "Sobrantes", "Estaban en el contenedor, pero el sistema los tiene en otro lugar o estado."],
    ["unknown", "Desconocidos", "Etiquetas que el sistema no reconoce."],
    ["found", "Encontrados", "Están donde el sistema dice."],
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-start gap-4">
        <div className={cx("text-4xl font-bold fab-tnum", ACC_TEXT_CLS[accTone(acc)])}>{a.status === "closed" ? accText(acc) : "—"}</div>
        <div className="min-w-0">
          <div className="font-semibold text-slate-900">
            {a.audit_code && <span className="mr-2 rounded-md bg-indigo-50 px-1.5 py-0.5 font-mono text-sm text-indigo-700">{a.audit_code}</span>}
            Contenedor <span className="font-mono">{a.box_code}</span> · {a.location_code}
          </div>
          <div className="text-xs text-slate-500">
            {KIND_LABEL[a.kind] ? `${KIND_LABEL[a.kind]} · ` : ""}
            {a.status === "open" ? "En curso" : a.status === "cancelled" ? "Cancelada" : `Terminada ${fmtDateTime(a.finished_at)}`}
          </div>
          {a.note && <div className="text-xs text-slate-500 mt-0.5">{a.note}</div>}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2 text-center">
        {[["Esperados", a.expected, "text-slate-800"], ["Encontrados", a.found, "text-emerald-700"], ["Faltantes", a.missing, "text-red-700"], ["Sobrantes", (a.extra || 0) + (a.unknown || 0), "text-amber-700"]].map(([l, v, c]) => (
          <div key={l} className="rounded-xl bg-slate-50 px-2 py-2">
            <div className={cx("text-xl font-semibold fab-tnum", c)}>{num(v || 0)}</div>
            <div className="text-[11px] text-slate-500">{l}</div>
          </div>
        ))}
      </div>
      {((a.missing || 0) + (a.extra || 0) + (a.unknown || 0)) > 0 && a.status === "closed" && (
        <p className="text-xs text-slate-500">Las diferencias las corrige el almacén de tela desde Inventario › Auditoría.</p>
      )}
      {sections.map(([key, title, hint]) => {
        const rows = items.filter((i) => i.result === key);
        if (!rows.length) return null;
        return (
          <details key={key} open={key !== "found"} className="rounded-xl ring-1 ring-slate-200 overflow-hidden">
            <summary className="px-4 py-2.5 cursor-pointer select-none flex items-center gap-2 bg-slate-50/60">
              <Pill tone={RESULT[key].tone}>{rows.length}</Pill>
              <span className="font-semibold text-slate-800 text-sm">{title}</span>
              <span className="text-xs text-slate-500 truncate">· {hint}</span>
            </summary>
            <ul className="divide-y divide-slate-100">{rows.map((i) => <AuditItemRow key={i.id} item={i} />)}</ul>
          </details>
        );
      })}
    </div>
  );
}