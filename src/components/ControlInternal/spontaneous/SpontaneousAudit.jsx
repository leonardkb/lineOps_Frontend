// components/ControlInternal/spontaneous/SpontaneousAudit.jsx
// Control interno › Auditoría espontánea:
//   - no daily task and no timer here; any container, whenever control interno decides
//   - every audit started here is kind «espontanea» with its own name AE-00001, AE-00002…
//   - the user ONLY scans rolls: the first roll opens the audit on its container, then
//     every roll inside, «Terminar», and the result shows Presentes / No presentes /
//     Sobrantes (../audit/AuditScanner.jsx, shared with the recurring audit)
//   - read only results: control interno does not move rolls (the warehouse corrects)
//   - blind count: the server never sends control interno how many rolls a container
//     should have, so «No presentes» is only known after «Terminar»
//
//   Auditar        scan rolls → «Terminar» → result → scan a roll of the next container.
//   Historial      my spontaneous audits with their accuracy; click one for its detail.
//   Por contenedor every container with its last audit (or «nunca auditado»).
// Accuracy = presentes ÷ (presentes + no presentes + sobrantes).
// Props (from ControlInternal.jsx): startBoxId — open this container right away
// (sent from Almacén de Tela); onStarted — called once it is taken.
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  ScanLine, History, LayoutGrid, CheckCircle2, ClipboardCheck,
  PackageX, PackagePlus, Target, Boxes, Download, RefreshCw, Clock,
} from "lucide-react";
import {
  api, num, cx, Card, CardHeader, Button, SegTabs, StatCard, RollTable, EmptyState,
  Banner, Pill, fmtDateTime, timeAgo, todayStr, downloadCsv,
} from "../../FabricWH/fabricShared";
import AuditScanner from "../audit/AuditScanner";
import AuditDetailDrawer from "../audit/AuditDetailDrawer";

const PERIODS = [[7, "7 días"], [30, "30 días"], [90, "90 días"]];
const accTone = (a) => (a == null ? "slate" : a >= 98 ? "emerald" : a >= 90 ? "amber" : "red");
const accText = (a) => (a == null ? "—" : `${num(a, 1)}%`);
const ACC_TEXT_CLS = { emerald: "text-emerald-700", amber: "text-amber-700", red: "text-red-700", slate: "text-slate-400" };
const ACC_BG_CLS = { emerald: "bg-emerald-500", amber: "bg-amber-400", red: "bg-red-500", slate: "bg-slate-300" };
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };

