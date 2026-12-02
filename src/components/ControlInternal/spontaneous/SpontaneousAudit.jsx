// components/ControlInternal/spontaneous/SpontaneousAudit.jsx
// Control interno › Auditoría espontánea. Same screen as Almacén de Tela › Auditoría
// (one file, only fabricShared), but for control interno:
//   - no daily task and no timer here; any container, whenever control interno decides
//   - every audit started here is kind «espontanea» with its own name AE-00001, AE-00002…
//     (given by the server when the first container / roll is scanned)
//   - a roll can be scanned first: the audit opens on that roll's container
//   - read only results: control interno does not move rolls (the warehouse corrects)
//
//   Auditar        scan a roll / container / spot → scan every roll inside → «Terminar».
//                  Blind count: only «encontrados X de Y» until the end.
//   Historial      my spontaneous audits with their accuracy; click one for its detail.
//   Por contenedor racks like Almacén de Tela › Contenedores (same look as ContainerRackView, own
//                  code, data from GET /control-internal/rack) + filters Todos / Sin auditar /
//                  Con diferencias that dim every other container in the racks.
// Accuracy = encontrados ÷ (encontrados + faltantes + sobrantes + desconocidos).
// Props (from ControlInternal.jsx): startBoxId — open this container right away
// (sent from Almacén de Tela); onStarted — called once it is taken.
import { useState, useEffect, useCallback, useMemo, Fragment } from "react";
import {
  ClipboardCheck, ScanLine, History, LayoutGrid, CheckCircle2, AlertTriangle, HelpCircle,
  PackageX, PackagePlus, Target, Boxes, MoveRight, X, Flag, Download, RefreshCw, Clock, Play, Search, Ruler,
} from "lucide-react";
import {
  api, post, num, cx, beep, Card, CardHeader, Button, SegTabs, StatCard, RollTable, EmptyState,
  Banner, Pill, ScanBox, Drawer, useToast, useConfirm, fmtDateTime, timeAgo, todayStr,
  downloadCsv, notifyChange,
} from "../../FabricWH/fabricShared";

const PERIODS = [[7, "7 días"], [30, "30 días"], [90, "90 días"]];
const accTone = (a) => (a == null ? "slate" : a >= 98 ? "emerald" : a >= 90 ? "amber" : "red");
const accText = (a) => (a == null ? "—" : `${num(a, 1)}%`);
const ACC_TEXT_CLS = { emerald: "text-emerald-700", amber: "text-amber-700", red: "text-red-700", slate: "text-slate-400" };
const ACC_BG_CLS = { emerald: "bg-emerald-500", amber: "bg-amber-400", red: "bg-red-500", slate: "bg-slate-300" };
const RESULT = {
  found: { label: "Encontrado", tone: "emerald", icon: CheckCircle2 },
  missing: { label: "Faltante", tone: "red", icon: PackageX },
  extra: { label: "Sobrante", tone: "amber", icon: PackagePlus },
  unknown: { label: "Desconocido", tone: "slate", icon: HelpCircle },
};
const KIND_LABEL = { espontanea: "Espontánea", recurrente: "Recurrente", diaria: "Diaria" };
const kindText = (k) => KIND_LABEL[k] || (k ? k.charAt(0).toUpperCase() + k.slice(1) : "");
const yardsOf = (rows) => rows.reduce((n, i) => n + (Number(i.yards) || 0), 0);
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

      {/* Accuracy at a glance */}
      {/* On the PDA the summary is hidden while auditing so the scanner stays on screen. */}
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
        <StatCard icon={PackageX} label="Faltantes" tone={t?.missing ? "red" : "slate"} value={t ? t.missing : "·"} sub="En el sistema, no en el contenedor" />
        <StatCard icon={PackagePlus} label="Sobrantes / desconocidos" tone={t?.extra || t?.unknown ? "amber" : "slate"}
          value={t ? t.extra + t.unknown : "·"} sub={t ? `${num(t.extra)} en otro lugar · ${num(t.unknown)} sin registro` : ""} />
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
          days={days}
          version={version}
          onOpen={setDetailId}
          onAudit={(boxId) => { setStartBoxId(boxId); setView("run"); }}
        />
      )}

      <Drawer open={!!detailId} onClose={() => setDetailId(null)} title="Auditoría" subtitle="Resultado del conteo">
        {detailId && <AuditDetail id={detailId} readOnly onChanged={changed} />}
      </Drawer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Auditar (PDA)
