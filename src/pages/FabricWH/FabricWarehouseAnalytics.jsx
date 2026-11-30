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
//   Devoluciones       Regresados de inspección (with the yards / meters
//                      balance) and Devueltos a proveedor, by date range
// Clicking a stage or a division in Resumen opens the matching tab.
// Wide screens: the page (and its navbar) use up to 1920px instead of 1280px.
//
//   import FabricWarehouseAnalytics from "./components/FabricWH/FabricWarehouseAnalytics";
//   <Route path="/fabric-wh-analytics" element={<FabricWarehouseAnalytics />} />
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  LayoutDashboard, Map as MapIcon, Boxes, FileBarChart, DownloadCloud, ScanLine, Microscope,
  ArrowRight, Undo2, RefreshCw, CheckCircle2, AlertTriangle, CalendarClock, Clock, MapPin,
  ArrowDownToLine, ArrowUpFromLine, ChevronRight, Container, Layers, Eye,
  PackageCheck, Download, ThumbsDown, Ruler, Truck,
} from "lucide-react";
import NavCeo from "../../components/NavCeo";
import FabricYardMap from "../../components/FabricWH/FabricYardMap";
import FabricInventory from "../../components/FabricWH/FabricInventory";
import FabricReports from "../../components/FabricWH/FabricReports";
import {
  api, num, cx, Card, CardHeader, Button, SegTabs, EmptyState, Banner, FabricUIProvider,
  todayStr, fmtTime, locationText, StatCard, RollTable, SearchInput, Pill, inputCls,
  fmtDateTime, downloadCsv, useRollDrawer,
} from "../../components/FabricWH/fabricShared";

