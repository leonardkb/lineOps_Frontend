// components/ControlInternal/audit/AuditItemRow.jsx
// One roll of an audit with its result (found / missing / extra / unknown).
import { num, cx, Pill } from "../../FabricWH/fabricShared";
import { RESULT } from "../ciUtils";

export default function AuditItemRow({ item: i }) {
  const R = RESULT[i.result] || RESULT.unknown;
  return (
    <li className="px-4 py-2.5 flex items-center gap-3">
      <R.icon className={cx("w-4 h-4 shrink-0", R.cls)} />
      <span className="min-w-0 flex-1">
        <span className="font-mono font-semibold text-slate-900">{i.roll_no}</span>
        {(i.fabric_name || i.color) && <span className="text-xs text-slate-500"> · {i.fabric_name || "—"} · {i.color || "—"}</span>}
        {i.result === "extra" && (
          <span className="block text-xs text-amber-700">
            Sistema: {i.system_box_code ? `${i.system_box_code}${i.system_location_code ? ` · ${i.system_location_code}` : ""} · ` : ""}{i.system_status_text || i.system_status}
          </span>
        )}
      </span>
      {i.yards != null && <span className="text-sm text-slate-500 fab-tnum">{num(i.yards, 1)} yd</span>}
      <Pill tone={R.tone}>{R.label}</Pill>
    </li>
  );
}