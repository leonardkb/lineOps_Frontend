// components/ControlInternal/dashboard/Dashboard.jsx
// Dashboard, same layout as Almacén de Tela:
//   greeting + date + «Actualizar»
//   Recorrido de la auditoría de hoy   (TaskJourney: the daily task stage by stage)
//   Resultados de los últimos 7/30/90 días: exactitud, contenedores auditados, faltantes,
//   sobrantes (whole fabric warehouse, from /audits/summary — same cards as Auditoría)
//   Pendientes · Contenedores de hoy · Hoy
//   Auditorías de días anteriores
import { useState, useEffect, useCallback } from "react";
import { RefreshCw, Target, Boxes, PackageX, PackagePlus, Warehouse } from "lucide-react";
import { api, num, todayStr, SegTabs, StatCard } from "../../FabricWH/fabricShared";
import { daysAgo, localDay, greeting, longDate, accTone, accText } from "../ciUtils";
import TaskJourney from "./TaskJourney";
import PendingTasks from "./PendingTasks";
import TodayContainers from "./TodayContainers";
import TodayActivity from "./TodayActivity";
import PastDaysAudits from "./PastDaysAudits";
import AuditDetailDrawer from "../audit/AuditDetailDrawer";

export default function Dashboard({ today, user, onGo }) {
  const [hist, setHist] = useState(null);
  const [audits, setAudits] = useState(null);       // last 30 days, today included
  const [openAudits, setOpenAudits] = useState([]);
  const [detailId, setDetailId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [period, setPeriod] = useState(30);          // days of the result cards
  const [summary, setSummary] = useState(null);

  const loadSummary = useCallback(async () => {
    try { setSummary(await api(`/audits/summary?days=${period}`)); } catch { setSummary({ error: true }); }
  }, [period]);
  useEffect(() => { loadSummary(); }, [loadSummary, today.data?.task?.done]);

  const load = useCallback(async () => {
    setBusy(true);
    const [h, p, o] = await Promise.all([
      api("/control-internal/history?days=30").catch(() => ({ tasks: [], totals: {} })),
      api(`/audits?mine=1&from=${daysAgo(30)}&to=${todayStr()}`).catch(() => ({ audits: [] })),
      api("/audits?status=open&mine=1").catch(() => ({ audits: [] })),
    ]);
    setHist(h); setAudits(p.audits || []); setOpenAudits(o.audits || []);
    setBusy(false);
  }, []);
  useEffect(() => { load(); }, [load, today.data?.task?.status, today.data?.task?.done]);
  const refresh = () => { load(); loadSummary(); today.load(); };
  const st = summary?.totals;
  const cov = summary?.coverage;

  const todayDate = today.data?.date || todayStr();
  const todays = (audits || []).filter((a) => localDay(a.finished_at || a.started_at) === todayDate);

  // Past days: the daily task of each day + every audit finished that day.
  const days = (() => {
    const map = new Map();
    const day = (k) => { if (!map.has(k)) map.set(k, { date: k, task: null, audits: [] }); return map.get(k); };
    (hist?.tasks || []).filter((x) => x.task_date !== todayDate).forEach((x) => { day(x.task_date).task = x; });
    (audits || []).forEach((a) => {
      const k = localDay(a.finished_at || a.started_at);
      if (k !== todayDate) day(k).audits.push(a);
    });
    return [...map.values()].sort((a, b) => (a.date < b.date ? 1 : -1));
  })();

  const firstName = String(user?.full_name || user?.username || "").trim().split(/\s+/)[0];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-slate-900">{greeting()}{firstName ? `, ${firstName}` : ""}</h1>
          <p className="text-sm text-slate-500 mt-0.5">{longDate()}</p>
        </div>
        <button onClick={refresh}
          className="inline-flex items-center gap-2 rounded-xl bg-white px-4 py-2 text-sm font-medium text-slate-700 ring-1 ring-slate-200 shadow-sm hover:bg-slate-50">
          <RefreshCw className={busy ? "w-4 h-4 animate-spin" : "w-4 h-4"} /> Actualizar
        </button>
      </div>

      <TaskJourney today={today} totals={hist?.totals} onGo={onGo} />

      {/* Results of the period — same cards as Almacén de Tela › Auditoría */}
      <div className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          {/* Which warehouse these results are for */}
          <button onClick={() => onGo("fabric")} className="flex items-center gap-2.5 text-left group">
            <span className="w-8 h-8 rounded-lg bg-indigo-50 text-indigo-600 grid place-items-center"><Warehouse className="w-4 h-4" /></span>
            <span>
              <span className="block font-semibold text-slate-900 group-hover:text-indigo-700">Almacén de Tela</span>
              <span className="block text-xs text-slate-500">Resultados de los últimos {period} días</span>
            </span>
          </button>
          <SegTabs size="sm" value={period} onChange={setPeriod}
            tabs={[[7, "7 días"], [30, "30 días"], [90, "90 días"]].map(([k, l]) => ({ key: k, label: l }))} />
        </div>
        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          <StatCard icon={Target} label="Exactitud del inventario" tone={accTone(st?.accuracy)}
            value={st ? accText(st.accuracy) : "·"}
            sub={st ? (st.audits ? `${num(st.found)} de ${num(st.found + st.missing + st.extra + st.unknown)} rollos coinciden` : "Sin auditorías en el periodo") : ""} />
          <StatCard icon={Boxes} label="Contenedores auditados" tone="indigo"
            value={cov ? `${num(cov.audited)} / ${num(cov.boxes)}` : "·"}
            sub={cov?.boxes ? `${num((cov.audited / cov.boxes) * 100, 0)}% del almacén · ${num(st?.audits || 0)} auditoría(s)` : ""}
            onClick={() => onGo("fabric")} />
          <StatCard icon={PackageX} label="Faltantes" tone={st?.missing ? "red" : "slate"}
            value={st ? num(st.missing) : "·"} sub="En el sistema, no en el contenedor" />
          <StatCard icon={PackagePlus} label="Sobrantes / desconocidos" tone={st?.extra || st?.unknown ? "amber" : "slate"}
            value={st ? num(st.extra + st.unknown) : "·"}
            sub={st ? `${num(st.extra)} en otro lugar · ${num(st.unknown)} sin registro` : ""} />
        </div>
      </div>

      <div className="grid lg:grid-cols-12 gap-5 items-start">
        <div className="lg:col-span-4"><PendingTasks today={today} openAudits={openAudits} onGo={onGo} /></div>
        <div className="lg:col-span-4"><TodayContainers today={today} onGo={onGo} onOpen={setDetailId} /></div>
        <div className="lg:col-span-4"><TodayActivity audits={todays} loading={!audits} onOpen={setDetailId} /></div>
      </div>

      <PastDaysAudits days={days} loading={!hist || !audits} onReload={load} onOpen={setDetailId} />
      <AuditDetailDrawer id={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}