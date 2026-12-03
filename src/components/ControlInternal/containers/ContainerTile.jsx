// components/ControlInternal/containers/ContainerTile.jsx
// One container in the container view: code, spot, rolls, last audit.
import { num, cx } from "../../FabricWH/fabricShared";
import { accTone, accText, ACC_TEXT_CLS, boxAgeDays } from "../ciUtils";

export default function ContainerTile({ box: b, onClick }) {
  const age = boxAgeDays(b);
  const tone = !b.finished_at ? "ring-amber-300 bg-amber-50"
    : Number(b.accuracy) >= 98 ? "ring-emerald-200 bg-white"
    : Number(b.accuracy) >= 90 ? "ring-amber-200 bg-white" : "ring-red-300 bg-red-50/40";
  return (
    <button onClick={onClick} className={cx("rounded-xl ring-1 px-3 py-2.5 text-left hover:ring-indigo-400 transition", tone)}>
      <div className="flex items-baseline justify-between gap-1">
        <span className="font-mono font-bold text-slate-900">{b.code}</span>
        <span className="text-[11px] text-slate-500">{b.location_code}</span>
      </div>
      <div className="text-xs text-slate-500 mt-0.5">{b.stored != null ? `${num(b.stored)} rollos` : "—"}</div>
      <div className={cx("text-xs font-semibold mt-1", b.finished_at ? ACC_TEXT_CLS[accTone(Number(b.accuracy))] : "text-amber-700")}>
        {b.finished_at ? `${accText(Number(b.accuracy))} · hace ${num(age)} d` : "Nunca auditado"}
      </div>
      {b.open_audit_id && <div className="text-[11px] text-indigo-700 mt-0.5">Auditoría en curso</div>}
    </button>
  );
}