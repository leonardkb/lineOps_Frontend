// components/ControlInternal/audit/AuditScanner.jsx
// Scan flow of one container (blind count). The user ONLY scans rolls:
//   1. Scan any roll → the audit opens on the container the system has for that roll
//      (that roll is the first scan). A container label still works, but is not needed.
//   2. Scan every roll in the container. Each scan says at once:
//        ✓ Presente   the system has it in this container
//        ! Sobrante   the system has it somewhere else, or does not know it
//   3. «Terminar» → result: Presentes · No presentes · Sobrantes (AuditResult).
//   4. Scan a roll of the next container to start the next audit right away.
// The server sends how many rolls the container should have (expected), so «Presentes»
// shows «5 / 24» and how many are still to scan. Which rolls they are is only shown after
// «Terminar» («No presentes»). With CI_BLIND_COUNT=true on the server no expected total
// comes, and the screen shows only what was scanned.
//
//   boxId      open this container right away (recurrente chip / container view);
//              onStarted() is called once it is taken
//   startPath  endpoint that starts / resumes the audit
//   kind       sent on start (espontanea)
//   openQuery  open audits the user can continue
//   onDone     «Volver a la lista» after finishing or cancelling
//   allowNext  false = no new audit can start (e.g. today's task is complete)
//   idleAside  extra panel next to the scanner before an audit starts
//   relabel    relabeling audit: scan every sticker just placed (shows the expected
//              total: the auditor has the sheet)
//   title / hint / placeholder   texts of the first screen
import { useState, useEffect, useCallback } from "react";
import { ScanLine, Play, ClipboardCheck, Flag, X, MoveLeft } from "lucide-react";
import { api, post, num, cx, beep, Card, CardHeader, Button, EmptyState, ScanBox, useConfirm, useToast } from "../../FabricWH/fabricShared";
import { accText, systemWhere } from "../ciUtils";
import AuditItemRow from "./AuditItemRow";
import AuditResult from "./AuditResult";