export default function SpontaneousAudit({ startBoxId: sentBoxId = null, onStarted: onSentTaken = () => {} }) {
  const [view, setView] = useState("run");
  const [days, setDays] = useState(30);
  const [summary, setSummary] = useState(null);
  const [startBoxId, setStartBoxId] = useState(sentBoxId);   // «auditar» from Por contenedor / Almacén de Tela
  useEffect(() => { if (sentBoxId) { setStartBoxId(sentBoxId); setView("run"); onSentTaken(); } }, [sentBoxId]); // eslint-disable-line react-hooks/exhaustive-deps
  const [detailId, setDetailId] = useState(null);
  const [version, setVersion] = useState(0);

  const loadSummary = useCallback(async () => {
    try { setSummary(await api(`/audits/summary?days=${days}`)); } catch { setSummary({ error: true }); }
  }, [days]);
  useEffect(() => { loadSummary(); }, [loadSummary, version]);

  const changed = () => setVersion((v) => v + 1);
  const t = summary?.totals;
  const cov = summary?.coverage;
  const notAvailable = summary?.error;

  const tabs = [
    { key: "run", label: "Auditar", icon: ScanLine },
    { key: "history", label: "Historial", icon: History },
    { key: "boxes", label: "Por contenedor", icon: LayoutGrid },
  ];

  return (
    <div className="space-y-5">
      {notAvailable && <Banner kind="warn">El servidor todavía no tiene la auditoría de inventario. Aparecerá al instalar esa actualización.</Banner>}

      {/* Accuracy at a glance. On the PDA it is hidden while auditing so the scanner stays on screen. */}
      <div className={cx("flex-wrap items-center justify-between gap-3", view === "run" ? "hidden lg:flex" : "flex")}>
        <p className="text-sm text-slate-500">Resultados de los últimos {days} días</p>
        <SegTabs size="sm" value={days} onChange={setDays} tabs={PERIODS.map(([k, l]) => ({ key: k, label: l }))} />
      </div>
      <div className={cx("grid-cols-2 lg:grid-cols-4 gap-4", view === "run" ? "hidden lg:grid" : "grid")}>
        <StatCard icon={Target} label="Exactitud del inventario" tone={accTone(t?.accuracy) === "slate" ? "slate" : accTone(t?.accuracy)}
          value={t ? accText(t.accuracy) : "·"} sub={t ? (t.audits ? `${num(t.found)} de ${num(t.found + t.missing + t.extra + t.unknown)} rollos coinciden` : "Sin auditorías en el periodo") : ""} />
        <StatCard icon={Boxes} label="Contenedores auditados" tone="indigo"
          value={cov ? `${num(cov.audited)} / ${num(cov.boxes)}` : "·"}
          sub={cov?.boxes ? `${num((cov.audited / cov.boxes) * 100, 0)}% del almacén · ${num(t?.audits || 0)} auditoría(s)` : ""}
          onClick={() => setView("boxes")} />
        <StatCard icon={PackageX} label="No presentes" tone={t?.missing ? "red" : "slate"} value={t ? t.missing : "·"} sub="En el sistema, no en el contenedor" />
        <StatCard icon={PackagePlus} label="Sobrantes" tone={t?.extra || t?.unknown ? "amber" : "slate"}
          value={t ? t.extra + t.unknown : "·"} sub={t ? `${num(t.extra)} de otro lugar · ${num(t.unknown)} sin registro` : ""} />
      </div>

      <div className="overflow-x-auto no-scrollbar">
        <SegTabs value={view} onChange={setView} tabs={tabs} />
      </div>

      {view === "run" && (
        <AuditRun startBoxId={startBoxId} onStarted={() => setStartBoxId(null)} summary={summary} onChanged={changed} />
      )}
      {view === "history" && <AuditHistory days={days} version={version} onOpen={setDetailId} />}
      {view === "boxes" && (
        <AuditBoxes
          summary={summary}
          onOpen={setDetailId}
          onAudit={(boxId) => { setStartBoxId(boxId); setView("run"); }}
        />
      )}

      <AuditDetailDrawer id={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}

// ---------------------------------------------------------------------------
// Auditar (PDA): only rolls are scanned. Open audits can be tapped to continue them;
// «Sugeridos» only says where to go next (the audit starts by scanning a roll there).
// ---------------------------------------------------------------------------
function AuditRun({ startBoxId, onStarted, summary, onChanged }) {
  // Containers audited longest ago (never first) that have rolls.
  const suggestions = useMemo(() => (summary?.boxes || [])
    .filter((b) => (b.stored == null || b.stored > 0) && !b.open_audit_id)   // stored null = hidden (blind count)
    .sort((a, b) => (a.finished_at ? new Date(a.finished_at).getTime() : 0) - (b.finished_at ? new Date(b.finished_at).getTime() : 0))
    .slice(0, 6), [summary]);

  const aside = (
    <Card className="overflow-hidden">
      <CardHeader title="Sugeridos" subtitle="Contenedores que llevan más tiempo sin auditar · vaya y escanee un rollo" />
      {suggestions.length === 0 ? <div className="px-5 py-5 text-sm text-slate-400">Sin sugerencias.</div> : (
        <ul className="divide-y divide-slate-100">
          {suggestions.map((b) => (
            <li key={b.id} className="px-4 py-2.5 flex items-center gap-3">
              <span className="font-mono font-semibold text-slate-900 w-12">{b.code}</span>
              <span className="text-sm text-slate-500 flex-1">{b.location_code}</span>
              <span className={cx("text-xs", b.finished_at ? "text-slate-400" : "text-amber-700 font-medium")}>
                {b.finished_at ? `auditado ${timeAgo(b.finished_at)}` : "nunca auditado"}
              </span>
            </li>
          ))}
        </ul>
      )}
    </Card>
  );

  return (
    <AuditScanner
      startPath="/audits"
      kind="espontanea"
      openQuery="/audits?status=open&kind=espontanea&mine=1"
      boxId={startBoxId}
      onStarted={onStarted}
      onChanged={onChanged}
      title="Nueva auditoría espontánea"
      placeholder="Escanee un rollo…"
      idleAside={aside}
    />
  );
}

// ---------------------------------------------------------------------------
// Historial
// ---------------------------------------------------------------------------
function AuditHistory({ days, version, onOpen }) {
  const [rows, setRows] = useState(null);
  const [weeks, setWeeks] = useState([]);
  const load = useCallback(async () => {
    setRows(null);
    try {
      const [l, s] = await Promise.all([
        api(`/audits?kind=espontanea&mine=1&from=${daysAgo(days - 1)}&to=${todayStr()}`),
        api(`/audits/summary?days=${days}`).catch(() => null),
      ]);
      setRows(l.audits || []); setWeeks(s?.weeks || []);
    } catch { setRows([]); }
  }, [days]);
  useEffect(() => { load(); }, [load, version]);

  const cols = [
    { key: "audit_code", label: "Auditoría", render: (a) => <span className="font-mono font-semibold text-indigo-700">{a.audit_code || "—"}</span> },
    { key: "finished_at", label: "Fecha", render: (a) => fmtDateTime(a.finished_at || a.started_at), sortValue: (a) => a.finished_at || a.started_at },
    { key: "box_code", label: "Contenedor · lugar", render: (a) => <span className="font-medium text-slate-900">{a.box_code} · {a.location_code}</span> },
    { key: "container_code", label: "División" },
    { key: "finished_by_name", label: "Auditó", render: (a) => a.finished_by_name || a.started_by_name || "—" },
    { key: "expected", label: "Esperados", align: "right" },
    { key: "found", label: "Presentes", align: "right", render: (a) => (a.status === "open" ? num(a.found_now) : num(a.found)) },
    { key: "missing", label: "No presentes", align: "right", render: (a) => (a.missing ? <span className="text-red-700 font-medium">{a.missing}</span> : <span className="text-slate-300">0</span>) },
    { key: "extra", label: "Sobrantes", align: "right", render: (a) => (a.extra + a.unknown ? <span className="text-amber-700 font-medium">{a.extra + a.unknown}</span> : <span className="text-slate-300">0</span>) },
    {
      key: "accuracy", label: "Exactitud", align: "right", sortValue: (a) => (a.accuracy == null ? null : Number(a.accuracy)),
      render: (a) => (a.status === "open" ? <Pill tone="indigo">En curso</Pill> : <Pill tone={accTone(Number(a.accuracy))}>{accText(Number(a.accuracy))}</Pill>),
    },
  ];
  const exportCsv = () => downloadCsv(`auditorias-espontaneas-${todayStr()}.csv`, [
    { label: "Auditoría", key: "audit_code" },
    { label: "Fecha", get: (a) => fmtDateTime(a.finished_at || a.started_at) },
    { label: "Contenedor", key: "box_code" }, { label: "Lugar", key: "location_code" }, { label: "División", key: "container_code" },
    { label: "Auditó", get: (a) => a.finished_by_name || a.started_by_name || "" },
    { label: "Esperados", key: "expected" }, { label: "Presentes", key: "found" }, { label: "No presentes", key: "missing" },
    { label: "Sobrantes", key: "extra" }, { label: "Desconocidos", key: "unknown" },
    { label: "Exactitud %", key: "accuracy" }, { label: "Estado", key: "status" },
  ], rows || []);

  const maxW = weeks.length ? 100 : 1;
  return (
    <div className="space-y-4">
      {weeks.length > 0 && (
        <Card className="p-4">
          <div className="text-sm font-semibold text-slate-800 mb-3">Exactitud por semana</div>
          <div className="flex items-end gap-3 overflow-x-auto">
            {weeks.map((w) => (
              <div key={w.week} className="flex flex-col items-center gap-1 min-w-[52px]">
                <span className={cx("text-xs font-semibold fab-tnum", ACC_TEXT_CLS[accTone(w.accuracy)])}>{accText(w.accuracy)}</span>
                <div className="h-16 w-6 rounded bg-slate-100 flex items-end overflow-hidden">
                  <div className={cx("w-full", ACC_BG_CLS[accTone(w.accuracy)])} style={{ height: `${((w.accuracy || 0) / maxW) * 100}%` }} />
                </div>
                <span className="text-[10px] text-slate-400">{w.week.slice(8, 10)}/{w.week.slice(5, 7)}</span>
                <span className="text-[10px] text-slate-400">{w.audits} aud.</span>
              </div>
            ))}
          </div>
        </Card>
      )}
      <Card className="overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 flex items-center gap-3">
          <span className="font-semibold text-slate-800">Auditorías</span>
          <span className="text-xs text-slate-400">{rows ? rows.length : "—"} · clic para ver el detalle</span>
          <span className="ml-auto flex gap-2">
            <Button size="sm" variant="ghost" icon={RefreshCw} onClick={load}>Actualizar</Button>
            <Button size="sm" variant="secondary" icon={Download} disabled={!rows?.length} onClick={exportCsv}>Exportar</Button>
          </span>
        </div>
        <RollTable
          rows={rows || []}
          columns={cols}
          loading={!rows}
          onRowClick={(a) => onOpen(a.id)}
          defaultSort={{ key: "finished_at", dir: "desc" }}
          empty={<EmptyState icon={ClipboardCheck} title="Aún no hay auditorías en este periodo" text="Escanee un rollo en la pestaña «Auditar» para empezar." />}
        />
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Por contenedor — last audit of every container
// ---------------------------------------------------------------------------
function AuditBoxes({ summary, onOpen, onAudit }) {
  const boxes = summary?.boxes;
  const [filter, setFilter] = useState("all");
  const days = summary?.days || 30;
  const cutoff = Date.now() - days * 86400000;
  const stale = (b) => !b.finished_at || new Date(b.finished_at).getTime() < cutoff;
  const shown = (boxes || []).filter((b) =>
    filter === "all" ? true : filter === "stale" ? stale(b) : b.accuracy != null && Number(b.accuracy) < 98);
  const groups = useMemo(() => {
    const m = new Map();
    for (const b of shown) { const k = b.container_code || "—"; m.set(k, [...(m.get(k) || []), b]); }
    return [...m.entries()];
  }, [shown]);

  if (!boxes) return <Card><EmptyState icon={LayoutGrid} title="Cargando…" /></Card>;
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-3">
        <SegTabs size="sm" value={filter} onChange={setFilter} tabs={[
          { key: "all", label: "Todos", count: boxes.length },
          { key: "stale", label: `Sin auditar en ${days} días`, count: boxes.filter(stale).length },
          { key: "issues", label: "Con diferencias", count: boxes.filter((b) => b.accuracy != null && Number(b.accuracy) < 98).length },
        ]} />
        <span className="text-xs text-slate-500 inline-flex items-center gap-3">
          <span><span className="inline-block w-2 h-2 rounded-full bg-emerald-500 mr-1" />≥ 98%</span>
          <span><span className="inline-block w-2 h-2 rounded-full bg-amber-400 mr-1" />90–98%</span>
          <span><span className="inline-block w-2 h-2 rounded-full bg-red-500 mr-1" />&lt; 90%</span>
        </span>
      </div>
      {groups.length === 0 && <Card><EmptyState icon={CheckCircle2} title="Nada que mostrar con este filtro" /></Card>}
      {groups.map(([div, list]) => (
        <Card key={div} className="p-4">
          <div className="text-sm font-semibold text-slate-800 mb-3">División {div}</div>
          <div className="grid gap-2" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(150px, 1fr))" }}>
            {list.map((b) => {
              const acc = b.accuracy != null ? Number(b.accuracy) : null;
              const tone = accTone(acc);
              const old = stale(b);
              // Control interno opens only its own audits (audit_viewable === false for
              // the others): a container audited by someone else starts a new audit.
              const click = b.audit_id && b.audit_viewable !== false ? () => onOpen(b.audit_id) : () => onAudit(b.id);
              const Tag = click ? "button" : "div";
              return (
                <Tag key={b.id} {...(click ? { onClick: click, type: "button" } : {})}
                  className={cx("text-left rounded-xl ring-1 p-3 transition",
                    acc == null ? "ring-slate-200 bg-slate-50/70" : "ring-slate-200 bg-white",
                    click && "hover:ring-indigo-300 hover:shadow-sm")}>
                  <div className="flex items-center justify-between">
                    <span className="text-[11px] text-slate-400">{b.location_code}</span>
                    {b.open_audit_id && <Pill tone="indigo">En curso</Pill>}
                  </div>
                  <div className="font-mono font-bold text-slate-900">{b.code}</div>
                  <div className={cx("text-lg font-semibold fab-tnum", ACC_TEXT_CLS[tone])}>{acc == null ? "—" : accText(acc)}</div>
                  <div className={cx("text-[11px] inline-flex items-center gap-1", old ? "text-amber-700" : "text-slate-500")}>
                    <Clock className="w-3 h-3" />{b.finished_at ? timeAgo(b.finished_at) : "Nunca auditado"}
                  </div>
                  <div className="text-[11px] text-slate-400">{b.stored != null ? `${num(b.stored)} rollos` : "—"}{(b.missing || b.extra) ? ` · −${b.missing || 0} / +${(b.extra || 0) + (b.unknown || 0)}` : ""}</div>
                </Tag>
              );
            })}
          </div>
        </Card>
      ))}
    </div>
  );
}