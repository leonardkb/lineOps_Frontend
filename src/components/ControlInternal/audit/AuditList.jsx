// components/ControlInternal/audit/AuditList.jsx
// Compact list of audits (container, spot, date, kind, accuracy).
import { num, Pill, fmtDateTime } from "../../FabricWH/fabricShared";
import { KIND_LABEL, accTone, accText } from "../ciUtils";

export default function AuditList({ rows, onOpen, showKind = false }) {
  return (
    <ul className="divide-y divide-slate-100">
      {rows.map((a) => (
        <li key={a.id}>
          <button onClick={() => onOpen(a.id)} className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50">
            {a.audit_code && <span className="font-mono text-xs font-semibold text-indigo-700 w-[4.5rem] shrink-0">{a.audit_code}</span>}
            <span className="font-mono font-semibold text-slate-900 w-12">{a.box_code}</span>
            <span className="flex-1 min-w-0 text-sm text-slate-500 truncate">
              {a.location_code || "—"}{a.container_code ? ` · División ${a.container_code}` : ""} · {fmtDateTime(a.finished_at || a.started_at)}
            </span>
            {showKind && <span className="hidden sm:inline text-xs text-slate-500">{KIND_LABEL[a.kind] || a.kind}</span>}
            <span className="text-xs text-slate-500 fab-tnum hidden sm:inline">{num(a.status === "open" ? a.found_now : a.found)} / {num(a.expected)}</span>
            {a.status === "open"
              ? <Pill tone="indigo">En curso</Pill>
              : <Pill tone={accTone(Number(a.accuracy))}>{accText(Number(a.accuracy))}</Pill>}
          </button>
        </li>
      ))}
    </ul>
  );
}