// components/ControlInternal/recurrent/TaskTimer.jsx
// Countdown bar of today's recurring task (sticky at the top of the section).
import { Timer } from "lucide-react";
import { num, cx } from "../../FabricWH/fabricShared";
import { mmss } from "../ciUtils";

export default function TaskTimer({ left, done, total }) {
  const low = left != null && left < 300;   // last 5 minutes
  return (
    <div className={cx("sticky z-10 rounded-xl px-4 py-2.5 flex items-center gap-3 ring-1",
      low ? "bg-red-50 ring-red-200" : "bg-indigo-50 ring-indigo-200")} style={{ top: 72 }}>
      <Timer className={cx("w-5 h-5", low ? "text-red-600" : "text-indigo-600")} />
      <span className="text-sm text-slate-700">Tiempo restante</span>
      <span className={cx("text-xl font-bold fab-tnum", low ? "text-red-700" : "text-indigo-800")}>{mmss(left ?? 0)}</span>
      <span className="ml-auto text-sm text-slate-600 fab-tnum">{num(done)} de {num(total)} auditados</span>
    </div>
  );
}