// ---------------------------------------------------------------------------
function AuditRun({ startBoxId, onStarted, summary, onChanged }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [audit, setAudit] = useState(null);
  const [counts, setCounts] = useState(null);
  const [scans, setScans] = useState([]);       // newest first
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);   // { audit, items } after «Terminar»
  const [openList, setOpenList] = useState([]);

  const say = (kind, text, sound = kind) => { beep(sound); setMsg({ kind, text }); };

  const loadOpen = useCallback(async () => {
    try { setOpenList((await api("/audits?status=open&kind=espontanea&mine=1")).audits || []); } catch { setOpenList([]); }
  }, []);
  useEffect(() => { if (!audit) loadOpen(); }, [audit, loadOpen]);

  const begin = useCallback(async (body) => {
    setBusy(true);
    try {
      const d = await post("/audits", { ...body, kind: "espontanea" });
      setAudit(d.audit); setCounts(d.counts); setResult(null);
      if (d.resumed) {
        const full = await api(`/audits/${d.audit.id}`);
        setScans(full.items || []);
        say("ok", `Continúa la auditoría de ${d.audit.box_code} · ya hay ${full.items.length} rollo(s) escaneados`);
      } else {
        setScans([]);
        say("ok", `Auditoría de ${d.audit.box_code} iniciada. Escanee cada rollo del contenedor.`);
      }
      // Started by scanning a roll: the server opened its container; that roll is the first scan.
      if (d.firstRoll) await scanRoll(d.audit.id, d.firstRoll);
    } catch (e) { say("err", e.message); }
    finally { setBusy(false); }
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (startBoxId) { begin({ boxId: startBoxId }); onStarted?.(); }
  }, [startBoxId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScan = async (raw) => {
    if (!audit) return begin({ raw });
    return scanRoll(audit.id, raw);
  };

  // One roll scanned into the open audit.
  async function scanRoll(auditId, raw) {
    try {
      const d = await post(`/audits/${auditId}/scan`, { raw });
      setCounts(d.counts);
      const it = d.item;
      if (d.result === "duplicate") { say("dup", `${it.roll_no} ya estaba escaneado`); return; }
      setScans((list) => [it, ...list]);
      if (d.result === "found") say("ok", `${it.roll_no} ✓ encontrado`);
      else if (d.result === "extra") {
        say("warn", `${it.roll_no} · sobrante: el sistema lo tiene ${it.system_box_code ? `en ${it.system_box_code}${it.system_location_code ? ` · ${it.system_location_code}` : ""}` : ""} (${it.system_status_text})`, "dup");
      } else say("err", `${it.roll_no} · no está registrado en el sistema`);
    } catch (e) { say("err", e.message); }
  }

  const finish = async () => {
    const pending = counts?.pending || 0;
    const ok = await confirm({
      title: `¿Terminar la auditoría de ${audit.box_code}?`,
      text: pending ? `Quedan ${pending} rollo(s) esperados sin escanear. Quedarán como faltantes.` : "Se encontraron todos los rollos esperados.",
      confirmLabel: "Terminar",
      danger: pending > 0,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const d = await post(`/audits/${audit.id}/finish`, {});
      setResult(d); setAudit(null); setScans([]); setMsg(null);
      toast({ kind: "ok", title: `Auditoría de ${d.audit.box_code} terminada`, text: `Exactitud ${accText(Number(d.audit.accuracy))}` });
      onChanged();
    } catch (e) { say("err", e.message); }
    finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!(await confirm({ title: `¿Cancelar la auditoría de ${audit.box_code}?`, text: "Se descartan los rollos escaneados.", confirmLabel: "Cancelar auditoría", cancelLabel: "Volver", danger: true }))) return;
    try { await post(`/audits/${audit.id}/cancel`, {}); setAudit(null); setScans([]); setMsg(null); onChanged(); }
    catch (e) { say("err", e.message); }
  };

  // Suggest the containers audited longest ago (never first) that have rolls.
  const suggestions = useMemo(() => (summary?.boxes || [])
    .filter((b) => b.stored > 0 && !b.open_audit_id)
    .sort((a, b) => (a.finished_at ? new Date(a.finished_at).getTime() : 0) - (b.finished_at ? new Date(b.finished_at).getTime() : 0))
    .slice(0, 6), [summary]);

  const msgBox = msg && (
    <div className={cx("rounded-lg px-3 py-2.5 text-base font-semibold",
      msg.kind === "ok" ? "bg-emerald-50 text-emerald-800" : msg.kind === "dup" || msg.kind === "warn" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700")}>
      {msg.text}
    </div>
  );

  // Result of the audit just finished.
  if (result) {
    return (
      <div className="max-w-3xl space-y-4">
        <Card className="p-4 sm:p-5">
          <AuditResult audit={result.audit} items={result.items} readOnly onChanged={onChanged} />
        </Card>
        <Button icon={ScanLine} onClick={() => { setResult(null); loadOpen(); }}>Auditar otro contenedor</Button>
      </div>
    );
  }

  // No audit yet: scan a container.
  if (!audit) {
    return (
      <div className="grid lg:grid-cols-12 gap-4 lg:gap-6 items-start">
        <Card className="lg:col-span-7 p-4 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-800"><ClipboardCheck className="w-5 h-5 text-indigo-600" /> Nueva auditoría</div>
          <p className="text-sm text-slate-500">Escanee un rollo, la etiqueta del contenedor (F01) o de su lugar (A01). La auditoría se abre en ese contenedor; después escanee cada rollo que esté físicamente dentro.</p>
          <ScanBox onScan={onScan} busy={busy} placeholder="Escanee un rollo o el contenedor…" />
          {msgBox}
          <ul className="text-xs text-slate-500 space-y-1 pt-1">
            <li>• Escanee todos los rollos que vea, aunque crea que no son de este contenedor.</li>
            <li>• La lista de rollos esperados no se muestra hasta terminar: así el conteo es real.</li>
            <li>• Las diferencias las corrige el almacén de tela; control interno solo las reporta.</li>
          </ul>
        </Card>
        <div className="lg:col-span-5 space-y-4">
          {openList.length > 0 && (
            <Card className="overflow-hidden">
              <CardHeader title="Auditorías en curso" subtitle="Toque una para continuarla" />
              <ul className="divide-y divide-slate-100">
                {openList.map((a) => (
                  <li key={a.id}>
                    <button onClick={() => begin({ boxId: a.box_id })} className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-slate-50">
                      <Play className="w-4 h-4 text-indigo-600" />
                      {a.audit_code && <span className="font-mono text-xs font-semibold text-indigo-700">{a.audit_code}</span>}
                      <span className="font-mono font-semibold text-slate-900">{a.box_code}</span>
                      <span className="text-sm text-slate-500 flex-1">{a.location_code} · {num(a.scanned_now)} escaneados</span>
                      <span className="text-xs text-slate-400">{a.started_by_name || ""} · {timeAgo(a.started_at)}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </Card>
          )}
          <Card className="overflow-hidden">
            <CardHeader title="Sugeridos" subtitle="Contenedores con rollos que llevan más tiempo sin auditar" />
            {suggestions.length === 0 ? <div className="px-5 py-5 text-sm text-slate-400">Sin sugerencias.</div> : (
              <ul className="divide-y divide-slate-100">
                {suggestions.map((b) => (
                  <li key={b.id}>
                    <button onClick={() => begin({ boxId: b.id })} className="w-full px-4 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50">
                      <span className="font-mono font-semibold text-slate-900 w-12">{b.code}</span>
                      <span className="text-sm text-slate-500 flex-1">{b.location_code} · {num(b.stored)} rollos</span>
                      <span className={cx("text-xs", b.finished_at ? "text-slate-400" : "text-amber-700 font-medium")}>
                        {b.finished_at ? `auditado ${timeAgo(b.finished_at)}` : "nunca auditado"}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        </div>
      </div>
    );
  }

  // Audit in progress.
  const expected = counts?.expected || 0;
  const found = counts?.found || 0;
  const pct = expected ? Math.round((found / expected) * 100) : 0;
  return (
    <div className="grid lg:grid-cols-12 gap-4 lg:gap-6 items-start pb-24 lg:pb-0">
      <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-4">
        <Card className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500">Auditando{audit.audit_code && <span className="ml-1.5 font-mono font-semibold text-indigo-700">{audit.audit_code}</span>}</div>
              <div className="text-2xl font-bold font-mono text-slate-900">{audit.box_code}</div>
              <div className="text-sm text-slate-500">{audit.location_code}{audit.container_code ? ` · División ${audit.container_code}` : ""}</div>
            </div>
            <button onClick={cancel} className="text-xs text-slate-400 hover:text-red-600 inline-flex items-center gap-1"><X className="w-3.5 h-3.5" />Cancelar</button>
          </div>
          <div>
            <div className="flex items-baseline justify-between text-sm">
              <span className="text-slate-600">Encontrados <b className="text-slate-900 text-lg fab-tnum">{num(found)}</b> de {num(expected)} esperados</span>
              <span className="font-semibold text-slate-700 fab-tnum">{pct}%</span>
            </div>
            <div className="mt-1.5 h-2.5 rounded-full bg-slate-100 overflow-hidden">
              <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${Math.min(100, pct)}%` }} />
            </div>
            <div className="mt-2 flex flex-wrap gap-2 text-xs">
              {counts?.extra > 0 && <Pill tone="amber">{counts.extra} sobrante(s)</Pill>}
              {counts?.unknown > 0 && <Pill tone="slate">{counts.unknown} desconocido(s)</Pill>}
            </div>
          </div>
          <ScanBox onScan={onScan} busy={busy} placeholder="Escanee cada rollo del contenedor…" />
          {msgBox}
        </Card>
        <div className="hidden lg:block">
          <Button icon={Flag} className="w-full justify-center py-3 text-base" loading={busy} onClick={finish}>Terminar auditoría</Button>
        </div>
      </div>

      <Card className="lg:col-span-7 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3">
          <span className="font-semibold text-slate-800">Rollos escaneados</span>
          <span className="ml-auto text-sm text-slate-500 fab-tnum">{scans.length}</span>
        </div>
        {scans.length === 0 ? (
          <EmptyState icon={ScanLine} title="Aún no hay rollos" text="Escanee cada rollo que esté dentro del contenedor." />
        ) : (
          <ul className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto">
            {scans.map((i) => <ItemRow key={i.id} item={i} />)}
          </ul>
        )}
      </Card>

      <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 p-3"
           style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}>
        <Button icon={Flag} className="w-full justify-center py-3 text-base" loading={busy} onClick={finish}>
          Terminar · {num(found)} de {num(expected)}
        </Button>
      </div>
    </div>
  );
}

function ItemRow({ item: i }) {
  const R = RESULT[i.result] || RESULT.unknown;
  return (
    <li className="px-4 py-2.5 flex items-center gap-3">
      <R.icon className={cx("w-4 h-4 shrink-0", { emerald: "text-emerald-600", red: "text-red-600", amber: "text-amber-600", slate: "text-slate-400" }[R.tone])} />
      <span className="min-w-0 flex-1">
        <span className="font-mono font-semibold text-slate-900">{i.roll_no}</span>
        {(i.fabric_name || i.color) && <span className="text-xs text-slate-500"> · {i.fabric_name || "—"} · {i.color || "—"}</span>}
        {i.result === "extra" && (
          <span className="block text-xs text-amber-700">
            Sistema: {i.system_box_code ? `${i.system_box_code}${i.system_location_code ? ` · ${i.system_location_code}` : ""} · ` : ""}{i.system_status_text || i.system_status}
            {i.fixed_at && <span className="text-emerald-700"> · movido aquí</span>}
          </span>
        )}
        {i.result === "missing" && i.status_now && i.status_now !== "in_stock" && (
          <span className="block text-xs text-slate-500">Hoy está {i.box_now ? `en ${i.box_now} · ` : ""}{i.status_now}</span>
        )}
      </span>
      {i.yards != null && <span className="text-sm text-slate-500 fab-tnum">{num(i.yards, 1)} yd</span>}
      <Pill tone={R.tone}>{R.label}</Pill>
    </li>
  );
}

// ---------------------------------------------------------------------------
// Result (after finishing, and in the history drawer)
// ---------------------------------------------------------------------------
// compact: the audit code / container go in the drawer title (Por contenedor), not here.
function AuditResult({ audit: a, items, readOnly = false, compact = false, onChanged = () => {} }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(items || []);
  useEffect(() => setList(items || []), [items]);
  const acc = a.accuracy != null ? Number(a.accuracy) : null;
  const tone = accTone(acc);
  const by = (r) => list.filter((i) => i.result === r);
  const fixable = list.filter((i) => i.result === "extra" && !i.fixed_at && i.system_status === "in_stock");
  // Yards physically in the container = every scanned roll (encontrados + sobrantes + desconocidos).
  const inBox = list.filter((i) => i.result !== "missing");
  const inBoxYards = yardsOf(inBox);
  const missingYards = yardsOf(by("missing"));

  const fix = async () => {
    setBusy(true);
    try {
      const d = await post(`/audits/${a.id}/fix-extras`, {});
      toast({ kind: "ok", title: `${d.moved} rollo(s) movidos a ${d.box}`, text: "El inventario ya los muestra en este contenedor." });
      const full = await api(`/audits/${a.id}`);
      setList(full.items || []);
      notifyChange(); onChanged();
    } catch (e) { toast({ kind: "err", text: e.message }); }
    finally { setBusy(false); }
  };

  const sections = [
    ["missing", "Faltantes", "El sistema los tiene en este contenedor, pero no se escanearon."],
    ["extra", "Sobrantes", "Estaban en el contenedor, pero el sistema los tiene en otro lugar o estado."],
    ["unknown", "Desconocidos", "Etiquetas que el sistema no reconoce."],
    ["found", "Encontrados", "Están donde el sistema dice."],
  ];

  return (
    <div className="space-y-4">
      <div className={cx("flex gap-4", compact ? "items-center" : "items-start")}>
        <div className={cx("text-4xl font-bold fab-tnum", ACC_TEXT_CLS[tone])}>{a.status === "closed" ? accText(acc) : "—"}</div>
        <div className="min-w-0">
          {!compact && (
            <div className="font-semibold text-slate-900">
              {a.audit_code && <span className="mr-2 rounded-md bg-indigo-50 px-1.5 py-0.5 font-mono text-sm text-indigo-700">{a.audit_code}</span>}
              Contenedor <span className="font-mono">{a.box_code}</span> · {a.location_code}
            </div>
          )}
          <div className="text-xs text-slate-500">
            {a.status === "open" ? "En curso" : a.status === "cancelled" ? "Cancelada" : `Terminada ${fmtDateTime(a.finished_at)}`}
            {a.finished_by_name || a.started_by_name ? ` · ${a.finished_by_name || a.started_by_name}` : ""}
          </div>
          {a.note && <div className="text-xs text-slate-500 mt-0.5">{a.note}</div>}
        </div>
      </div>
      <div className="grid grid-cols-4 gap-2 text-center">
        {[["Esperados", a.expected, "text-slate-800"], ["Encontrados", a.found, "text-emerald-700"], ["Faltantes", a.missing, "text-red-700"], ["Sobrantes", (a.extra || 0) + (a.unknown || 0), "text-amber-700"]].map(([l, v, c]) => (
          <div key={l} className="rounded-xl bg-slate-50 px-2 py-2">
            <div className={cx("text-xl font-semibold fab-tnum", c)}>{num(v || 0)}</div>
            <div className="text-[11px] text-slate-500">{l}</div>
          </div>
        ))}
      </div>
      <div className="rounded-xl bg-slate-50 px-3 py-2.5 flex flex-wrap items-center gap-x-3 gap-y-1">
        <Ruler className="w-4 h-4 text-indigo-600" />
        <span className="text-sm text-slate-600">Total de yardas</span>
        <span className="text-xs text-slate-400">{num(inBox.length)} rollo(s) en el contenedor</span>
        <span className="ml-auto text-xl font-semibold text-slate-900 fab-tnum">{num(inBoxYards, 1)} yd</span>
        {missingYards > 0 && (
          <span className="basis-full text-xs text-red-700 fab-tnum">+ {num(missingYards, 1)} yd faltantes (en el sistema, no en el contenedor)</span>
        )}
      </div>
      {!readOnly && fixable.length > 0 && (
        <div className="rounded-xl bg-amber-50 ring-1 ring-amber-200 px-3 py-2.5 flex flex-wrap items-center gap-3">
          <AlertTriangle className="w-4 h-4 text-amber-600" />
          <span className="text-sm text-amber-900 flex-1">{fixable.length} sobrante(s) están en inventario en otro contenedor. ¿Corregir el sistema?</span>
          <Button size="sm" icon={MoveRight} loading={busy} onClick={fix}>Mover a {a.box_code}</Button>
        </div>
      )}
      {sections.map(([key, title, hint]) => {
        const rows = by(key);
        if (!rows.length) return null;
        return (
          <details key={key} open={key !== "found"} className="rounded-xl ring-1 ring-slate-200 overflow-hidden">
            <summary className="px-4 py-2.5 cursor-pointer select-none flex items-center gap-2 bg-slate-50/60">
              <Pill tone={RESULT[key].tone}>{rows.length}</Pill>
              <span className="font-semibold text-slate-800 text-sm">{title}</span>
              <span className="text-xs text-slate-500 truncate min-w-0 flex-1">· {hint}</span>
              <span className="shrink-0 text-xs font-semibold text-slate-600 fab-tnum">{num(yardsOf(rows), 1)} yd</span>
            </summary>
            <ul className="divide-y divide-slate-100">{rows.map((i) => <ItemRow key={i.id} item={i} />)}</ul>
          </details>
        );
      })}
    </div>
  );
}

function AuditDetail({ id, readOnly, onChanged }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    setD(null); setError(null);
    api(`/audits/${id}`).then(setD).catch((e) => setError(e.message));
  }, [id]);
  if (error) return <div className="p-5"><Banner kind="err">{error}</Banner></div>;
  if (!d) return <div className="p-5 text-sm text-slate-400">Cargando…</div>;
  return (
    <div className="p-5">
      {d.audit.status === "open" && <Banner kind="warn">Auditoría en curso: solo se muestran los rollos escaneados hasta ahora.</Banner>}
      <AuditResult audit={d.audit} items={d.items} readOnly={readOnly} onChanged={onChanged} />
    </div>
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
    { key: "found", label: "Encontrados", align: "right", render: (a) => (a.status === "open" ? num(a.found_now) : num(a.found)) },
    { key: "missing", label: "Faltantes", align: "right", render: (a) => (a.missing ? <span className="text-red-700 font-medium">{a.missing}</span> : <span className="text-slate-300">0</span>) },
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
    { label: "Esperados", key: "expected" }, { label: "Encontrados", key: "found" }, { label: "Faltantes", key: "missing" },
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
          empty={<EmptyState icon={ClipboardCheck} title="Aún no hay auditorías en este periodo" text="Las auditorías se hacen desde Inventario › Auditoría › Auditar." />}
        />
      </Card>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Por contenedor — racks (same look as ContainerRackView: Arriba / Abajo, posts and beams,
// colors by last audit, per-rack analytics) with the filters Todos / Sin auditar /
// Con diferencias. With a filter or a search on, the matching containers are outlined
// and every other one is dimmed; racks with no match are hidden.
// Data: GET /control-internal/rack → { divisions: [{ id, code, name, levels, slots, cells }] }.
// ---------------------------------------------------------------------------
const RACK_TONE = {
  green: { bg: "bg-emerald-50/70", ring: "ring-emerald-300", text: "text-emerald-700", dot: "border-emerald-500" },
  amber: { bg: "bg-amber-50/70", ring: "ring-amber-300", text: "text-amber-700", dot: "border-amber-500" },
  red: { bg: "bg-red-50", ring: "ring-red-300", text: "text-red-700", dot: "border-red-500" },
  none: { bg: "bg-white", ring: "ring-slate-200", text: "text-slate-600", dot: "border-slate-300" },
};
const rackTone = (a) => (a == null ? "none" : a >= 99 ? "green" : a >= 90 ? "amber" : "red");
// Last audit of a cell: control interno only (recurrente / espontánea) or any team.
const lastOf = (c, mode) => (mode === "ci"
  ? { id: c.ci_audit_id, code: c.ci_audit_code, acc: c.ci_accuracy != null ? Number(c.ci_accuracy) : null, at: c.ci_finished_at }
  : { id: c.audit_id, code: c.audit_code, acc: c.accuracy != null ? Number(c.accuracy) : null, at: c.finished_at });
const scrollToBox = (boxId) => setTimeout(() => {
  document.getElementById(`rack-cell-${boxId}`)?.scrollIntoView({ behavior: "smooth", block: "center", inline: "center" });
}, 60);

function AuditBoxes({ days, version, onAudit, onOpen }) {
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(false);
  const [reload, setReload] = useState(0);
  const [mode, setMode] = useState("ci");
  const [filter, setFilter] = useState("all");
  const [rack, setRack] = useState("all");
  const [query, setQuery] = useState("");
  const [selected, setSelected] = useState(null);   // box_id
  const [drawer, setDrawer] = useState(null);       // { c, d } container open in the side panel
  const [drawerAudit, setDrawerAudit] = useState(null); // last audit of that container (for the title)

  useEffect(() => {
    let alive = true;
    setLoading(true);
    api("/control-internal/rack")
      .then((d) => { if (alive) setData(d); })
      .catch((e) => { if (alive) setData({ error: e.message }); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [version, reload]);

  const divisions = data?.divisions || [];
  const inRack = rack === "all" ? divisions : divisions.filter((d) => String(d.id) === rack);
  const cutoff = Date.now() - days * 86400000;
  const isStale = (c) => { const l = lastOf(c, mode); return !l.at || new Date(l.at).getTime() < cutoff; };
  const hasIssue = (c) => { const a = lastOf(c, mode).acc; return a != null && a < 99; };

  const boxCells = inRack.flatMap((d) => d.cells.filter((c) => c.box_id));
  const time = (c) => { const at = lastOf(c, mode).at; return at ? new Date(at).getTime() : 0; };
  const stale = boxCells.filter(isStale).sort((a, b) => time(a) - time(b) || String(a.box_code).localeCompare(String(b.box_code)));
  const issues = boxCells.filter(hasIssue).sort((a, b) => lastOf(a, mode).acc - lastOf(b, mode).acc);
  const list = filter === "stale" ? stale : filter === "issues" ? issues : null;

  const q = query.trim().toUpperCase();
  const matchQ = (c) => !q || String(c.box_code || "").toUpperCase().includes(q) || String(c.location_code || "").toUpperCase().includes(q);
  const matchF = (c) => (filter === "all" ? true : !!c.box_id && (filter === "stale" ? isStale(c) : hasIssue(c)));
  const focus = filter !== "all" || !!q;
  const isMatch = (c) => matchQ(c) && matchF(c);
  const shownRacks = focus ? inRack.filter((d) => d.cells.some(isMatch)) : inRack;

  const legend = {
    green: boxCells.filter((c) => rackTone(lastOf(c, mode).acc) === "green").length,
    amber: boxCells.filter((c) => rackTone(lastOf(c, mode).acc) === "amber").length,
    red: boxCells.filter((c) => rackTone(lastOf(c, mode).acc) === "red").length,
    none: boxCells.filter((c) => lastOf(c, mode).acc == null).length,
    empty: inRack.reduce((n, d) => n + d.cells.filter((c) => !c.box_id).length, 0),
  };

  const pickFilter = (key) => { setFilter(key); setQuery(""); setSelected(null); };
  const locate = (c) => {
    const same = query === c.box_code;
    setQuery(same ? "" : c.box_code); setSelected(same ? null : c.box_id);
    if (!same) scrollToBox(c.box_id);
  };
  const who = mode === "ci" ? "de control interno" : "de cualquier equipo";

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="overflow-x-auto no-scrollbar">
        <SegTabs size="sm" value={filter} onChange={pickFilter} tabs={[
          { key: "all", label: "Todos", count: data ? boxCells.length : undefined },
          { key: "stale", label: `Sin auditar en ${days} días`, count: data ? stale.length : undefined },
          { key: "issues", label: "Con diferencias", count: data ? issues.length : undefined },
        ]} />
      </div>

      {/* Containers of the filter, worst first */}
      {list && (
        <Card className={cx("p-4 ring-1", filter === "stale" ? "ring-amber-200 bg-amber-50/40" : "ring-red-200 bg-red-50/40")}>
          <div className="flex flex-wrap items-center gap-2 mb-3">
            {filter === "stale" ? <Clock className="w-4 h-4 text-amber-600" /> : <AlertTriangle className="w-4 h-4 text-red-600" />}
            <span className="text-sm font-semibold text-slate-800">
              {filter === "stale"
                ? `${list.length} contenedor(es) sin auditoría ${who} en ${days} días · los que llevan más tiempo primero`
                : `${list.length} contenedor(es) con diferencias en su última auditoría ${who} · la menor exactitud primero`}
            </span>
            {query && (
              <button onClick={() => { setQuery(""); setSelected(null); }} className="ml-auto text-xs text-slate-500 hover:text-slate-800 inline-flex items-center gap-1">
                <X className="w-3.5 h-3.5" />Ver todos los del filtro
              </button>
            )}
          </div>
          {list.length === 0 ? (
            <div className="text-sm text-slate-500 inline-flex items-center gap-2"><CheckCircle2 className="w-4 h-4 text-emerald-600" />Nada pendiente con este filtro.</div>
          ) : (
            <div className="flex flex-wrap gap-2 max-h-48 overflow-y-auto">
              {list.map((c) => {
                const l = lastOf(c, mode);
                const active = query === c.box_code;
                return (
                  <span key={c.box_id} className={cx("inline-flex items-stretch rounded-lg ring-1 bg-white overflow-hidden text-sm", active ? "ring-indigo-500 shadow-sm" : "ring-slate-200")}>
                    <button type="button" title="Ver en el rack" onClick={() => locate(c)}
                      className={cx("px-2.5 py-1.5 inline-flex items-center gap-2 hover:bg-slate-50", active && "bg-indigo-50")}>
                      <span className="font-mono font-bold text-slate-900">{c.box_code}</span>
                      <span className="text-xs text-slate-400">{c.location_code}</span>
                      {filter === "issues"
                        ? <span className={cx("text-xs font-semibold fab-tnum", RACK_TONE[rackTone(l.acc)].text)}>{accText(l.acc)}</span>
                        : <span className={cx("text-xs", l.at ? "text-amber-700" : "text-red-600 font-medium")}>{l.at ? timeAgo(l.at) : "nunca"}</span>}
                    </button>
                    <button type="button" title={`Auditar ${c.box_code}`} onClick={() => onAudit(c.box_id)}
                      className="px-2 border-l border-slate-100 text-indigo-600 hover:bg-indigo-50">
                      <Play className="w-3.5 h-3.5" />
                    </button>
                  </span>
                );
              })}
            </div>
          )}
          <p className="mt-2 text-[11px] text-slate-500">En los racks solo se resaltan estos contenedores · toque uno para ir a él · ▶ para auditarlo.</p>
        </Card>
      )}

      {/* Toolbar */}
      <Card className="p-3 flex flex-wrap items-center gap-3">
        <SegTabs size="sm" value={mode} onChange={(m) => { setMode(m); setSelected(null); }} tabs={[
          { key: "ci", label: "Última de control interno" },
          { key: "any", label: "Última de cualquier equipo" },
        ]} />
        <select value={rack} onChange={(e) => { setRack(e.target.value); setSelected(null); }}
          className="h-9 rounded-lg border border-slate-200 bg-white px-3 text-sm text-slate-700">
          <option value="all">Todos los racks</option>
          {divisions.map((d) => <option key={d.id} value={String(d.id)}>Rack {d.code}</option>)}
        </select>
        <label className="relative">
          <Search className="w-4 h-4 text-slate-400 absolute left-2.5 top-1/2 -translate-y-1/2" />
          <input value={query} onChange={(e) => { setQuery(e.target.value); setSelected(null); }} placeholder="Buscar F05, A03…"
            className="h-9 w-44 rounded-lg border border-slate-200 bg-white pl-8 pr-7 text-sm" />
          {query && (
            <button type="button" onClick={() => { setQuery(""); setSelected(null); }} className="absolute right-2 top-1/2 -translate-y-1/2 text-slate-400 hover:text-slate-700">
              <X className="w-3.5 h-3.5" />
            </button>
          )}
        </label>
        <Button size="sm" variant="secondary" icon={RefreshCw} loading={loading} onClick={() => setReload((n) => n + 1)}>Actualizar</Button>
        <div className="lg:ml-auto flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-slate-500">
          {[["green", "99–100%"], ["amber", "90–99%"], ["red", "Menos de 90%"], ["none", "Sin auditoría"]].map(([k, l]) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className={cx("w-3 h-3 rounded-sm border-2 bg-white", RACK_TONE[k].dot)} />{l} <b className="text-slate-700 fab-tnum">{legend[k]}</b>
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5">
            <span className="w-3 h-3 rounded-sm border border-dashed border-slate-300" />Lugar vacío <b className="text-slate-700 fab-tnum">{legend.empty}</b>
          </span>
        </div>
      </Card>

      {/* Racks */}
      {data?.error && <Banner kind="err">{data.error}</Banner>}
      {!data && <Card><EmptyState icon={LayoutGrid} title="Cargando racks…" /></Card>}
      {data && !data.error && shownRacks.length === 0 && (
        <Card><EmptyState icon={CheckCircle2} title={focus ? "Ningún contenedor coincide" : "Sin racks"}
          text={focus ? "Cambie el filtro o la búsqueda." : undefined} /></Card>
      )}
      {shownRacks.map((d) => (
        <RackCard key={d.id} d={d} mode={mode} focus={focus} isMatch={isMatch}
          selected={selected} onPick={(c) => { setSelected(c.box_id); setDrawerAudit(null); setDrawer({ c, d }); }} />
      ))}

      {/* Container detail: opens when a container is clicked in the rack.
          With an audit: «AE-00037 · F34» / «D01 · División D · Espontánea» and its result. */}
      <Drawer open={!!drawer} onClose={() => { setDrawer(null); setDrawerAudit(null); }}
        title={drawerAudit
          ? `${drawerAudit.audit_code || "Auditoría"} · ${drawerAudit.box_code || drawer?.c.box_code}`
          : drawer ? `Contenedor ${drawer.c.box_code}` : "Contenedor"}
        subtitle={drawerAudit
          ? [drawerAudit.location_code || drawer?.c.location_code,
             drawerAudit.container_code ? `División ${drawerAudit.container_code}` : null,
             kindText(drawerAudit.kind)].filter(Boolean).join(" · ")
          : drawer ? `${drawer.c.location_code} · Rack ${drawer.d.code}` : ""}>
        {drawer && (
          <ContainerDetail key={drawer.c.box_id} c={drawer.c} mode={mode} onAudit={setDrawerAudit} />
        )}
      </Drawer>
    </div>
  );
}

function RackCard({ d, mode, focus, isMatch, selected, onPick }) {
  const at = new Map(d.cells.map((c) => [`${c.level}-${c.slot}`, c]));
  const levels = Array.from({ length: d.levels }, (_, i) => d.levels - i);   // top first
  const slots = Array.from({ length: d.slots }, (_, i) => i + 1);
  const levelName = (lv) => (d.levels === 2 ? (lv === 2 ? "Arriba" : "Abajo") : `Nivel ${lv}`);
  const boxes = d.cells.filter((c) => c.box_id);
  const audited = boxes.filter((c) => lastOf(c, mode).acc != null);
  const green = audited.filter((c) => rackTone(lastOf(c, mode).acc) === "green");
  const never = boxes.filter((c) => lastOf(c, mode).acc == null);
  const rolls = boxes.reduce((n, c) => n + (c.stored || 0), 0);
  const matches = focus ? boxes.filter(isMatch).length : null;
  const sel = boxes.find((c) => c.box_id === selected);
  const worst = [...audited].sort((a, b) => lastOf(a, mode).acc - lastOf(b, mode).acc)[0];
  const shown = sel || worst;
  const L = shown ? lastOf(shown, mode) : null;
  const ROW = "h-[94px]";

  return (
    <Card className="p-4 sm:p-5">
      <div className="flex items-baseline justify-between gap-3 mb-4">
        <h3 className="text-lg font-semibold text-slate-900">Rack {d.code}{d.name && d.name !== d.code ? <span className="ml-2 text-sm font-normal text-slate-400">{d.name}</span> : null}</h3>
        <span className="text-xs text-slate-400">
          {boxes.length} contenedor(es){matches != null && <span className="ml-1 font-semibold text-indigo-700">· {matches} coinciden</span>}
        </span>
      </div>
      {/* Rack on the left (scrolls sideways), container detail always on the right — also on small screens. */}
      <div className="flex flex-row gap-3 sm:gap-5 items-start">
        {/* Rack drawing */}
        <div className="flex-1 min-w-0 overflow-x-auto overscroll-x-contain pb-2 [scrollbar-width:thin]">
          <div className="inline-flex">
            <div className="w-11 sm:w-14 shrink-0 sticky left-0 z-10 bg-white">
              {levels.map((lv) => <div key={lv} className={cx(ROW, "flex items-center text-[11px] sm:text-xs text-slate-400 pb-2")}>{levelName(lv)}</div>)}
            </div>
            <div>
              <div className="flex items-stretch">
                <div className="w-2 shrink-0 bg-sky-700 rounded-t-sm" />
                {slots.map((s) => (
                  <Fragment key={s}>
                    <div className="w-32 shrink-0">
                      {levels.map((lv) => {
                        const c = at.get(`${lv}-${s}`);
                        return (
                          <div key={lv} className={cx(ROW, "flex flex-col")}>
                            <div className="flex-1 p-1.5 min-h-0">
                              <RackCell c={c} mode={mode} dim={focus && c && !isMatch(c)} hit={focus && c?.box_id && isMatch(c)}
                                selected={c?.box_id && c.box_id === selected} onClick={() => c?.box_id && onPick(c)} />
                            </div>
                            <div className="h-2 bg-orange-500" />
                          </div>
                        );
                      })}
                    </div>
                    <div className="w-2 shrink-0 bg-sky-700 rounded-t-sm" />
                  </Fragment>
                ))}
              </div>
              <div className="h-1.5 bg-slate-400 rounded-b" />
              <div className="flex">
                <div className="w-2 shrink-0" />
                {slots.map((s) => (
                  <Fragment key={s}>
                    <div className="w-32 shrink-0 text-center text-[11px] text-slate-400 pt-2">Posición {s}</div>
                    <div className="w-2 shrink-0" />
                  </Fragment>
                ))}
              </div>
            </div>
          </div>
        </div>

        {/* Analytics of the rack */}
        <div className="w-44 sm:w-60 xl:w-72 shrink-0 rounded-xl ring-1 ring-slate-200 overflow-hidden sticky top-4">
          <div className="grid grid-cols-2 divide-x divide-slate-200 border-b border-slate-200">
            <div className="p-3 text-center">
              <div className="text-xl font-semibold text-slate-900 fab-tnum">{audited.length}/{boxes.length}</div>
              <div className="text-[11px] text-slate-500">Auditados</div>
            </div>
            <div className="p-3 text-center">
              <div className="text-xl font-semibold text-slate-900 fab-tnum">{num(rolls)}</div>
              <div className="text-[11px] text-slate-500">Rollos</div>
            </div>
          </div>
          <div className="px-3 py-2 bg-slate-50 text-[11px] font-medium text-slate-500 flex justify-between">
            <span>Contenedor</span><span>{sel ? "Seleccionado" : "Menor exactitud"}</span>
          </div>
          {!shown ? (
            <div className="px-3 py-5 text-center text-sm text-slate-400">Ningún contenedor auditado. Toque uno en el rack para ver su detalle.</div>
          ) : (
            <div className="px-3 py-3 space-y-2">
              <div className="flex flex-wrap items-baseline gap-x-2">
                <span className="font-mono font-bold text-slate-900">{shown.box_code}</span>
                <span className="text-xs text-slate-400">{shown.location_code}</span>
                <span className={cx("ml-auto text-sm font-semibold fab-tnum", RACK_TONE[rackTone(L.acc)].text)}>{L.acc == null ? "Sin auditoría" : accText(L.acc)}</span>
              </div>
              <div className="text-xs text-slate-500">{num(shown.stored)} rollos · {num(Number(shown.yards) || 0, 1)} yd</div>
              {L.at && <div className="text-xs text-slate-500">{L.code ? <span className="font-mono text-indigo-700">{L.code}</span> : "Última"} · {timeAgo(L.at)}</div>}
              <div className="text-xs text-slate-400">{num(shown.ci_audits_90 || 0)} auditoría(s) de control interno en 90 días</div>
            </div>
          )}
          <div className="px-3 py-2 border-t border-slate-200 text-[11px] text-slate-500">
            {green.length} en verde (99–100%) · {never.length} sin auditoría
            {never.length > 0 && <div className="text-slate-400 truncate">{never.map((c) => c.box_code).join(", ")}</div>}
          </div>
        </div>
      </div>
    </Card>
  );
}

function RackCell({ c, mode, dim, hit, selected, onClick }) {
  if (!c) return <div className="h-full" />;
  if (!c.box_id) {
    return (
      <div className={cx("h-full rounded-md border border-dashed border-slate-200 bg-slate-50/60 px-2 py-1.5 transition", dim && "opacity-25")}>
        <div className="text-[10px] text-slate-400">{c.location_code}</div>
        <div className="text-xs text-slate-400 mt-1">Vacío</div>
      </div>
    );
  }
  const l = lastOf(c, mode);
  const T = RACK_TONE[rackTone(l.acc)];
  return (
    <button id={`rack-cell-${c.box_id}`} type="button" onClick={onClick}
      className={cx("h-full w-full text-left rounded-md px-2 py-1 transition hover:shadow-sm", T.bg,
        selected ? "ring-2 ring-indigo-600 shadow-md" : hit ? "ring-2 ring-indigo-500 shadow-md" : cx("ring-1", T.ring),
        dim && "opacity-25 grayscale")}>
      <div className="text-[10px] text-slate-500 leading-tight">{c.location_code}</div>
      <div className="font-mono font-bold text-slate-900 text-sm leading-tight">{c.box_code}</div>
      <div className="text-[11px] text-slate-500 leading-tight">{num(c.stored)} rollos</div>
      <div className={cx("text-[11px] font-semibold fab-tnum leading-tight", T.text)}>{l.acc == null ? "Sin auditoría" : accText(l.acc)}</div>
    </button>
  );
}

// ---------------------------------------------------------------------------
// Side panel of one container (click in the rack).
//   «Última auditoría»  result of the container's last audit (same view as the Historial
//                       detail): accuracy, Esperados / Encontrados / Faltantes / Sobrantes,
//                       total yards and the rolls by result.   GET /audits/:id
//   «Rollos hoy»        the rolls in the container right now.  GET /boxes/:id/rolls → { box, rolls }
// The last audit follows the toolbar: control interno only, or any team.
// ---------------------------------------------------------------------------
const ROLL_STATUS = { in_stock: ["En almacén", "emerald"], assigned: ["Reservado", "indigo"], at_inspection: ["En inspección", "amber"] };

function ContainerDetail({ c, mode, onAudit = () => {} }) {
  const last = lastOf(c, mode);
  const [tab, setTab] = useState(last.id ? "audit" : "rolls");
  const [audit, setAudit] = useState(null);   // { audit, items }
  const [error, setError] = useState(null);

  useEffect(() => {
    setAudit(null); setError(null);
    if (!last.id) { onAudit(null); setTab("rolls"); return undefined; }
    let alive = true;
    setTab("audit");
    api(`/audits/${last.id}`)
      .then((d) => { if (alive) { setAudit(d); onAudit(d.audit); } })
      .catch((e) => { if (alive) setError(e.message); });
    return () => { alive = false; };
  }, [last.id]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div className="p-5 space-y-4">
      {last.id ? (
        <SegTabs size="sm" value={tab} onChange={setTab} tabs={[
          { key: "audit", label: "Última auditoría", icon: ClipboardCheck },
          { key: "rolls", label: "Rollos hoy", icon: Boxes },
        ]} />
      ) : (
        <Banner kind="warn">
          {mode === "ci" ? "Este contenedor no tiene auditorías de control interno." : "Este contenedor no tiene auditorías."} Se muestran los rollos que tiene hoy.
        </Banner>
      )}

      {tab === "audit" && last.id && (
        error ? <Banner kind="err">{error}</Banner>
          : !audit ? <div className="text-sm text-slate-400">Cargando…</div>
          : (
            <>
              {audit.audit.status === "open" && <Banner kind="warn">Auditoría en curso: solo se muestran los rollos escaneados hasta ahora.</Banner>}
              <AuditResult audit={audit.audit} items={audit.items} readOnly compact />
            </>
          )
      )}

      {tab === "rolls" && <ContainerRolls boxId={c.box_id} />}
    </div>
  );
}

function ContainerRolls({ boxId }) {
  const [rolls, setRolls] = useState(null);
  const [error, setError] = useState(null);
  const [q, setQ] = useState("");

  useEffect(() => {
    let alive = true;
    api(`/boxes/${boxId}/rolls`)
      .then((r) => { if (alive) setRolls(r.rolls || []); })
      .catch((e) => { if (alive) { setError(e.message); setRolls([]); } });
    return () => { alive = false; };
  }, [boxId]);

  const qq = q.trim().toUpperCase();
  const shown = (rolls || []).filter((r) => !qq || [r.roll_no, r.fabric_name, r.color, r.lot].some((v) => String(v || "").toUpperCase().includes(qq)));
  const yards = yardsOf(shown);

  return (
    <div className="space-y-3">
      <div className="rounded-xl bg-slate-50 px-3 py-2.5 flex items-center gap-3">
        <Ruler className="w-4 h-4 text-indigo-600" />
        <span className="text-sm text-slate-600">Total de yardas</span>
        <span className="text-xs text-slate-400">{rolls ? `${num(shown.length)} rollo(s)${qq ? " · filtrados" : ""}` : ""}</span>
        <span className="ml-auto text-xl font-semibold text-slate-900 fab-tnum">{rolls ? `${num(yards, 1)} yd` : "·"}</span>
      </div>
      <div className="flex items-center gap-2">
        <span className="text-sm font-semibold text-slate-800">Rollos en el contenedor</span>
        <label className="relative ml-auto">
          <Search className="w-3.5 h-3.5 text-slate-400 absolute left-2 top-1/2 -translate-y-1/2" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar rollo, tela…"
            className="h-8 w-40 rounded-lg border border-slate-200 pl-7 pr-2 text-xs" />
        </label>
      </div>
      {error && <Banner kind="err">{error}</Banner>}
      {rolls == null ? <div className="text-sm text-slate-400">Cargando…</div> : shown.length === 0 ? (
        <EmptyState icon={Boxes} title={rolls.length ? "Ningún rollo coincide" : "El contenedor está vacío"} />
      ) : (
        <ul className="rounded-xl ring-1 ring-slate-200 divide-y divide-slate-100">
          {shown.map((r) => {
            const [st, stTone] = ROLL_STATUS[r.status] || [r.status, "slate"];
            return (
              <li key={r.id} className="px-3 py-2 flex items-center gap-3">
                <span className="min-w-0 flex-1">
                  <span className="font-mono font-semibold text-slate-900">{r.roll_no}</span>
                  <span className="block text-xs text-slate-500 truncate">{r.fabric_name || "—"} · {r.color || "—"}{r.lot ? ` · Lote ${r.lot}` : ""}</span>
                </span>
                {r.yards != null && <span className="text-sm text-slate-500 fab-tnum">{num(r.yards, 1)} yd</span>}
                {r.status !== "in_stock" && <Pill tone={stTone}>{st}</Pill>}
              </li>
            );
          })}
        </ul>
      )}
    </div>
  );
}