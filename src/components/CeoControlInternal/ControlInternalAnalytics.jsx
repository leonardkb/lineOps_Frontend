// components/CeoControlInternal/ControlInternalAnalytics.jsx
// CEO › Warehouse › Control Interno (/control-internal-analytics).
//   Calendario    each day's recurring audit (green = completed with 99–100% accuracy)
//   Bitácora      every audit with its name, person and result
//   Contenedores  the fabric warehouse as real racks (who is above / below)
// Data: /api/fabric-warehouse/control-internal/* and /audits* (roles master / admin).
import { useState, useEffect } from "react";
import { ShieldCheck, CalendarDays, ListChecks, LayoutGrid, Target, CalendarCheck, Sparkles, Percent, Layers, PackageCheck } from "lucide-react";
import NavCeo from "../NavCeo";
import { api, cx, num, accText, accTone, Stat } from "./ciaShared";
import CalendarView from "./CalendarView";
import AuditLog from "./AuditLog";
import ContainerRackView from "./ContainerRackView";

// Warehouses control interno audits. Today only the fabric warehouse has audits; when
// another one gets them, set ready: true and render its views below.
const WAREHOUSES = [
  { key: "fabric", label: "Almacén de Tela", icon: Layers, ready: true },
  { key: "finished", label: "Producto Terminado", icon: PackageCheck, ready: false },
];

const TABS = [
  { key: "calendar", label: "Calendario", icon: CalendarDays },
  { key: "log", label: "Bitácora de auditorías", icon: ListChecks },
  { key: "racks", label: "Contenedores", icon: LayoutGrid },
];

export default function ControlInternalAnalytics() {
  const [warehouse, setWarehouse] = useState("fabric");
  const [tab, setTab] = useState("calendar");
  const wh = WAREHOUSES.find((w) => w.key === warehouse);
  const [t, setT] = useState(null);

  useEffect(() => {
    api("/control-internal/history?days=30").then((h) => setT(h.totals)).catch(() => setT({}));
  }, []);

  return (
    <div className="min-h-screen bg-slate-50">
      <NavCeo />
      <main className="w-full px-4 sm:px-6 xl:px-10 py-6 space-y-6">
        <div className="flex flex-wrap items-center gap-3">
          <span className="w-11 h-11 rounded-xl bg-indigo-600 text-white grid place-items-center"><ShieldCheck className="w-6 h-6" /></span>
          <div>
            <h1 className="text-2xl font-semibold text-slate-900">Control Interno</h1>
            <p className="text-sm text-slate-500">{wh.label} · auditorías recurrentes y espontáneas</p>
          </div>
          {/* Warehouse selector */}
          <div className="ml-auto inline-flex rounded-xl bg-white ring-1 ring-slate-200 p-1 shadow-sm">
            {WAREHOUSES.map((w) => (
              <button key={w.key} disabled={!w.ready} onClick={() => setWarehouse(w.key)}
                title={w.ready ? w.label : `${w.label}: próximamente`}
                className={cx("inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm",
                  warehouse === w.key ? "bg-slate-900 text-white font-semibold"
                    : w.ready ? "text-slate-600 hover:bg-slate-50" : "text-slate-300 cursor-not-allowed")}>
                <w.icon className="w-4 h-4" />{w.label}
                {!w.ready && <span className="rounded-full bg-slate-100 px-1.5 text-[10px] font-medium text-slate-400">Próximamente</span>}
              </button>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-2 xl:grid-cols-4 gap-4">
          <Stat icon={Percent} label="Cumplimiento (30 días)" tone={t?.compliance == null ? "slate" : t.compliance >= 95 ? "emerald" : t.compliance >= 80 ? "amber" : "red"}
            value={t ? (t.compliance == null ? "—" : `${num(t.compliance, 1)}%`) : "·"} sub="Contenedores auditados a tiempo" />
          <Stat icon={Target} label="Exactitud del inventario" tone={accTone(t?.accuracy)} value={t ? accText(t.accuracy) : "·"} sub="Auditorías recurrentes" />
          <Stat icon={CalendarCheck} label="Tareas diarias completas" tone="indigo"
            value={t ? `${num(t.completed || 0)} / ${num((t.completed || 0) + (t.expired || 0))}` : "·"} sub={t ? `${num(t.expired || 0)} con tiempo terminado` : ""} />
          <Stat icon={Sparkles} label="Auditorías espontáneas" tone="slate" value={t?.spontaneous ? num(t.spontaneous.audits) : "·"}
            sub={t?.spontaneous?.accuracy != null ? `Exactitud ${accText(t.spontaneous.accuracy)}` : "Últimos 30 días"} />
        </div>

        <div className="inline-flex rounded-xl bg-white ring-1 ring-slate-200 p-1 shadow-sm">
          {TABS.map((x) => (
            <button key={x.key} onClick={() => setTab(x.key)}
              className={cx("inline-flex items-center gap-2 rounded-lg px-4 py-2 text-sm",
                tab === x.key ? "bg-indigo-600 text-white font-semibold" : "text-slate-600 hover:bg-slate-50")}>
              <x.icon className="w-4 h-4" />{x.label}
            </button>
          ))}
        </div>

        {tab === "calendar" && <CalendarView />}
        {tab === "log" && <AuditLog />}
        {tab === "racks" && <ContainerRackView />}
      </main>
    </div>
  );
}