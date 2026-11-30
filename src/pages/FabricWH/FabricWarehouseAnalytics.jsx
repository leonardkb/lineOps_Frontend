// components/FabricWH/FabricWarehouseAnalytics.jsx
// Almacén de Tela — vista del CEO (solo lectura).
//
// The same screens the fabric warehouse uses, in four tabs, so the CEO sees
// exactly what the warehouse sees — but can only look and export:
//   Resumen            Recorrido de los rollos · Puntos de atención · Hoy ·
//                      Ocupación por división
//   Ubicaciones        Mapa del patio (FabricYardMap, readOnly): división →
//                      lugar → contenedor → rollos
//   Inventario         FabricInventory (readOnly): search, filters, group by,
//                      roll detail, export
//   Entradas y salidas FabricReports: entradas / salidas by day, KPIs vs the
//                      previous period, export
// Clicking a stage or a division in Resumen opens the matching tab.
// Wide screens: the page (and its navbar) use up to 1920px instead of 1280px.
//
//   import FabricWarehouseAnalytics from "./components/FabricWH/FabricWarehouseAnalytics";
//   <Route path="/fabric-wh-analytics" element={<FabricWarehouseAnalytics />} />
import { useState, useEffect, useCallback } from "react";
import {
  LayoutDashboard, Map as MapIcon, Boxes, FileBarChart, DownloadCloud, ScanLine, Microscope,
  ArrowRight, Undo2, RefreshCw, CheckCircle2, AlertTriangle, CalendarClock, Clock, MapPin,
  ArrowDownToLine, ArrowUpFromLine, ChevronRight, Container, Layers, Eye,
} from "lucide-react";
import NavCeo from "../../components/NavCeo";
import FabricYardMap from "../../components/FabricWH/FabricYardMap";
import FabricInventory from "../../components/FabricWH/FabricInventory";
import FabricReports from "../../components/FabricWH/FabricReports";
import {
  api, num, cx, Card, CardHeader, Button, SegTabs, EmptyState, Banner, FabricUIProvider,
  todayStr, fmtTime, locationText,
} from "../../components/FabricWH/fabricShared";

const TAB_KEY = "ceoFabricTab";
const TABS = [
  { key: "resumen", label: "Resumen", icon: LayoutDashboard },
  { key: "ubicaciones", label: "Ubicaciones", icon: MapIcon },
  { key: "inventario", label: "Inventario", icon: Boxes },
  { key: "movimientos", label: "Entradas y salidas", icon: FileBarChart },
];
// FabricYardMap remembers its division here; Resumen sets it to open one.
const YARD_DIV_KEY = "fabricYardDivision";
// Inline style, not a Tailwind class, so it works whatever the Tailwind build includes.
const PAGE_MAX = 1920;

export default function FabricWarehouseAnalytics() {
  const [tab, setTab] = useState(() => {
    const t = sessionStorage.getItem(TAB_KEY);
    return TABS.some((x) => x.key === t) ? t : "resumen";
  });
  // Filter the inventory opens with (from a click in Resumen).
  const [inv, setInv] = useState({ status: "in_stock", aged: false, n: 0 });

  useEffect(() => { sessionStorage.setItem(TAB_KEY, tab); window.scrollTo({ top: 0 }); }, [tab]);

  const go = useCallback((to, opts = {}) => {
    if (to === "inventario") setInv((p) => ({ status: opts.status || "in_stock", aged: !!opts.aged, n: p.n + 1 }));
    if (to === "ubicaciones" && opts.divisionId != null) sessionStorage.setItem(YARD_DIV_KEY, String(opts.divisionId));
    setTab(to);
  }, []);

  return (
    <FabricUIProvider>
      <div className="min-h-screen bg-slate-50">
        <NavCeo wide />
        <main className="w-full mx-auto px-4 sm:px-6 lg:px-8 py-5 space-y-5" style={{ maxWidth: PAGE_MAX }}>
          <header className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <span className="w-10 h-10 rounded-xl bg-indigo-600 text-white flex items-center justify-center shrink-0">
                <Layers className="w-5 h-5" />
              </span>
              <div>
                <h1 className="text-xl font-bold text-slate-900">Almacén de Tela</h1>
                <p className="text-xs text-slate-500 inline-flex items-center gap-1"><Eye className="w-3.5 h-3.5" /> Vista de consulta · los datos son los mismos que ve el almacén</p>
              </div>
            </div>
            <div className="overflow-x-auto no-scrollbar -mx-4 px-4 lg:mx-0 lg:px-0">
              <SegTabs value={tab} onChange={(k) => go(k)} tabs={TABS} />
            </div>
          </header>

          {tab === "resumen" && <Overview onGo={go} />}
          {tab === "ubicaciones" && <YardTab />}
          {tab === "inventario" && (
            <FabricInventory key={inv.n} readOnly initialStatus={inv.status} initialAged={inv.aged} />
          )}
          {tab === "movimientos" && <FabricReports />}
        </main>
      </div>
    </FabricUIProvider>
  );
}

