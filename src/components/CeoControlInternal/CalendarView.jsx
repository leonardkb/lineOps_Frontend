// components/CeoControlInternal/CalendarView.jsx
// Month calendar of the daily recurring audits (AR-00001…).
//   green  completed in time with 99–100% accuracy
//   amber  completed in time, accuracy under 99%
//   red    time over / not started (containers left «no auditado»)
//   blue   in progress today · grey: today, not started yet
// A small purple dot = spontaneous audits that day. Click a day for its detail.
import { useState, useEffect, useMemo } from "react";
import { ChevronLeft, ChevronRight, Sparkles, CheckCircle2, XCircle, Circle } from "lucide-react";
import {
  api, cx, num, accText, accTone, ACC_GOOD, ymd, hhmm, fmtDayLong, TASK_LABEL,
  Card, Pill, Drawer, AuditDetailDrawer,
} from "./ciaShared";

const WEEK = ["Lun", "Mar", "Mié", "Jue", "Vie", "Sáb", "Dom"];
const STATE = {
  green: { cell: "bg-emerald-100 ring-emerald-300 text-emerald-900", dot: "bg-emerald-500", label: `Completada · ${ACC_GOOD}–100%` },
  amber: { cell: "bg-amber-50 ring-amber-300 text-amber-900", dot: "bg-amber-400", label: `Completada · menos de ${ACC_GOOD}%` },
  red: { cell: "bg-red-50 ring-red-300 text-red-900", dot: "bg-red-500", label: "No completada" },
  progress: { cell: "bg-indigo-50 ring-indigo-300 text-indigo-900", dot: "bg-indigo-500", label: "En curso" },
  todo: { cell: "bg-slate-50 ring-slate-300 text-slate-700", dot: "bg-slate-400", label: "Hoy · por iniciar" },
};

// Color of a day from its task(s) (one per control interno user).
const dayState = (tasks, isToday) => {
  if (!tasks.length) return null;
  if (tasks.some((t) => t.status === "in_progress")) return "progress";
  if (isToday && tasks.some((t) => t.status === "pending")) return "todo";
  if (tasks.every((t) => t.status === "completed" && t.accuracy != null && Number(t.accuracy) >= ACC_GOOD)) return "green";
  if (tasks.every((t) => t.status === "completed")) return "amber";
  return "red";
};