export default function AuditScanner({
  boxId = null, startPath = "/audits", kind = null, openQuery = null, onDone = null, onChanged = () => {},
  onStarted = null, allowNext = true, idleAside = null,
  title = "Nueva auditoría", hint = null, placeholder = null, relabel = false,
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
      if (d.result === "found") say("ok", `${it.roll_no} ✓ presente`);
      else if (d.result === "extra") {
        const where = systemWhere(it);
        say("warn", `${it.roll_no} · SOBRANTE: el sistema lo tiene ${where ? `en ${where} · ` : ""}${it.system_status_text || it.system_status || ""}`, "dup");
      } else say("warn", `${it.roll_no} · SOBRANTE: no está registrado en el sistema`, "err");
    } catch (e) { say("err", e.message); onChanged(); }
  };

  const begin = useCallback(async (body) => {
    setBusy(true);
    try {
      const d = await post(startPath, kind ? { ...body, kind } : body);
      setAudit(d.audit); setCounts(d.counts); setResult(null);
      if (d.resumed) {
        const full = await api(`/audits/${d.audit.id}`);
        setScans(full.items || []);
        if (full.counts) setCounts(full.counts);
        say("ok", `Continúa ${d.audit.box_code} · ya hay ${num((full.items || []).length)} rollo(s) escaneados`);
      } else {
        setScans([]);
        say("ok", relabel
          ? `Verificación de ${d.audit.box_code} iniciada. Escanee cada etiqueta que pegó.`
          : d.counts?.expected != null
            ? `Contenedor ${d.audit.box_code} abierto · el sistema tiene ${num(d.counts.expected)} rollo(s). Escanee cada rollo que esté dentro.`
            : `Contenedor ${d.audit.box_code} abierto. Escanee cada rollo que esté dentro.`);
      }
      // Opened by scanning a roll: that roll is the first scan.
      if (d.firstRoll) await scanRoll(d.audit.id, d.firstRoll);
      onChanged();
    } catch (e) { say("err", e.message); onChanged(); }
    finally { setBusy(false); }
  }, [startPath, kind, relabel]); // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => {
    if (boxId) { begin({ boxId }); onStarted?.(); }
  }, [boxId]); // eslint-disable-line react-hooks/exhaustive-deps

  const onScan = async (raw) => {
    if (!audit) {
      if (!allowNext) return;
      return begin({ raw });
    }
    return scanRoll(audit.id, raw);
  };

  const finish = async () => {
    const scanned = counts?.scanned ?? scans.length;
    const left = counts?.expected != null ? Math.max(0, counts.pending ?? counts.expected - (counts.found || 0)) : null;
    const ok = await confirm({
      title: relabel ? `¿Terminar la verificación de ${audit.box_code}?` : `¿Terminar ${audit.box_code}?`,
      text: left == null
        ? `Escaneó ${num(scanned)} rollo(s). Al terminar verá cuáles están presentes, cuáles no están y cuáles sobran. Los que no escaneó quedarán como «no presentes».`
        : left > 0
          ? `Faltan ${num(left)} de ${num(counts.expected)} rollo(s) por escanear. Si termina ahora quedarán como «no presentes».`
          : `Se escanearon los ${num(counts.expected)} rollo(s) que el sistema tiene en ${audit.box_code}.`,
      confirmLabel: "Terminar",
      danger: !!left,
    });
    if (!ok) return;
    setBusy(true);
    try {
      const d = await post(`/audits/${audit.id}/finish`, {});
      setResult(d); setAudit(null); setScans([]); setCounts(null); setMsg(null);
      toast({ kind: "ok", title: `${d.audit.box_code} terminado`, text: `Exactitud ${accText(d.audit.accuracy != null ? Number(d.audit.accuracy) : null)}` });
      onChanged();
    } catch (e) { say("err", e.message); onChanged(); }
    finally { setBusy(false); }
  };

  const cancel = async () => {
    if (!(await confirm({ title: `¿Cancelar la auditoría de ${audit.box_code}?`, text: "Se descartan los rollos escaneados.", confirmLabel: "Cancelar auditoría", cancelLabel: "Volver", danger: true }))) return;
    try { await post(`/audits/${audit.id}/cancel`, {}); setAudit(null); setScans([]); setCounts(null); setMsg(null); onChanged(); onDone?.(); }
    catch (e) { say("err", e.message); }
  };

  const msgBox = msg && (
    <div className={cx("rounded-lg px-3 py-2.5 text-base font-semibold",
      msg.kind === "ok" ? "bg-emerald-50 text-emerald-800" : msg.kind === "dup" || msg.kind === "warn" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700")}>
      {msg.text}
    </div>
  );
  const backBtn = onDone && <Button variant="secondary" icon={MoveLeft} onClick={() => { setResult(null); onDone(); }}>Volver a la lista</Button>;

  // ---- Result of the container just finished (+ scan the next one) ------------
  if (result) {
    const next = allowNext && !relabel;
    return (
      <div className="grid lg:grid-cols-12 gap-4 lg:gap-6 items-start">
        <Card className={cx("p-4 sm:p-5", next ? "lg:col-span-8" : "lg:col-span-12 max-w-3xl")}>
          <AuditResult audit={result.audit} items={result.items || []} boxNow={result.box_now || null} />
        </Card>
        {next ? (
          <Card className="lg:col-span-4 p-4 space-y-3 lg:sticky lg:top-4">
            <div className="flex items-center gap-2 font-semibold text-slate-800"><ScanLine className="w-5 h-5 text-indigo-600" /> Siguiente contenedor</div>
            <p className="text-sm text-slate-500">Escanee un rollo del siguiente contenedor para empezar.</p>
            <ScanBox onScan={onScan} busy={busy} placeholder={placeholder || "Escanee un rollo…"} />
            {msgBox}
            {backBtn}
          </Card>
        ) : (
          <div className="lg:col-span-12 space-y-2">
            {!allowNext && !relabel && <p className="text-sm text-emerald-800 font-medium">Todos los contenedores de esta auditoría están terminados.</p>}
            {backBtn}
          </div>
        )}
      </div>
    );
  }

  // ---- Opening a given container ---------------------------------------------
  if (!audit && boxId && (busy || relabel)) {
    return (
      <Card className="max-w-xl p-4 space-y-3">
        <div className="text-sm text-slate-500">{busy ? "Abriendo el contenedor…" : "No se pudo abrir el contenedor."}</div>
        {msgBox}
        {!busy && backBtn}
      </Card>
    );
  }

  // ---- Nothing open: scan a roll ---------------------------------------------
  if (!audit) {
    const aside = (openList.length > 0 || idleAside) && (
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
                  </button>
                </li>
              ))}
            </ul>
          </Card>
        )}
        {idleAside}
      </div>
    );
    return (
      <div className="grid lg:grid-cols-12 gap-4 lg:gap-6 items-start">
        <Card className={cx("p-4 space-y-3", aside ? "lg:col-span-7" : "lg:col-span-8")}>
          <div className="flex items-center gap-2 font-semibold text-slate-800"><ClipboardCheck className="w-5 h-5 text-indigo-600" /> {title}</div>
          <p className="text-sm text-slate-500">
            {hint || "Escanee cualquier rollo. La auditoría se abre en el contenedor de ese rollo; después escanee cada rollo que esté dentro y toque «Terminar»."}
          </p>
          {allowNext
            ? <ScanBox onScan={onScan} busy={busy} placeholder={placeholder || "Escanee un rollo…"} />
            : <div className="text-sm text-slate-500">No se pueden abrir más contenedores.</div>}
          {msgBox}
          {!relabel && (
            <ul className="text-xs text-slate-500 space-y-1 pt-1">
              <li>• Solo escanee rollos: el contenedor lo sabe el sistema.</li>
              <li>• Escanee todos los rollos que vea, aunque crea que no son de este contenedor: así se detectan los sobrantes.</li>
              <li>• Toque «Terminar» antes de escanear los rollos del siguiente contenedor.</li>
            </ul>
          )}
          {backBtn}
        </Card>
        {aside}
      </div>
    );
  }

  // ---- Audit in progress -----------------------------------------------------
  const scanned = counts?.scanned ?? scans.length;
  const found = counts?.found ?? scans.filter((i) => i.result === "found").length;
  const surplus = counts ? (counts.extra || 0) + (counts.unknown || 0) : scans.filter((i) => i.result !== "found").length;
  const expected = counts?.expected;   // not sent when the server runs a blind count
  const left = expected != null ? Math.max(0, counts?.pending ?? expected - found) : null;
  const pct = expected ? Math.min(100, Math.round((found / expected) * 100)) : 0;
  return (
    <div className="grid lg:grid-cols-12 gap-4 lg:gap-6 items-start pb-24 lg:pb-0">
      <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-4">
        <Card className="p-4 space-y-3">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="text-xs text-slate-500">{relabel ? "Verificando etiquetas" : "Auditando"}{audit.audit_code && <span className="ml-1.5 font-mono font-semibold text-indigo-700">{audit.audit_code}</span>}</div>
              <div className="text-2xl font-bold font-mono text-slate-900">{audit.box_code}</div>
              <div className="text-sm text-slate-500">{audit.location_code}{audit.container_code ? ` · División ${audit.container_code}` : ""}</div>
            </div>
            <button onClick={cancel} className="text-xs text-slate-400 hover:text-red-600 inline-flex items-center gap-1"><X className="w-3.5 h-3.5" />Cancelar</button>
          </div>
          <ScanBox onScan={onScan} busy={busy} placeholder={relabel ? "Escanee cada etiqueta que pegó…" : "Escanee cada rollo del contenedor…"} />
          {msgBox}
          <div className="grid grid-cols-3 gap-2 text-center">
            <div className="rounded-xl bg-slate-50 px-2 py-2">
              <div className="text-2xl font-bold fab-tnum text-slate-900">{num(scanned)}</div>
              <div className="text-[11px] text-slate-500">Escaneados</div>
            </div>
            <div className="rounded-xl bg-emerald-50 px-2 py-2">
              <div className="text-2xl font-bold fab-tnum text-emerald-700">
                {num(found)}{expected != null && <span className="text-base font-semibold text-emerald-600"> / {num(expected)}</span>}
              </div>
              <div className="text-[11px] text-emerald-800">{expected != null ? "Presentes / esperados" : "Presentes"}</div>
            </div>
            <div className="rounded-xl bg-amber-50 px-2 py-2">
              <div className="text-2xl font-bold fab-tnum text-amber-700">{num(surplus)}</div>
              <div className="text-[11px] text-amber-800">Sobrantes</div>
            </div>
          </div>
          {expected != null ? (
            <div>
              <div className="h-2.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full rounded-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} />
              </div>
              <p className={cx("mt-1.5 text-sm font-medium", left ? "text-slate-700" : "text-emerald-700")}>
                {left ? `Faltan ${num(left)} rollo(s) por escanear` : expected ? "✓ Ya escaneó todos los rollos esperados" : "El sistema no tiene rollos en este contenedor"}
              </p>
              <p className="text-xs text-slate-500">Cuáles son los que faltan se ve al tocar «Terminar».</p>
            </div>
          ) : (
            <p className="text-xs text-slate-500">Los rollos que no estén («no presentes») se ven al tocar «Terminar».</p>
          )}
          <div className="hidden lg:block">
            <Button icon={Flag} className="w-full justify-center py-3 text-base" loading={busy} onClick={finish}>
              {relabel ? "Terminar verificación" : `Terminar ${audit.box_code}`}
            </Button>
          </div>
        </Card>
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

      {/* PDA: «Terminar» always at hand at the bottom of the screen */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 p-3"
           style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}>
        <Button icon={Flag} className="w-full justify-center py-3 text-base" loading={busy} onClick={finish}>
          {relabel ? "Terminar verificación" : `Terminar ${audit.box_code}`} · {expected != null ? `${num(found)} de ${num(expected)}` : `${num(scanned)} escaneados`}
        </Button>
      </div>
    </div>
  );
}