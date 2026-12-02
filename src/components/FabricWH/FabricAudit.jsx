// components/FabricWH/FabricAudit.jsx
// Almacén de Tela — Inventario › Auditoría.
// How accurate is the inventory? A physical count of one container at a time,
// compared with the system.
//
//   Auditar        (PDA) scan the container → scan every roll inside it →
//                  «Terminar». Blind count: the expected list is not shown, only
//                  «encontrados X de Y». The result lists missing rolls (system
//                  says they are here, not scanned), extra rolls (scanned here,
//                  system has them elsewhere) and unknown labels, and can move
//                  the extra rolls into this container.
//   Historial      every audit with its accuracy; click one for its detail.
//   Por contenedor every container with its last audit (or «nunca auditado»).
// Accuracy = encontrados ÷ (encontrados + faltantes + sobrantes + desconocidos).
//
// readOnly (CEO): Historial and Por contenedor only.
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  ClipboardCheck, ScanLine, History, LayoutGrid, CheckCircle2, AlertTriangle, HelpCircle,
  PackageX, PackagePlus, Target, Boxes, MoveRight, X, Flag, Download, RefreshCw, Clock, Play,
} from "lucide-react";
import {
  api, post, num, cx, beep, Card, CardHeader, Button, SegTabs, StatCard, RollTable, EmptyState,
  Banner, Pill, ScanBox, Drawer, useToast, useConfirm, fmtDateTime, timeAgo, todayStr,
  downloadCsv, notifyChange,
} from "./fabricShared";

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
const ymd = (d) => `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };

export default function FabricAudit({ readOnly = false }) {
  const [view, setView] = useState(readOnly ? "history" : "run");
  const [days, setDays] = useState(30);
  const [summary, setSummary] = useState(null);
  const [startBoxId, setStartBoxId] = useState(null);   // «auditar» from Por contenedor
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
    !readOnly && { key: "run", label: "Auditar", icon: ScanLine },
    { key: "history", label: "Historial", icon: History },
    { key: "boxes", label: "Por contenedor", icon: LayoutGrid },
  ].filter(Boolean);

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

      {view === "run" && !readOnly && (
        <AuditRun startBoxId={startBoxId} onStarted={() => setStartBoxId(null)} summary={summary} onChanged={changed} />
      )}
      {view === "history" && <AuditHistory days={days} version={version} onOpen={setDetailId} />}
      {view === "boxes" && (
        <AuditBoxes
          summary={summary}
          readOnly={readOnly}
          onOpen={setDetailId}
          onAudit={(boxId) => { setStartBoxId(boxId); setView("run"); }}
        />
      )}

      <Drawer open={!!detailId} onClose={() => setDetailId(null)} title="Auditoría" subtitle="Resultado del conteo">
        {detailId && <AuditDetail id={detailId} readOnly={readOnly} onChanged={changed} />}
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
    try { setOpenList((await api("/audits?status=open")).audits || []); } catch { setOpenList([]); }
  }, []);
  useEffect(() => { if (!audit) loadOpen(); }, [audit, loadOpen]);

  const begin = useCallback(async (body) => {
    setBusy(true);
    try {
      const d = await post("/audits", body);
      setAudit(d.audit); setCounts(d.counts); setResult(null);
      if (d.resumed) {
        const full = await api(`/audits/${d.audit.id}`);
        setScans(full.items || []);
        say("ok", `Continúa la auditoría de ${d.audit.box_code} · ya hay ${full.items.length} rollo(s) escaneados`);
      } else {
        setScans([]);
        say("ok", `Auditoría de ${d.audit.box_code} iniciada. Escanee cada rollo del contenedor.`);
      }
    } catch (e) { say("err", e.message); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => {
    if (startBoxId) { begin({ boxId: startBoxId }); onStarted?.(); }
  }, [startBoxId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScan = async (raw) => {
    if (!audit) return begin({ raw });
    try {
      const d = await post(`/audits/${audit.id}/scan`, { raw });
      setCounts(d.counts);
      const it = d.item;
      if (d.result === "duplicate") { say("dup", `${it.roll_no} ya estaba escaneado`); return; }
      setScans((list) => [it, ...list]);
      if (d.result === "found") say("ok", `${it.roll_no} ✓ encontrado`);
      else if (d.result === "extra") {
        say("warn", `${it.roll_no} · sobrante: el sistema lo tiene ${it.system_box_code ? `en ${it.system_box_code}${it.system_location_code ? ` · ${it.system_location_code}` : ""}` : ""} (${it.system_status_text})`, "dup");
      } else say("err", `${it.roll_no} · no está registrado en el sistema`);
    } catch (e) { say("err", e.message); }
  };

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
          <AuditResult audit={result.audit} items={result.items} onChanged={onChanged} />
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
          <p className="text-sm text-slate-500">Escanee la etiqueta del contenedor (F01) o de su lugar (A01). Después escanee cada rollo que esté físicamente dentro.</p>
          <ScanBox onScan={onScan} busy={busy} placeholder="Escanee el contenedor a auditar…" />
          {msgBox}
          <ul className="text-xs text-slate-500 space-y-1 pt-1">
            <li>• Escanee todos los rollos que vea, aunque crea que no son de este contenedor.</li>
            <li>• La lista de rollos esperados no se muestra hasta terminar: así el conteo es real.</li>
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
              <div className="text-xs text-slate-500">Auditando</div>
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
function AuditResult({ audit: a, items, readOnly = false, onChanged = () => {} }) {
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [list, setList] = useState(items || []);
  useEffect(() => setList(items || []), [items]);
  const acc = a.accuracy != null ? Number(a.accuracy) : null;
  const tone = accTone(acc);
  const by = (r) => list.filter((i) => i.result === r);
  const fixable = list.filter((i) => i.result === "extra" && !i.fixed_at && i.system_status === "in_stock");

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
      <div className="flex items-start gap-4">
        <div className={cx("text-4xl font-bold fab-tnum", ACC_TEXT_CLS[tone])}>{a.status === "closed" ? accText(acc) : "—"}</div>
        <div className="min-w-0">
          <div className="font-semibold text-slate-900">Contenedor <span className="font-mono">{a.box_code}</span> · {a.location_code}</div>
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
              <span className="text-xs text-slate-500 truncate">· {hint}</span>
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
        api(`/audits?from=${daysAgo(days - 1)}&to=${todayStr()}`),
        api(`/audits/summary?days=${days}`).catch(() => null),
      ]);
      setRows(l.audits || []); setWeeks(s?.weeks || []);
    } catch { setRows([]); }
  }, [days]);
  useEffect(() => { load(); }, [load, version]);

  const cols = [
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
  const exportCsv = () => downloadCsv(`auditorias-tela-${todayStr()}.csv`, [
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
// Por contenedor — last audit of every container
// ---------------------------------------------------------------------------
function AuditBoxes({ summary, readOnly, onOpen, onAudit }) {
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
              const click = b.audit_id ? () => onOpen(b.audit_id) : !readOnly ? () => onAudit(b.id) : null;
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
                  <div className="text-[11px] text-slate-400">{num(b.stored)} rollos{(b.missing || b.extra) ? ` · −${b.missing || 0} / +${(b.extra || 0) + (b.unknown || 0)}` : ""}</div>
                </Tag>
              );
            })}
          </div>
        </Card>
      ))}
    </div>
  );
}