export default function CalendarView() {
  const [month, setMonth] = useState(() => { const d = new Date(); return new Date(d.getFullYear(), d.getMonth(), 1); });
  const [tasks, setTasks] = useState(null);
  const [spont, setSpont] = useState([]);
  const [err, setErr] = useState(null);
  const [day, setDay] = useState(null);
  const [auditId, setAuditId] = useState(null);

  const first = ymd(month);
  const last = ymd(new Date(month.getFullYear(), month.getMonth() + 1, 0));
  const todayKey = ymd(new Date());

  useEffect(() => {
    // History goes back N days from today (max 365).
    const back = Math.min(365, Math.max(1, Math.ceil((Date.now() - month.getTime()) / 86400000) + 1));
    setTasks(null); setErr(null);
    Promise.all([
      api(`/control-internal/history?days=${back}`),
      api(`/audits?kind=espontanea&status=closed&from=${first}&to=${last}`).catch(() => ({ audits: [] })),
    ]).then(([h, s]) => {
      setTasks((h.tasks || []).filter((t) => t.task_date >= first && t.task_date <= last));
      setSpont(s.audits || []);
    }).catch((e) => { setErr(e.message); setTasks([]); });
  }, [first, last]); // eslint-disable-line react-hooks/exhaustive-deps

  const byDay = useMemo(() => {
    const m = {};
    (tasks || []).forEach((t) => { (m[t.task_date] ||= { tasks: [], spont: [] }).tasks.push(t); });
    spont.forEach((a) => { const k = ymd(new Date(a.finished_at)); (m[k] ||= { tasks: [], spont: [] }).spont.push(a); });
    return m;
  }, [tasks, spont]);

  // Month totals
  const counts = { green: 0, amber: 0, red: 0 };
  Object.entries(byDay).forEach(([k, v]) => { const s = dayState(v.tasks, k === todayKey); if (s in counts) counts[s] += 1; });
  const closedDays = counts.green + counts.amber + counts.red;

  // Grid: Monday first
  const lead = (month.getDay() + 6) % 7;
  const daysInMonth = new Date(month.getFullYear(), month.getMonth() + 1, 0).getDate();
  const cells = [...Array(lead).fill(null), ...Array.from({ length: daysInMonth }, (_, i) => i + 1)];
  while (cells.length % 7) cells.push(null);
  const monthName = (() => { const m = month.toLocaleDateString("es-MX", { month: "long", year: "numeric" }); return m.charAt(0).toUpperCase() + m.slice(1); })();
  const isFuture = (k) => k > todayKey;
  const sel = day ? byDay[day] || { tasks: [], spont: [] } : null;

  return (
    <div className="grid xl:grid-cols-4 gap-5 items-start">
      <Card className="xl:col-span-3 p-4 sm:p-5">
        <div className="flex flex-wrap items-center gap-3 mb-4">
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() - 1, 1))} className="p-2 rounded-lg hover:bg-slate-100"><ChevronLeft className="w-5 h-5" /></button>
          <span className="text-lg font-semibold text-slate-900 w-48 text-center">{monthName}</span>
          <button onClick={() => setMonth(new Date(month.getFullYear(), month.getMonth() + 1, 1))} className="p-2 rounded-lg hover:bg-slate-100"><ChevronRight className="w-5 h-5" /></button>
          <button onClick={() => { const d = new Date(); setMonth(new Date(d.getFullYear(), d.getMonth(), 1)); }}
            className="rounded-lg px-3 py-1.5 text-sm ring-1 ring-slate-200 hover:bg-slate-50">Hoy</button>
          <div className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
            {["green", "amber", "red", "progress"].map((k) => (
              <span key={k} className="inline-flex items-center gap-1.5"><span className={cx("w-2.5 h-2.5 rounded-full", STATE[k].dot)} />{STATE[k].label}</span>
            ))}
            <span className="inline-flex items-center gap-1.5"><Sparkles className="w-3 h-3 text-violet-500" />Espontáneas</span>
          </div>
        </div>
        {err && <div className="mb-3 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}

        <div className="grid grid-cols-7 gap-1.5 sm:gap-2">
          {WEEK.map((w) => <div key={w} className="text-center text-xs font-medium text-slate-500 pb-1">{w}</div>)}
          {cells.map((d, i) => {
            if (!d) return <div key={`e${i}`} />;
            const k = ymd(new Date(month.getFullYear(), month.getMonth(), d));
            const v = byDay[k];
            const st = v ? dayState(v.tasks, k === todayKey) : null;
            const t = v?.tasks || [];
            const done = t.reduce((s, x) => s + (x.done || 0), 0);
            const total = t.reduce((s, x) => s + (x.total || 0), 0);
            const acc = t.length === 1 ? t[0].accuracy : null;
            return (
              <button key={k} onClick={() => setDay(k)} disabled={!tasks}
                className={cx("relative min-h-[76px] sm:min-h-[96px] rounded-xl p-1.5 sm:p-2 text-left ring-1 transition hover:ring-2 hover:ring-indigo-400",
                  st ? STATE[st].cell : isFuture(k) ? "bg-white ring-slate-100 text-slate-300" : "bg-white ring-slate-200 text-slate-500",
                  k === todayKey && "ring-2 ring-indigo-500")}>
                <div className="flex items-center justify-between">
                  <span className="text-sm font-semibold tabular-nums">{d}</span>
                  {v?.spont?.length > 0 && (
                    <span className="inline-flex items-center gap-0.5 text-[10px] font-semibold text-violet-600"><Sparkles className="w-3 h-3" />{v.spont.length}</span>
                  )}
                </div>
                {t.length > 0 && (
                  <div className="mt-1 space-y-0.5">
                    <div className="hidden sm:block font-mono text-[11px] font-semibold truncate">{t.map((x) => x.code).join(", ")}</div>
                    <div className="text-[11px] tabular-nums">{num(done)}/{num(total)}</div>
                    {acc != null && <div className="text-xs font-bold tabular-nums">{accText(acc)}</div>}
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </Card>

      {/* Month summary */}
      <div className="space-y-4">
        <Card className="p-5">
          <div className="text-sm font-semibold text-slate-900">Resumen de {monthName}</div>
          <div className="mt-3 space-y-2.5">
            {[["green", "Días en verde"], ["amber", `Completados < ${ACC_GOOD}%`], ["red", "No completados"]].map(([k, l]) => (
              <div key={k} className="flex items-center gap-2 text-sm">
                <span className={cx("w-3 h-3 rounded", STATE[k].dot)} />
                <span className="flex-1 text-slate-600">{l}</span>
                <b className="text-slate-900 tabular-nums">{num(counts[k])}</b>
              </div>
            ))}
          </div>
          <div className="mt-4 h-2.5 rounded-full bg-slate-100 overflow-hidden flex">
            {closedDays > 0 && ["green", "amber", "red"].map((k) => (
              <div key={k} className={STATE[k].dot} style={{ width: `${(counts[k] / closedDays) * 100}%` }} />
            ))}
          </div>
          <div className="mt-2 text-xs text-slate-500">
            {closedDays ? `${num((counts.green / closedDays) * 100, 0)}% de los días cumplidos en verde` : "Sin días cerrados en este mes"}
          </div>
        </Card>
        <Card className="p-5">
          <div className="flex items-center gap-2 text-sm font-semibold text-slate-900"><Sparkles className="w-4 h-4 text-violet-500" />Auditorías espontáneas</div>
          <div className="mt-1 text-2xl font-semibold tabular-nums">{num(spont.length)}</div>
          <div className="text-xs text-slate-500">En el mes</div>
        </Card>
      </div>

      {/* One day */}
      <Drawer open={!!day} onClose={() => setDay(null)} title={day ? fmtDayLong(day) : ""} subtitle="Auditoría recurrente del día">
        {sel && (
          <div className="p-5 space-y-4">
            {sel.tasks.length === 0 && <div className="text-sm text-slate-500">No hubo tarea diaria este día.</div>}
            {sel.tasks.map((t) => {
              const st = dayState([t], day === todayKey);
              return (
                <div key={t.id} className="rounded-xl ring-1 ring-slate-200 p-4 space-y-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="font-mono font-bold text-slate-900">{t.code || "—"}</span>
                    <Pill tone={st === "green" ? "emerald" : st === "amber" ? "amber" : st === "red" ? "red" : st === "progress" ? "indigo" : "slate"}>{TASK_LABEL[t.status]}</Pill>
                    <span className="ml-auto text-sm font-semibold tabular-nums">{accText(t.accuracy)}</span>
                  </div>
                  <div className="text-xs text-slate-500">
                    {t.user_name || t.username || "—"} · {num(t.done)} de {num(t.total)} contenedores · {num(t.minutes)} min
                    {t.started_at ? ` · inicio ${hhmm(t.started_at)}` : ""}{t.finished_at ? ` · fin ${hhmm(t.finished_at)}` : ""}
                  </div>
                  <ul className="divide-y divide-slate-100 rounded-lg ring-1 ring-slate-100">
                    {(t.items || []).map((i, k) => {
                      const ok = i.audit_status === "closed";
                      const Icon = ok ? CheckCircle2 : t.status === "expired" || t.status === "pending" ? XCircle : Circle;
                      return (
                        <li key={k}>
                          <button disabled={!i.audit_id} onClick={() => setAuditId(i.audit_id)}
                            className="w-full px-3 py-2 flex items-center gap-3 text-left text-sm hover:bg-slate-50 disabled:hover:bg-transparent">
                            <Icon className={cx("w-4 h-4", ok ? "text-emerald-600" : "text-red-500")} />
                            <span className="font-mono font-semibold w-12">{i.box_code}</span>
                            <span className="flex-1 text-xs text-slate-500">{i.location_code}{i.container_code ? ` · Div. ${i.container_code}` : ""}</span>
                            {ok ? <Pill tone={accTone(i.accuracy)}>{accText(i.accuracy)}</Pill> : <Pill tone="red">No auditado</Pill>}
                          </button>
                        </li>
                      );
                    })}
                  </ul>
                </div>
              );
            })}
            {sel.spont.length > 0 && (
              <div className="space-y-2">
                <div className="text-sm font-semibold text-slate-800 flex items-center gap-2"><Sparkles className="w-4 h-4 text-violet-500" />Espontáneas</div>
                <ul className="divide-y divide-slate-100 rounded-xl ring-1 ring-slate-200">
                  {sel.spont.map((a) => (
                    <li key={a.id}>
                      <button onClick={() => setAuditId(a.id)} className="w-full px-3 py-2 flex items-center gap-3 text-left text-sm hover:bg-slate-50">
                        <span className="font-mono text-xs font-semibold text-violet-700">{a.audit_code}</span>
                        <span className="font-mono font-semibold">{a.box_code}</span>
                        <span className="flex-1 text-xs text-slate-500">{a.location_code} · {hhmm(a.finished_at)}</span>
                        <Pill tone={accTone(a.accuracy)}>{accText(a.accuracy)}</Pill>
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
            )}
          </div>
        )}
      </Drawer>
      <AuditDetailDrawer id={auditId} onClose={() => setAuditId(null)} />
    </div>
  );
}