// ---------------------------------------------------------------------------
// Resumen — same cards as the warehouse dashboard, read-only.
// ---------------------------------------------------------------------------
const STAGES = [
  { key: "skytex", label: "En Skytex", hint: "Esperando llegada", icon: DownloadCloud, tone: "amber" },
  { key: "toScan", label: "Por escanear", hint: "Lista de empaque cargada", icon: ScanLine, tone: "sky" },
  { key: "in_stock", label: "En inventario", hint: "Guardados en contenedor", icon: Boxes, tone: "emerald", go: ["inventario", { status: "in_stock" }] },
  { key: "at_inspection", label: "En inspección", hint: "Con el equipo de calidad", icon: Microscope, tone: "violet", go: ["inventario", { status: "at_inspection" }] },
];
const TONE = {
  amber: { ring: "hover:ring-amber-300", icon: "bg-amber-100 text-amber-700", bar: "bg-amber-400" },
  sky: { ring: "hover:ring-sky-300", icon: "bg-sky-100 text-sky-700", bar: "bg-sky-400" },
  emerald: { ring: "hover:ring-emerald-300", icon: "bg-emerald-100 text-emerald-700", bar: "bg-emerald-500" },
  violet: { ring: "hover:ring-violet-300", icon: "bg-violet-100 text-violet-700", bar: "bg-violet-400" },
};

