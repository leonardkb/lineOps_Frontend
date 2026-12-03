// components/ControlInternal/audit/AuditItemRow.jsx
// One roll of an audit with its group: Presente / No presente / Sobrante, and one line
// that says why (where the system has a surplus roll, where a missing roll is today).
import { num, cx, Pill } from "../../FabricWH/fabricShared";
import { RESULT, groupOf, rollDetail } from "../ciUtils";

const DETAIL_CLS = { present: "text-slate-500", missing: "text-red-700", surplus: "text-amber-700" };

export default function AuditItemRow({ item: i }) {
  const R = RESULT[i.result] || RESULT.unknown;
  const detail = rollDetail(i);
  return (
    <li className="px-4 py-2.5 flex items-center gap-3">
      <R.icon className={cx("w-4 h-4 shrink-0", R.cls)} />
      <span className="min-w-0 flex-1">
        {i.counted && !i.roll_id
          ? <span className="font-semibold text-slate-900">Rollo contado · {i.count_color || "—"}</span>
          : <span className="font-mono font-semibold text-slate-900">{i.roll_no}</span>}
        {(i.fabric_name || i.color) && <span className="text-xs text-slate-500"> · {i.fabric_name || "—"} · {i.color || "—"}</span>}
        {detail && <span className={cx("block text-xs", DETAIL_CLS[groupOf(i)])}>{detail}</span>}
      </span>
      {i.yards != null && <span className="text-sm text-slate-500 fab-tnum hidden sm:inline">{num(i.yards, 1)} yd</span>}
      <Pill tone={R.tone}>{R.label}</Pill>
    </li>
  );
}