// components/ControlInternal/audit/AuditScanner.jsx
// Scan flow of one container (blind count): scan the container (or open boxId), scan
// every roll inside, «Terminar». The expected list is shown only in the result.
//   boxId      open this container right away (recurrente / container view)
//   startPath  endpoint that starts / resumes the audit
//   kind       sent on start (espontanea)
//   openQuery  open audits the user can continue
//   onDone     «Volver» after finishing or cancelling
import { useState, useEffect, useCallback } from "react";
import { ScanLine, Play, ClipboardCheck, Flag, X, MoveLeft } from "lucide-react";
import { api, post, num, cx, beep, Card, CardHeader, Button, EmptyState, Pill, ScanBox, useConfirm, useToast } from "../../FabricWH/fabricShared";
import { accText } from "../ciUtils";
import AuditItemRow from "./AuditItemRow";
import AuditResult from "./AuditResult";

//   title / hint / placeholder   texts of the «scan a container» screen
export default function AuditScanner({
  boxId = null, startPath = "/audits", kind = null, openQuery = null, onDone = null, onChanged = () => {},
  title = "Nueva auditoría", hint = null, placeholder = null,
}) {
  const toast = useToast();
  const confirm = useConfirm();
  const [audit, setAudit] = useState(null);
  const [counts, setCounts] = useState(null);
  const [scans, setScans] = useState([]);        // newest first
  const [msg, setMsg] = useState(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState(null);    // { audit, items } after «Terminar»
  const [openList, setOpenList] = useState([]);

  const say = (k, text, sound = k) => { beep(sound); setMsg({ kind: k, text }); };

  const loadOpen = useCallback(async () => {
    if (!openQuery) return;
    try { setOpenList((await api(openQuery)).audits || []); } catch { setOpenList([]); }
  }, [openQuery]);
  useEffect(() => { if (!audit) loadOpen(); }, [audit, loadOpen]);

  // One roll scanned into the open audit.
  const scanRoll = async (auditId, raw) => {
    try {
      const d = await post(`/audits/${auditId}/scan`, { raw });
      setCounts(d.counts);
      const it = d.item;
      if (d.result === "duplicate") { say("dup", `${it.roll_no} ya estaba escaneado`); return; }
      setScans((list) => [it, ...list]);
      if (d.result === "found") say("ok", `${it.roll_no} ✓ encontrado`);
      else if (d.result === "extra") say("warn", `${it.roll_no} · sobrante: el sistema lo tiene ${it.system_box_code ? `en ${it.system_box_code}` : ""} (${it.system_status_text || it.system_status})`, "dup");
      else say("err", `${it.roll_no} · no está registrado en el sistema`);
    } catch (e) { say("err", e.message); }
  };

  const begin = useCallback(async (body) => {
    setBusy(true);
    try {
      const d = await post(startPath, kind ? { ...body, kind } : body);
      setAudit(d.audit); setCounts(d.counts); setResult(null);
      if (d.resumed) {
        const full = await api(`/audits/${d.audit.id}`);
        setScans(full.items || []);
        say("ok", `Continúa la auditoría de ${d.audit.box_code} · ya hay ${(full.items || []).length} rollo(s) escaneados`);
      } else {
        setScans([]);
        say("ok", `Auditoría de ${d.audit.box_code} iniciada. Escanee cada rollo del contenedor.`);
      }
      // Started by scanning a roll (espontánea): that roll is the first scan.
      if (d.firstRoll) await scanRoll(d.audit.id, d.firstRoll);
    } catch (e) { say("err", e.message); }
    finally { setBusy(false); }
  }, [startPath, kind]);

  useEffect(() => { if (boxId) begin({ boxId }); }, [boxId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScan = async (raw) => {
    if (!audit) return begin({ raw });
    return scanRoll(audit.id, raw);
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
    try { await post(`/audits/${audit.id}/cancel`, {}); setAudit(null); setScans([]); setMsg(null); onChanged(); onDone?.(); }
    catch (e) { say("err", e.message); }
  };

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
        <Card className="p-4 sm:p-5"><AuditResult audit={result.audit} items={result.items} /></Card>
        {onDone
          ? <Button icon={MoveLeft} onClick={() => { setResult(null); onDone(); }}>Volver a la lista</Button>
          : <Button icon={ScanLine} onClick={() => { setResult(null); loadOpen(); }}>Auditar otro contenedor</Button>}
      </div>
    );
  }

  // Opening a given container (recurrente).
  if (!audit && boxId) {
    return (
      <Card className="max-w-xl p-4 space-y-3">
        <div className="text-sm text-slate-500">{busy ? "Abriendo el contenedor…" : "No se pudo abrir el contenedor."}</div>
        {msgBox}
        {onDone && !busy && <Button variant="secondary" icon={MoveLeft} onClick={onDone}>Volver a la lista</Button>}
      </Card>
    );
  }

  // No audit yet: scan a container (espontánea).
  if (!audit) {
    return (
      <div className="grid lg:grid-cols-12 gap-4 items-start">
        <Card className="lg:col-span-7 p-4 space-y-3">
          <div className="flex items-center gap-2 font-semibold text-slate-800"><ClipboardCheck className="w-5 h-5 text-indigo-600" /> {title}</div>
          <p className="text-sm text-slate-500">
            {hint || (kind === "espontanea"
              ? "Escanee un rollo, la etiqueta del contenedor (F01) o de su lugar (A01). La auditoría se abre en ese contenedor; después escanee cada rollo que esté dentro."
              : "Escanee la etiqueta del contenedor (F01) o de su lugar (A01). Después escanee cada rollo que esté físicamente dentro.")}
          </p>
          <ScanBox onScan={onScan} busy={busy} placeholder={placeholder || (kind === "espontanea" ? "Escanee un rollo o el contenedor…" : "Escanee el contenedor a auditar…")} />
          {msgBox}
        </Card>
        {openList.length > 0 && (
          <Card className="lg:col-span-5 overflow-hidden">
            <CardHeader title="Auditorías en curso" subtitle="Toque una para continuarla" />
            <ul className="divide-y divide-slate-100">
              {openList.map((a) => (
                <li key={a.id}>
                  <button onClick={() => begin({ boxId: a.box_id })} className="w-full px-4 py-3 flex items-center gap-3 text-left hover:bg-slate-50">
                    <Play className="w-4 h-4 text-indigo-600" />
                    <span className="font-mono font-semibold text-slate-900">{a.box_code}</span>
                    <span className="text-sm text-slate-500 flex-1">{a.location_code} · {num(a.scanned_now)} escaneados</span>
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
      </div>
    );
  }

  // Audit in progress.
  const expected = counts?.expected || 0;
  const found = counts?.found || 0;
  const pct = expected ? Math.round((found / expected) * 100) : 0;
  return (
    <div className="grid lg:grid-cols-12 gap-4 lg:gap-6 items-start">
      <div className="lg:col-span-5 space-y-4">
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
        <Button icon={Flag} className="w-full justify-center py-3 text-base" loading={busy} onClick={finish}>
          Terminar auditoría · {num(found)} de {num(expected)}
        </Button>
      </div>

      <Card className="lg:col-span-7 overflow-hidden">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3">
          <span className="font-semibold text-slate-800">Rollos escaneados</span>
          <span className="ml-auto text-sm text-slate-500 fab-tnum">{scans.length}</span>
        </div>
        {scans.length === 0
          ? <EmptyState icon={ScanLine} title="Aún no hay rollos" text="Escanee cada rollo que esté dentro del contenedor." />
          : <ul className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto">{scans.map((i) => <AuditItemRow key={i.id} item={i} />)}</ul>}
      </Card>

    </div>
  );
}