const TAB_KEY = "ceoFabricTab";
const TABS = [
  { key: "resumen", label: "Resumen", icon: LayoutDashboard },
  { key: "ubicaciones", label: "Ubicaciones", icon: MapIcon },
  { key: "inventario", label: "Inventario", icon: Boxes },
  { key: "movimientos", label: "Entradas y salidas", icon: FileBarChart },
  { key: "devoluciones", label: "Devoluciones", icon: Undo2 },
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
  // Which list Devoluciones opens with.
  const [ret, setRet] = useState({ view: "inspection", n: 0 });

  useEffect(() => { sessionStorage.setItem(TAB_KEY, tab); window.scrollTo({ top: 0 }); }, [tab]);

  const go = useCallback((to, opts = {}) => {
    if (to === "inventario") setInv((p) => ({ status: opts.status || "in_stock", aged: !!opts.aged, n: p.n + 1 }));
    if (to === "devoluciones") setRet((p) => ({ view: opts.view || p.view, n: p.n + 1 }));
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
          {tab === "devoluciones" && <ReturnsTab key={ret.n} initialView={ret.view} />}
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
  const [fromInsp, setFromInsp] = useState(null); // returned from inspection today (null = server without it)
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setLoading(true); setError(null);
    try {
      const t = todayStr();
      const [r, c, inb, out, back] = await Promise.all([
        api("/dashboard"),
        api("/containers"),
        api(`/reports/inbound?from=${t}&to=${t}`),
        api(`/reports/outbound?from=${t}&to=${t}`),
        api(`/inspection/returns?from=${t}&to=${t}`).catch(() => null),
      ]);
      setFromInsp(back ? back.returns || [] : null);
      setD(r.dashboard);
      setAging(r.agingDays || 30);
      setContainers(c.containers || []);
      const backRows = (back?.returns || []).map((x) => ({ ...x, type: "inspection_back", movement_id: `b${x.id}`, moved_at: x.created_at }));
      setActivity([...(inb.rows || []), ...(out.rows || []), ...backRows]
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
          <button type="button" onClick={() => onGo("devoluciones", { view: "supplier" })} className="inline-flex items-center gap-1.5 hover:text-slate-800">
            <Undo2 className="w-4 h-4" /> Devueltos a proveedor: <b className="text-slate-800 fab-tnum">{num(s("returned").rolls)}</b> ({num(s("returned").yards, 1)} yd)
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
          </button>
          <button type="button" onClick={() => onGo("devoluciones", { view: "inspection" })} className="inline-flex items-center gap-1.5 hover:text-slate-800">
            <PackageCheck className="w-4 h-4" /> Regresados de inspección
            <ChevronRight className="w-3.5 h-3.5 text-slate-300" />
          </button>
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
          <div className="grid grid-cols-2 sm:grid-cols-4 divide-x divide-slate-100 border-b border-slate-100">
            {[
              ["Recibidos", d?.today?.received, "text-emerald-600", () => onGo("movimientos")],
              ["A inspección", d?.today?.toInspection, "text-violet-600", () => onGo("movimientos")],
              ["De inspección", fromInsp ? fromInsp.length : null, "text-indigo-600", () => onGo("devoluciones", { view: "inspection" })],
              ["A proveedor", d?.today?.returned, "text-slate-600", () => onGo("devoluciones", { view: "supplier" })],
            ].map(([label, v, cls, onClick]) => (
              <button key={label} type="button" onClick={onClick} className="px-2 py-3 text-center hover:bg-slate-50 transition">
                <div className={cx("text-2xl font-semibold fab-tnum", cls)}>{v == null ? "—" : num(v)}</div>
                <div className="text-xs text-slate-500">{label}</div>
              </button>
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
                    : a.type === "inspection_back"
                      ? <PackageCheck className="w-4 h-4 text-indigo-600 shrink-0" />
                      : <ArrowUpFromLine className={cx("w-4 h-4 shrink-0", a.type === "inspection_out" ? "text-violet-600" : "text-slate-500")} />}
                  <span className="font-mono text-slate-900">{a.roll_no}</span>
                  <span className="text-slate-500 truncate flex-1">
                    {a.type === "received" ? `→ ${locationText(a)}`
                      : a.type === "inspection_back" ? `de inspección · ${num(a.yards_balance, 1)} yd → ${a.box_code || "—"}`
                      : a.type === "inspection_out" ? "a inspección" : "devuelto a proveedor"}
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

// ---------------------------------------------------------------------------
// Devoluciones — rolls back from inspection (with their balance) and rolls
// returned to the supplier, for a date range.
// ---------------------------------------------------------------------------
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const addDays = (str, n) => { const d = new Date(`${str}T00:00:00`); d.setDate(d.getDate() + n); return ymd(d); };
const RANGES = [
  ["today", "Hoy", () => [todayStr(), todayStr()]],
  ["7d", "7 días", () => [addDays(todayStr(), -6), todayStr()]],
  ["30d", "30 días", () => [addDays(todayStr(), -29), todayStr()]],
  ["month", "Este mes", () => [`${todayStr().slice(0, 8)}01`, todayStr()]],
  ["lastMonth", "Mes pasado", () => {
    const first = new Date(`${todayStr().slice(0, 8)}01T00:00:00`);
    const end = new Date(first); end.setDate(0);
    return [ymd(new Date(end.getFullYear(), end.getMonth(), 1)), ymd(end)];
  }],
];
const sumBy = (rows, k) => rows.reduce((a, r) => a + (Number(r[k]) || 0), 0);
const localDay = (ts) => (ts ? ymd(new Date(ts)) : "");

function ReturnsTab({ initialView = "inspection" }) {
  const [view, setView] = useState(initialView);
  const [range, setRange] = useState("30d");
  const [[from, to], setDates] = useState(() => RANGES[2][2]());
  const [q, setQ] = useState("");

  const pickRange = (k) => { setRange(k); setDates(RANGES.find((x) => x[0] === k)[2]()); };
  const setFrom = (v) => { if (v) { setRange("custom"); setDates(([, b]) => [v, b < v ? v : b]); } };
  const setTo = (v) => { if (v) { setRange("custom"); setDates(([a]) => [a > v ? v : a, v]); } };

  return (
    <div className="space-y-5">
      <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-3">
        <div>
          <h2 className="text-lg font-semibold text-slate-900">Devoluciones</h2>
          <p className="text-xs text-slate-500">Rollos que regresaron de inspección con su saldo, y rollos devueltos al proveedor.</p>
        </div>
        <SegTabs
          value={view}
          onChange={setView}
          tabs={[
            { key: "inspection", label: "Regresados de inspección", icon: PackageCheck },
            { key: "supplier", label: "Devueltos a proveedor", icon: Truck },
          ]}
        />
      </div>

      <Card className="p-3 sm:p-4 flex flex-wrap items-center gap-2">
        {RANGES.map(([k, label]) => (
          <button key={k} type="button" onClick={() => pickRange(k)}
            className={cx("rounded-lg px-3 py-1.5 text-sm font-medium transition",
              range === k ? "bg-slate-900 text-white" : "text-slate-600 hover:bg-slate-100")}>
            {label}
          </button>
        ))}
        <span className="inline-flex items-center gap-2 text-sm text-slate-500">
          <input type="date" value={from} max={todayStr()} onChange={(e) => setFrom(e.target.value)} className={cx(inputCls, "py-1.5 text-sm")} aria-label="Desde" />
          a
          <input type="date" value={to} max={todayStr()} onChange={(e) => setTo(e.target.value)} className={cx(inputCls, "py-1.5 text-sm")} aria-label="Hasta" />
        </span>
        <SearchInput value={q} onChange={setQ} placeholder="Rollo, PO, tela, proveedor…" className="flex-1 min-w-[220px]" />
      </Card>

      {view === "inspection"
        ? <FromInspection from={from} to={to} q={q} />
        : <ToSupplier from={from} to={to} q={q} />}
    </div>
  );
}

const textHit = (r, q, keys) => !q || keys.some((k) => String(r[k] ?? "").toLowerCase().includes(q));

function FromInspection({ from, to, q }) {
  const openRoll = useRollDrawer();
  const [rows, setRows] = useState(null);
  const [error, setError] = useState(null);
  const [result, setResult] = useState("all");

  const load = useCallback(async () => {
    setRows(null); setError(null);
    try {
      const d = await api(`/inspection/returns?from=${from}&to=${to}`);
      setRows((d.returns || []).map((x) => ({ ...x, rid: x.id, id: `ret-${x.id}`, used: (Number(x.yards_before) || 0) - (Number(x.yards_balance) || 0) })));
    } catch (e) {
      setError(/404|Not Found|Cannot GET/i.test(e.message)
        ? "El servidor todavía no tiene «Recibir de inspección». Aparecerá aquí al instalar esa actualización."
        : e.message);
      setRows([]);
    }
  }, [from, to]);
  useEffect(() => { load(); }, [load]);

  const t = q.trim().toLowerCase();
  const base = useMemo(() => (rows || []).filter((r) => textHit(r, t, ["roll_no", "po_number", "supplier", "fabric_name", "color", "lot", "box_code", "location_code", "note", "user_name"])), [rows, t]);
  const shown = result === "all" ? base : base.filter((r) => r.result === result);
  const approved = base.filter((r) => r.result === "approved").length;
  const rejected = base.length - approved;
  const before = sumBy(base, "yards_before"), balance = sumBy(base, "yards_balance");
  const used = before - balance;

  const cols = [
    { key: "created_at", label: "Fecha", render: (r) => fmtDateTime(r.created_at), sortValue: (r) => r.created_at },
    { key: "roll_no", label: "Rollo", mono: true },
    { key: "fabric_name", label: "Tela", render: (r) => <span>{r.fabric_name || "—"} <span className="text-slate-400">· {r.color || "—"}</span></span> },
    { key: "po_number", label: "PO" },
    { key: "result", label: "Resultado", render: (r) => <Pill tone={r.result === "approved" ? "emerald" : "red"}>{r.result === "approved" ? "Aprobado" : "Rechazado"}</Pill> },
    { key: "yards_before", label: "Antes yd", align: "right", render: (r) => num(r.yards_before, 2) },
    { key: "yards_balance", label: "Saldo yd", align: "right", render: (r) => <b className="text-slate-900">{num(r.yards_balance, 2)}</b> },
    { key: "meters_balance", label: "Saldo m", align: "right", render: (r) => num(r.meters_balance, 2) },
    { key: "used", label: "Usado yd", align: "right", render: (r) => (r.used > 0 ? <span className="text-indigo-700">−{num(r.used, 2)}</span> : <span className="text-slate-300">0</span>) },
    { key: "box_code", label: "Guardado en", render: (r) => [r.box_code, r.location_code].filter(Boolean).join(" · ") || "—" },
    { key: "note", label: "Nota", className: "max-w-[220px] truncate" },
    { key: "user_name", label: "Usuario" },
  ];

  const exportCsv = () => downloadCsv(`regresados-de-inspeccion-${from}_${to}.csv`, [
    { label: "Fecha", get: (r) => fmtDateTime(r.created_at) },
    { label: "Rollo", key: "roll_no" }, { label: "PO", key: "po_number" }, { label: "Proveedor", key: "supplier" },
    { label: "Tela", key: "fabric_name" }, { label: "Color", key: "color" }, { label: "Lote", key: "lot" },
    { label: "Resultado", get: (r) => (r.result === "approved" ? "Aprobado" : "Rechazado") },
    { label: "Yardas antes", key: "yards_before" }, { label: "Metros antes", key: "meters_before" },
    { label: "Saldo yardas", key: "yards_balance" }, { label: "Saldo metros", key: "meters_balance" },
    { label: "Yardas usadas", get: (r) => r.used.toFixed(2) },
    { label: "Contenedor", key: "box_code" }, { label: "Lugar", key: "location_code" },
    { label: "Nota", key: "note" }, { label: "Usuario", key: "user_name" },
  ], shown);

  return (
    <div className="space-y-5">
      {error && <Banner kind="warn">{error}</Banner>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={PackageCheck} label="Rollos regresados" value={rows ? base.length : "·"} sub={`${num(approved)} aprobados · ${num(rejected)} rechazados`} tone="indigo" onClick={() => setResult("all")} />
        <StatCard icon={Ruler} label="Saldo regresado" value={rows ? `${num(balance, 1)} yd` : "·"} sub={`${num(sumBy(base, "meters_balance"), 1)} m`} tone="emerald" />
        <StatCard icon={ArrowUpFromLine} label="Usado en inspección" value={rows ? `${num(used, 1)} yd` : "·"} sub={before ? `${num((used / before) * 100, 1)}% de ${num(before, 0)} yd` : "—"} tone="violet" />
        <StatCard icon={ThumbsDown} label="Rechazados" value={rows ? rejected : "·"} sub={rejected ? "Clic para verlos" : "Ninguno"} tone={rejected ? "red" : "slate"} onClick={() => setResult("rejected")} />
      </div>
      <Card className="overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center gap-3">
          <SegTabs size="sm" value={result} onChange={setResult} tabs={[
            { key: "all", label: "Todos", count: base.length },
            { key: "approved", label: "Aprobados", count: approved },
            { key: "rejected", label: "Rechazados", count: rejected },
          ]} />
          <span className="ml-auto text-xs text-slate-400 fab-tnum">{shown.length} rollo(s) · {num(sumBy(shown, "yards_balance"), 1)} yd de saldo</span>
          <Button size="sm" variant="secondary" icon={Download} disabled={!shown.length} onClick={exportCsv}>Exportar</Button>
        </div>
        <RollTable
          rows={shown}
          columns={cols}
          loading={!rows}
          onRowClick={(r) => openRoll({ ...r, id: r.roll_id })}
          defaultSort={{ key: "created_at", dir: "desc" }}
          empty={<EmptyState icon={PackageCheck} title="Ningún rollo regresó de inspección en este periodo" />}
        />
      </Card>
    </div>
  );
}

function ToSupplier({ from, to, q }) {
  const [all, setAll] = useState(null);
  const [error, setError] = useState(null);

  const load = useCallback(async () => {
    setAll(null); setError(null);
    try {
      const d = await api("/rolls?status=returned&limit=5000");
      setAll(d.rolls || []);
    } catch (e) { setError(e.message); setAll([]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const t = q.trim().toLowerCase();
  const rows = useMemo(() => (all || []).filter((r) => {
    const day = localDay(r.out_at);
    return day >= from && day <= to && textHit(r, t, ["roll_no", "po_number", "supplier", "supplier_code", "fabric_name", "color", "lot", "out_reason", "out_reference"]);
  }), [all, from, to, t]);

  const tally = (keyFn) => {
    const m = new Map();
    for (const r of rows) {
      const k = keyFn(r);
      const c = m.get(k) || { k, rolls: 0, yards: 0 };
      c.rolls++; c.yards += Number(r.yards) || 0; m.set(k, c);
    }
    return [...m.values()].sort((a, b) => b.yards - a.yards);
  };
  const bySupplier = tally((r) => r.supplier || r.supplier_code || "Sin proveedor");
  const byReason = tally((r) => String(r.out_reason || "Sin motivo").split(" — ")[0]);
  const yards = sumBy(rows, "yards");

  const cols = [
    { key: "out_at", label: "Fecha", render: (r) => fmtDateTime(r.out_at), sortValue: (r) => r.out_at },
    { key: "roll_no", label: "Rollo", mono: true },
    { key: "supplier", label: "Proveedor" },
    { key: "po_number", label: "PO" },
    { key: "fabric_name", label: "Tela", render: (r) => <span>{r.fabric_name || "—"} <span className="text-slate-400">· {r.color || "—"}</span></span> },
    { key: "lot", label: "Lote" },
    { key: "yards", label: "Yardas", align: "right", render: (r) => num(r.yards, 1) },
    { key: "out_reason", label: "Motivo", className: "max-w-[280px] truncate" },
    { key: "out_reference", label: "Referencia", mono: true },
  ];

  const exportCsv = () => downloadCsv(`devueltos-a-proveedor-${from}_${to}.csv`, [
    { label: "Fecha", get: (r) => fmtDateTime(r.out_at) },
    { label: "Rollo", key: "roll_no" }, { label: "Proveedor", key: "supplier" }, { label: "Código proveedor", key: "supplier_code" },
    { label: "PO", key: "po_number" }, { label: "Tela", key: "fabric_name" }, { label: "Color", key: "color" }, { label: "Lote", key: "lot" },
    { label: "Yardas", key: "yards" }, { label: "Metros", key: "meters" },
    { label: "Motivo", key: "out_reason" }, { label: "Referencia", key: "out_reference" },
  ], rows);

  const Breakdown = ({ title, items }) => {
    const max = Math.max(1, ...items.map((x) => x.yards));
    return (
      <Card className="overflow-hidden">
        <CardHeader title={title} />
        {items.length === 0 ? <div className="px-5 py-6 text-sm text-slate-400 text-center">Sin devoluciones en este periodo.</div> : (
          <ul className="px-5 py-3 space-y-3">
            {items.slice(0, 6).map((x) => (
              <li key={x.k}>
                <div className="flex items-baseline justify-between gap-3 text-sm">
                  <span className="text-slate-700 truncate">{x.k}</span>
                  <span className="text-slate-500 fab-tnum shrink-0">{num(x.rolls)} rollo(s) · {num(x.yards, 1)} yd</span>
                </div>
                <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                  <div className="h-full rounded-full bg-red-400" style={{ width: `${(x.yards / max) * 100}%` }} />
                </div>
              </li>
            ))}
          </ul>
        )}
      </Card>
    );
  };

  return (
    <div className="space-y-5">
      {error && <Banner kind="err">{error}</Banner>}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-4">
        <StatCard icon={Undo2} label="Rollos devueltos" value={all ? rows.length : "·"} tone="red" />
        <StatCard icon={Ruler} label="Yardas devueltas" value={all ? `${num(yards, 1)} yd` : "·"} sub={`${num(sumBy(rows, "meters"), 1)} m`} tone="amber" />
        <StatCard icon={Truck} label="Proveedores" value={all ? bySupplier.length : "·"} sub={bySupplier[0] ? `Más: ${bySupplier[0].k}` : "—"} />
        <StatCard icon={AlertTriangle} label="Motivo principal" value={byReason[0] ? num(byReason[0].rolls) : all ? 0 : "·"} sub={byReason[0]?.k || "—"} />
      </div>
      <div className="grid lg:grid-cols-2 gap-5">
        <Breakdown title="Por proveedor" items={bySupplier} />
        <Breakdown title="Por motivo" items={byReason} />
      </div>
      <Card className="overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-3">
          <span className="font-semibold text-slate-800">Rollos devueltos</span>
          <span className="ml-auto text-xs text-slate-400 fab-tnum">{rows.length} rollo(s) · {num(yards, 1)} yd</span>
          <Button size="sm" variant="secondary" icon={Download} disabled={!rows.length} onClick={exportCsv}>Exportar</Button>
        </div>
        <RollTable
          rows={rows}
          columns={cols}
          loading={!all}
          defaultSort={{ key: "out_at", dir: "desc" }}
          empty={<EmptyState icon={Undo2} title="Ningún rollo devuelto al proveedor en este periodo" />}
        />
      </Card>
    </div>
  );
}