function Overview({ onGo }) {
  const [d, setD] = useState(null);
  const [aging, setAging] = useState(30);
  const [containers, setContainers] = useState([]);
  const [activity, setActivity] = useState([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const t = todayStr();
      const [r, c, inb, out] = await Promise.all([
        api("/dashboard"),
        api("/containers"),
        api(`/reports/inbound?from=${t}&to=${t}`),
        api(`/reports/outbound?from=${t}&to=${t}`),
      ]);
      setD(r.dashboard);
      setAging(r.agingDays || 30);
      setContainers(c.containers || []);
      setActivity([...(inb.rows || []), ...(out.rows || [])]
        .sort((a, b) => new Date(b.moved_at) - new Date(a.moved_at))
        .slice(0, 8));
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const s = (k) => d?.byStatus?.[k] || { rolls: 0, yards: 0 };
  const add = (a, b) => ({ rolls: a.rolls + b.rolls, yards: a.yards + b.yards });
  const flow = d?.flow || {
    skytex: add(s("requested"), s("assigned")),
    toScan: { rolls: 0, yards: 0 },
    waitingBox: add(s("arrived"), s("temporary")),
  };
  const stage = (k) => (k === "skytex" || k === "toScan" ? flow[k] : s(k));
  const maxStage = Math.max(1, ...STAGES.map((st) => stage(st.key).rolls));

  // What needs attention (information only; the warehouse acts on it).
  const notes = [
    d?.unrequested > 0 && { icon: AlertTriangle, tone: "red", text: `${num(d.unrequested)} rollo(s) recibidos que no estaban en la solicitud a Skytex` },
    d?.overdue > 0 && { icon: CalendarClock, tone: "amber", text: `${num(d.overdue)} rollo(s) solicitados con fecha de entrega vencida` },
    d?.aging?.rolls > 0 && { icon: Clock, tone: "red", text: `${num(d.aging.rolls)} rollo(s) llevan más de ${aging} días en inventario`, go: ["inventario", { status: "in_stock", aged: true }], action: "Ver rollos" },
    s("requested").rolls > 0 && { icon: MapPin, tone: "amber", text: `${num(s("requested").rolls)} rollo(s) en Skytex aún sin contenedor asignado` },
    d?.openInspectionRequests > 0 && { icon: Microscope, tone: "violet", text: `${d.openInspectionRequests} solicitud(es) de inspección por enviar` },
    flow.toScan.rolls > 0 && { icon: ScanLine, tone: "sky", text: `${num(flow.toScan.rolls)} rollo(s) con lista de empaque por escanear` },
    flow.waitingBox.rolls > 0 && { icon: Boxes, tone: "sky", text: `${num(flow.waitingBox.rolls)} rollo(s) escaneados esperan contenedor` },
  ].filter(Boolean);
  const NOTE_TONE = { amber: "bg-amber-100 text-amber-700", violet: "bg-violet-100 text-violet-700", red: "bg-red-100 text-red-700", sky: "bg-sky-100 text-sky-700" };

  return (
    <div className="space-y-6">
      {error && <Banner kind="err">{error}</Banner>}

      {/* Recorrido de los rollos */}
      <Card className="p-5">
        <div className="flex items-baseline justify-between gap-3 mb-4">
          <h2 className="text-sm font-semibold text-slate-900">Recorrido de los rollos</h2>
          <div className="flex items-center gap-3">
            <span className="hidden sm:inline text-xs text-slate-500">Haga clic en una etapa para ver sus rollos</span>
            <Button size="sm" variant="ghost" icon={RefreshCw} loading={loading} onClick={load}>Actualizar</Button>
          </div>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-4 gap-3 md:gap-0">
          {STAGES.map((st, i) => {
            const v = stage(st.key);
            const T = TONE[st.tone];
            const Tag = st.go ? "button" : "div";
            return (
              <div key={st.key} className="relative md:px-2 first:md:pl-0 last:md:pr-0">
                {i < STAGES.length - 1 && (
                  <div className="hidden md:flex absolute top-9 -right-2 z-10 w-4 justify-center text-slate-300">
                    <ArrowRight className="w-4 h-4" />
                  </div>
                )}
                <Tag
                  {...(st.go ? { onClick: () => onGo(...st.go), type: "button" } : {})}
                  className={cx("block w-full text-left rounded-2xl ring-1 ring-slate-200 p-4 transition focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500",
                    st.go && cx("hover:shadow-sm", T.ring))}
                >
                  <div className="flex items-center gap-2">
                    <span className={cx("w-8 h-8 rounded-lg flex items-center justify-center", T.icon)}><st.icon className="w-4 h-4" /></span>
                    <span className="text-sm font-medium text-slate-700">{st.label}</span>
                    {st.go && <ChevronRight className="w-4 h-4 text-slate-300 ml-auto" />}
                  </div>
                  <div className="mt-3 flex items-baseline gap-2">
                    <span className="text-3xl font-semibold text-slate-900 fab-tnum">{loading && !d ? "·" : num(v.rolls)}</span>
                    <span className="text-xs text-slate-500">rollos</span>
                  </div>
                  <div className="text-xs text-slate-500 fab-tnum">{num(v.yards, 1)} yd · {st.hint}</div>
                  <div className="mt-3 h-1 rounded-full bg-slate-100 overflow-hidden">
                    <div className={cx("h-full rounded-full", T.bar)} style={{ width: `${Math.round((v.rolls / maxStage) * 100)}%` }} />
                  </div>
                </Tag>
              </div>
            );
          })}
        </div>
        <div className="mt-4 pt-4 border-t border-dashed border-slate-200 flex flex-wrap gap-x-6 gap-y-1 text-sm text-slate-500">
          {flow.waitingBox.rolls > 0 && (
            <span className="inline-flex items-center gap-1.5"><Boxes className="w-4 h-4" /> Escaneados, esperando contenedor: <b className="text-slate-800 fab-tnum">{num(flow.waitingBox.rolls)}</b> ({num(flow.waitingBox.yards, 1)} yd)</span>
          )}
          <span className="inline-flex items-center gap-1.5"><Undo2 className="w-4 h-4" /> Devueltos a proveedor: <b className="text-slate-800 fab-tnum">{num(s("returned").rolls)}</b> ({num(s("returned").yards, 1)} yd)</span>
          <span>Solicitudes canceladas: <b className="text-slate-800 fab-tnum">{num(s("cancelled").rolls)}</b></span>
        </div>
      </Card>

      <div className="grid lg:grid-cols-2 gap-6 items-start">
        {/* Puntos de atención */}
        <Card className="overflow-hidden">
          <CardHeader title="Puntos de atención" subtitle={notes.length ? `${notes.length} tema(s) que el almacén está atendiendo` : "Lo que necesita atención en el almacén"} />
          {notes.length === 0 ? (
            <div className="px-5 py-6 flex items-center gap-2 text-sm text-slate-500">
              <CheckCircle2 className="w-5 h-5 text-emerald-500 shrink-0" /> Todo al día.
            </div>
          ) : (
            <ul className="divide-y divide-slate-100">
              {notes.map((t) => {
                const Row = t.go ? "button" : "div";
                return (
                  <li key={t.text}>
                    <Row
                      {...(t.go ? { onClick: () => onGo(...t.go), type: "button" } : {})}
                      className={cx("w-full px-4 py-2.5 flex items-center gap-2.5 text-left",
                        t.go && "transition hover:bg-slate-50", t.tone === "red" && "bg-red-50/50")}
                    >
                      <span className={cx("w-7 h-7 rounded-lg flex items-center justify-center shrink-0", NOTE_TONE[t.tone])}>
                        <t.icon className="w-3.5 h-3.5" />
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13px] leading-snug text-slate-700">{t.text}</span>
                        {t.action && <span className="text-xs font-medium text-indigo-600">{t.action}</span>}
                      </span>
                      {t.go && <ChevronRight className="w-4 h-4 text-slate-300 shrink-0" />}
                    </Row>
                  </li>
                );
              })}
            </ul>
          )}
        </Card>

        {/* Hoy */}
        <Card>
          <CardHeader
            title="Hoy"
            actions={<Button size="sm" variant="ghost" onClick={() => onGo("movimientos")}>Ver reportes</Button>}
          />
          <div className="grid grid-cols-3 divide-x divide-slate-100 border-b border-slate-100">
            {[
              ["Recibidos", d?.today?.received, "text-emerald-600"],
              ["A inspección", d?.today?.toInspection, "text-violet-600"],
              ["Devueltos", d?.today?.returned, "text-slate-600"],
            ].map(([label, v, cls]) => (
              <div key={label} className="px-2 py-3 text-center">
                <div className={cx("text-2xl font-semibold fab-tnum", cls)}>{num(v ?? 0)}</div>
                <div className="text-xs text-slate-500">{label}</div>
              </div>
            ))}
          </div>
          {activity.length === 0 ? (
            <div className="px-5 py-6 text-sm text-slate-400 text-center">Sin movimientos hoy.</div>
          ) : (
            <ul className="px-5 py-3 space-y-2.5">
              {activity.map((a) => (
                <li key={`${a.type}-${a.movement_id}`} className="flex items-center gap-3 text-sm">
                  {a.type === "received"
                    ? <ArrowDownToLine className="w-4 h-4 text-emerald-600 shrink-0" />
                    : <ArrowUpFromLine className={cx("w-4 h-4 shrink-0", a.type === "inspection_out" ? "text-violet-600" : "text-slate-500")} />}
                  <span className="font-mono text-slate-900">{a.roll_no}</span>
                  <span className="text-slate-500 truncate flex-1">
                    {a.type === "received" ? `→ ${locationText(a)}` : a.type === "inspection_out" ? "a inspección" : "devuelto"}
                  </span>
                  <span className="text-xs text-slate-400 fab-tnum">{fmtTime(a.moved_at)}</span>
                </li>
              ))}
            </ul>
          )}
        </Card>
      </div>

      {/* Ocupación por división */}
      <Card>
        <CardHeader
          title="Ocupación por división"
          subtitle="Contenedores colocados y rollos guardados / reservados · clic para ver el mapa"
          actions={<Button size="sm" variant="ghost" onClick={() => onGo("ubicaciones")}>Ver mapa</Button>}
        />
        {containers.length === 0 ? (
          <EmptyState icon={Container} title={loading ? "Cargando…" : "Aún no hay divisiones"} />
        ) : (
          <div className="p-5 grid gap-4" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(min(100%, 300px), 1fr))" }}>
            {containers.map((c) => {
              const locs = (c.locations || []).filter((l) => l.box_code);
              const spots = (c.locations || []).length;
              const stored = locs.reduce((a, l) => a + Number(l.stored || 0), 0);
              const reserved = locs.reduce((a, l) => a + Number(l.reserved || 0), 0);
              const capKnown = locs.every((l) => l.capacity != null) && locs.length > 0;
              const cap = capKnown ? locs.reduce((a, l) => a + Number(l.capacity), 0) : null;
              const yards = locs.reduce((a, l) => a + Number(l.yards || 0), 0);
              return (
                <button key={c.id} type="button" onClick={() => onGo("ubicaciones", { divisionId: c.id })}
                  className="text-left rounded-xl ring-1 ring-slate-200 p-4 transition hover:ring-indigo-300 hover:shadow-sm focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500">
                  <div className="flex items-baseline justify-between">
                    <span className="font-semibold text-slate-900">División {c.code}</span>
                    <span className="text-xs text-slate-500 fab-tnum">{num(yards, 0)} yd</span>
                  </div>
                  {c.name && <div className="text-xs text-slate-500">{c.name}</div>}
                  <div className="mt-3 h-2 rounded-full bg-slate-100 overflow-hidden flex">
                    {cap ? (
                      <>
                        <div className="h-full bg-emerald-500" style={{ width: `${(stored / cap) * 100}%` }} />
                        <div className="h-full bg-sky-300" style={{ width: `${(reserved / cap) * 100}%` }} />
                      </>
                    ) : <div className="h-full bg-emerald-500" style={{ width: stored ? "100%" : "0%" }} />}
                  </div>
                  <div className="mt-2 text-xs text-slate-500 flex flex-wrap gap-x-3">
                    <span><span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1" />{stored} guardados</span>
                    <span><span className="inline-block w-2 h-2 rounded-full bg-sky-300 mr-1" />{reserved} reservados</span>
                    <span>{cap ? `${Math.max(0, cap - stored - reserved)} libres` : ""}</span>
                    <span className="w-full">{locs.length}/{spots} lugares con contenedor</span>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ubicaciones — the yard map, read-only.
// ---------------------------------------------------------------------------
function YardTab() {
  const [data, setData] = useState({ divisions: [], unplaced: [], agingDays: 30 });
  const [version, setVersion] = useState(0);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const c = await api("/containers");
      setData({ divisions: c.containers || [], unplaced: c.unplacedBoxes || [], agingDays: c.agingDays || 30 });
      setVersion((v) => v + 1);
    } catch (e) { setError(e.message); }
    finally { setLoading(false); }
  }, []);
  useEffect(() => { load(); }, [load]);

  return (
    <div className="space-y-3">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Ubicaciones</h2>
          <p className="text-xs text-slate-500">Seleccione un contenedor para ver sus rollos. Busque por contenedor (F01), lugar (A01) o rollo.</p>
        </div>
        <Button variant="secondary" icon={RefreshCw} loading={loading} onClick={load}>Actualizar</Button>
      </div>
      {error && <Banner kind="err">{error}</Banner>}
      {!loading && data.divisions.length === 0 ? (
        <Card><EmptyState icon={MapIcon} title="Aún no hay divisiones" /></Card>
      ) : (
        <FabricYardMap
          readOnly
          divisions={data.divisions}
          unplaced={data.unplaced}
          agingDays={data.agingDays}
          version={version}
        />
      )}
    </div>
  );
}