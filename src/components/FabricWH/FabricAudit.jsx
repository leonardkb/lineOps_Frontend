// components/FabricWH/FabricAudit.jsx
// Almacén de Tela — Auditoría (conteo físico del inventario).
// The auditor checks container by container:
//   1. Contenedor   scan the container label (F12): the system says where it is
//                   and which rolls it should have.
//   2. Lugar        scan the spot where it really is (A03). If it is not where
//                   the system says, it can be corrected on the spot (/boxes/place).
//   3. Rollos       scan every roll inside. Each one is:
//                     ✓ ok            where the system says
//                     ↔ moved         the system had it in another container
//                     ! not_in_stock  the system had it returned / in inspection / por llegar
//                     ? unknown       not in the system
//   4. Terminar     shows what is missing; «Corregir el sistema» moves the rolls
//                   found here into this container (history: «Auditoría AUD-00001…»).
// «Resumen» shows the whole audit: accuracy, containers, missing rolls, rolls
// that moved, containers not checked yet, and the Excel.
// PDA first: one column, the main button fixed at the bottom.
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  ClipboardCheck, Package, MapPin, Layers, ScanLine, RotateCcw, CheckCircle2, X, Plus,
  FileSpreadsheet, ArrowLeft, HelpCircle, ArrowRightLeft, CircleSlash, RefreshCw,
} from "lucide-react";
import {
  api, post, num, cx, beep, Card, Button, PageHeader, SegTabs, ScanBox, EmptyState, Modal, Banner, Pill,
  useToast, useConfirm, fmtDateTime, downloadCsv, notifyChange,
} from "./fabricShared";

const STATE_KEY = "fabricAuditState";   // current audit + container, survives a PDA reload
const STATUS_ES = {
  requested: "por llegar", assigned: "por llegar (reservado)", arrived: "llegó, sin contenedor", temporary: "en lugar temporal",
  in_stock: "en inventario", at_inspection: "en inspección", returned: "devuelto al proveedor", consumed: "salió del almacén", cancelled: "cancelado",
};
const RESULT = {
  ok: { label: "Correcto", tone: "emerald", icon: CheckCircle2 },
  moved: { label: "De otro contenedor", tone: "amber", icon: ArrowRightLeft },
  not_in_stock: { label: "No está en inventario", tone: "red", icon: CircleSlash },
  unknown: { label: "No existe en el sistema", tone: "red", icon: HelpCircle },
};
const whatSystemSays = (s) =>
  s.result === "moved" ? `El sistema lo tenía en ${s.system_box_code || "otro contenedor"}${s.system_location_code ? ` · ${s.system_location_code}` : ""}`
    : s.result === "not_in_stock" ? `El sistema lo tenía «${STATUS_ES[s.system_status] || s.system_status}»`
      : s.result === "unknown" ? "No está registrado en el sistema" : "";

export default function FabricAudit() {
  const toast = useToast();
  const [saved] = useState(() => { try { return JSON.parse(sessionStorage.getItem(STATE_KEY) || "{}"); } catch { return {}; } });
  const [auditId, setAuditId] = useState(saved.auditId || null);
  const [list, setList] = useState(null);
  const [loading, setLoading] = useState(false);

  useEffect(() => {
    try { sessionStorage.setItem(STATE_KEY, JSON.stringify({ ...JSON.parse(sessionStorage.getItem(STATE_KEY) || "{}"), auditId })); } catch { /* ignore */ }
  }, [auditId]);

  const loadList = useCallback(async () => {
    setLoading(true);
    try { setList(await api("/audits")); } catch (e) { toast({ kind: "err", text: e.message }); }
    finally { setLoading(false); }
  }, [toast]);
  useEffect(() => { if (!auditId) loadList(); }, [auditId, loadList]);

  const start = async () => {
    try {
      const d = await post("/audits", {});
      toast({ kind: "ok", title: `Auditoría ${d.audit.audit_no} iniciada` });
      setAuditId(d.audit.id);
    } catch (e) { toast({ kind: "err", text: e.message }); }
  };

  if (auditId) return <AuditView id={auditId} onBack={() => { setAuditId(null); try { sessionStorage.removeItem(STATE_KEY); } catch { /* ignore */ } }} />;

  const audits = list?.audits || [];
  const open = audits.filter((a) => a.status === "open");
  const closed = audits.filter((a) => a.status !== "open");
  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Auditoría de inventario"
        subtitle="Revise contenedor por contenedor que cada rollo esté donde dice el sistema."
        actions={<>
          <Button variant="secondary" icon={RefreshCw} loading={loading} onClick={loadList}>Actualizar</Button>
          <Button icon={Plus} onClick={start}>Nueva auditoría</Button>
        </>}
      />
      {list?.stock && (
        <p className="text-sm text-slate-500">En el sistema: {num(list.stock.rolls)} rollos en {num(list.stock.boxes)} contenedores.</p>
      )}
      {open.length > 0 && (
        <div className="grid sm:grid-cols-2 gap-3">
          {open.map((a) => (
            <Card key={a.id} className="p-4 space-y-2">
              <div className="flex items-center gap-2">
                <span className="font-mono font-semibold text-slate-900">{a.audit_no}</span>
                <Pill tone="indigo">En curso</Pill>
                <span className="ml-auto text-xs text-slate-400">{fmtDateTime(a.created_at)}</span>
              </div>
              <div className="text-sm text-slate-600 fab-tnum">
                {num(a.boxes_done)} de {num(list.stock?.boxes || a.boxes)} contenedores · {num(a.ok)} rollos correctos · {num(a.differences)} diferencias
              </div>
              <Button className="w-full justify-center" icon={ScanLine} onClick={() => setAuditId(a.id)}>Continuar</Button>
            </Card>
          ))}
        </div>
      )}
      <Card className="overflow-hidden">
        <div className="px-5 py-3 border-b border-slate-100 font-semibold text-slate-800">Auditorías anteriores</div>
        {!closed.length ? (
          <EmptyState icon={ClipboardCheck} title={open.length ? "Aún no hay auditorías cerradas" : "Aún no hay auditorías"}
            text="Inicie una auditoría y escanee los contenedores uno por uno."
            action={!open.length && <Button icon={Plus} onClick={start}>Nueva auditoría</Button>} />
        ) : (
          <ul className="divide-y divide-slate-100">
            {closed.map((a) => (
              <li key={a.id} className="px-5 py-3 flex flex-wrap items-center gap-x-4 gap-y-1">
                <span className="font-mono font-semibold text-slate-900">{a.audit_no}</span>
                <span className="text-sm text-slate-600 fab-tnum">{num(a.boxes_done)} contenedores · {num(a.ok)} correctos · {num(a.differences)} diferencias</span>
                <span className="text-xs text-slate-400 sm:ml-auto">{fmtDateTime(a.closed_at || a.created_at)}{a.user_name ? ` · ${a.user_name}` : ""}</span>
                <Button size="sm" variant="secondary" onClick={() => setAuditId(a.id)}>Ver</Button>
              </li>
            ))}
          </ul>
        )}
      </Card>
    </div>
  );
}

// --- One audit -------------------------------------------------------------------
function AuditView({ id, onBack }) {
  const toast = useToast();
  const [view, setView] = useState("scan");
  const [sum, setSum] = useState(null);
  const loadSum = useCallback(async () => {
    try { setSum(await api(`/audits/${id}`)); } catch (e) { toast({ kind: "err", text: e.message }); }
  }, [id, toast]);
  useEffect(() => { loadSum(); }, [loadSum]);
  const a = sum?.audit;
  const isOpen = a?.status === "open";
  useEffect(() => { if (a && !isOpen) setView("summary"); }, [a, isOpen]);

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title={<span className="inline-flex items-center gap-2">
          <button onClick={onBack} className="p-1 -ml-1 rounded-lg hover:bg-slate-100" aria-label="Volver a las auditorías"><ArrowLeft className="w-5 h-5" /></button>
          Auditoría <span className="font-mono">{a?.audit_no || "…"}</span>
        </span>}
        subtitle={a ? (isOpen ? `Iniciada ${fmtDateTime(a.created_at)}${a.user_name ? ` por ${a.user_name}` : ""}` : `Cerrada ${fmtDateTime(a.closed_at)}`) : ""}
        actions={
          <SegTabs value={view} onChange={(v) => { setView(v); if (v === "summary") loadSum(); }}
            tabs={[
              ...(isOpen ? [{ key: "scan", label: "Escanear", icon: ScanLine }] : []),
              { key: "summary", label: "Resumen", icon: ClipboardCheck, count: sum ? sum.totals.moved + sum.totals.missing + sum.totals.notInStock + sum.totals.unknown || undefined : undefined },
            ]} />
        }
      />
      {view === "scan" && isOpen && <AuditScan audit={a} onChanged={loadSum} />}
      {view === "summary" && sum && <AuditSummary sum={sum} onReload={loadSum} onClosed={() => { loadSum(); setView("summary"); }} />}
    </div>
  );
}

// --- Escanear: contenedor → lugar → rollos ------------------------------------------
const STEPS = [
  { key: "box", label: "Contenedor", icon: Package },
  { key: "spot", label: "Lugar", icon: MapPin },
  { key: "roll", label: "Rollos", icon: Layers },
];

function AuditScan({ audit, onChanged }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [st, setSt] = useState(null);            // auditBoxState: { box, expected, scans, counts }
  const [spotDone, setSpotDone] = useState(false);
  const [spotCheck, setSpotCheck] = useState(null); // { spotOk, location, systemLocation, otherBoxThere }
  const [msg, setMsg] = useState(null);
  const [closing, setClosing] = useState(false);
  const [busy, setBusy] = useState(false);
  const say = (kind, text) => { beep(kind); setMsg({ kind, text }); };

  // Continue the container in progress after a reload.
  useEffect(() => {
    let saved = {};
    try { saved = JSON.parse(sessionStorage.getItem(STATE_KEY) || "{}"); } catch { /* ignore */ }
    if (saved.auditId === audit.id && saved.boxId) {
      api(`/audits/${audit.id}/boxes/${saved.boxId}`).then((d) => {
        if (d.box?.status === "open") { setSt(d); setSpotDone(!!saved.spotDone || !!d.box.found_location_code); }
      }).catch(() => {});
    }
  }, [audit.id]);
  useEffect(() => {
    try {
      const cur = JSON.parse(sessionStorage.getItem(STATE_KEY) || "{}");
      sessionStorage.setItem(STATE_KEY, JSON.stringify({ ...cur, auditId: audit.id, boxId: st?.box?.status === "open" ? st.box.id : null, spotDone }));
    } catch { /* ignore */ }
  }, [audit.id, st, spotDone]);

  const step = !st ? "box" : !spotDone ? "spot" : "roll";
  const idx = STEPS.findIndex((s) => s.key === step);
  const reset = () => { setSt(null); setSpotDone(false); setSpotCheck(null); setMsg(null); };

  const onScan = async (raw) => {
    try {
      if (step === "box") {
        const d = await post(`/audits/${audit.id}/box`, { raw });
        setSt(d); setSpotDone(false); setSpotCheck(null);
        say("ok", `${d.box.box_code}: el sistema lo tiene en ${d.box.system_location_code || "ningún lugar"} con ${d.counts.expected} rollo(s).${d.reopened ? " (Reabierto)" : ""} Escanee el lugar donde está.`);
      } else if (step === "spot") {
        const d = await post(`/audits/${audit.id}/boxes/${st.box.id}/spot`, { raw });
        setSt(d); setSpotCheck(d);
        if (d.spotOk) { setSpotDone(true); say("ok", `Lugar correcto (${d.location.code}). Escanee los rollos.`); }
        else say("err", `${st.box.box_code} está en ${d.location.code}, pero el sistema dice ${d.systemLocation || "sin lugar"}.`);
      } else {
        const d = await post(`/audits/${audit.id}/boxes/${st.box.id}/roll`, { raw });
        setSt(d);
        if (d.duplicate) return say("dup", `${d.rollNo} ya estaba escaneado`);
        const s = d.scan;
        if (s.result === "ok") say("ok", `${s.roll_no} ✓`);
        else say(s.result === "moved" ? "dup" : "err", `${s.roll_no}: ${RESULT[s.result].label}. ${whatSystemSays(s)}`);
      }
    } catch (e) { say("err", e.message); }
  };

  // The container is really on another spot: move it there in the system.
  const fixSpot = async (displace = false) => {
    setBusy(true);
    try {
      await post("/boxes/place", { pairs: [{ locationId: spotCheck.location.id, boxCode: st.box.box_code }], allowMove: true, displace });
      const d = await post(`/audits/${audit.id}/boxes/${st.box.id}/spot-fixed`, {});
      setSt(d); setSpotDone(true); notifyChange();
      say("ok", `${st.box.box_code} quedó en ${spotCheck.location.code}. Escanee los rollos.`);
    } catch (e) {
      if (!displace && /está el contenedor/.test(e.message) && await confirm({
        title: `En ${spotCheck.location.code} el sistema tiene ${spotCheck.otherBoxThere || "otro contenedor"}`,
        text: `Si continúa, ${spotCheck.otherBoxThere || "ese contenedor"} queda «sin lugar» hasta que lo audite donde realmente esté.`,
        confirmLabel: `Poner ${st.box.box_code} en ${spotCheck.location.code}`,
      })) { setBusy(false); return fixSpot(true); }
      toast({ kind: "err", text: e.message });
    } finally { setBusy(false); }
  };

  const undo = async (s) => {
    try { setSt(await api(`/audits/${audit.id}/scans/${s.id}`, { method: "DELETE" })); setMsg(null); }
    catch (e) { toast({ kind: "err", text: e.message }); }
  };

  const finish = async (fix) => {
    setBusy(true);
    try {
      const d = await post(`/audits/${audit.id}/boxes/${st.box.id}/close`, { fix });
      toast({ kind: "ok", title: `${d.box.box_code} terminado`, text: `${d.counts.found} de ${d.counts.expected} correctos${d.counts.missing ? ` · faltan ${d.counts.missing}` : ""}${d.fixed ? ` · ${d.fixed} corregido(s)` : ""}` });
      if (d.fixed) notifyChange();
      setClosing(false); reset(); onChanged();
    } catch (e) { toast({ kind: "err", text: e.message }); }
    finally { setBusy(false); }
  };

  const c = st?.counts;
  const pending = (st?.expected || []).filter((r) => !r.found);
  const others = (st?.scans || []).filter((s) => s.result !== "ok");
  const fixable = others.filter((s) => (s.result === "moved" || (s.result === "not_in_stock" && ["arrived", "temporary"].includes(s.system_status))) && !s.fixed);
  const PROMPT = { box: "Escanee el contenedor…", spot: `Escanee el lugar donde está ${st?.box?.box_code || ""}…`, roll: "Escanee los rollos…" };

  return (
    <div className="max-w-xl mx-auto lg:max-w-none grid lg:grid-cols-12 gap-4 lg:gap-6 items-start pb-24 lg:pb-0">
      <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-4">
        <div className="grid grid-cols-3 gap-2">
          {STEPS.map((s, i) => {
            const on = i === idx; const done = i < idx;
            const value = s.key === "box" ? st?.box?.box_code : s.key === "spot" ? (st?.box?.found_location_code || (spotDone ? st?.box?.system_location_code : null)) : c ? `${c.found}/${c.expected}` : null;
            return (
              <div key={s.key} className={cx("rounded-xl px-3 py-2.5 ring-1 text-center",
                on ? "bg-indigo-50 ring-2 ring-indigo-500" : done ? "bg-emerald-50 ring-emerald-200" : "bg-white ring-slate-200")}>
                <s.icon className={cx("w-5 h-5 mx-auto", on ? "text-indigo-600" : done ? "text-emerald-600" : "text-slate-300")} />
                <div className="text-[11px] text-slate-500 mt-1">{i + 1}. {s.label}</div>
                <div className="font-mono font-bold text-lg text-slate-900 leading-tight min-h-[1.5rem]">{value ?? "—"}</div>
              </div>
            );
          })}
        </div>

        <Card className="p-4 space-y-3">
          <ScanBox onScan={onScan} placeholder={PROMPT[step]} />
          {msg && (
            <div className={cx("rounded-lg px-3 py-2.5 text-base font-semibold",
              msg.kind === "ok" ? "bg-emerald-50 text-emerald-800" : msg.kind === "dup" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700")}>
              {msg.text}
            </div>
          )}
          {step === "spot" && spotCheck && !spotCheck.spotOk && (
            <div className="rounded-xl bg-amber-50 ring-1 ring-amber-200 p-3 space-y-2 text-sm text-amber-900">
              <div><b>{st.box.box_code}</b> está físicamente en <b>{spotCheck.location.code}</b>; el sistema dice <b>{spotCheck.systemLocation || "sin lugar"}</b>.</div>
              <div className="flex flex-wrap gap-2">
                <Button size="sm" loading={busy} onClick={() => fixSpot(false)}>Corregir: está en {spotCheck.location.code}</Button>
                <Button size="sm" variant="secondary" onClick={() => setSpotDone(true)}>Dejar así</Button>
              </div>
            </div>
          )}
          <div className="flex flex-wrap gap-2">
            {step === "spot" && !spotCheck && <Button size="sm" variant="ghost" onClick={() => setSpotDone(true)}>Omitir lugar</Button>}
            {st && <Button size="sm" variant="ghost" icon={RotateCcw} onClick={reset}>Otro contenedor</Button>}
          </div>
        </Card>

        {step === "roll" && c && (
          <div className="hidden lg:block">
            <Button className="w-full justify-center py-3 text-base" icon={CheckCircle2} onClick={() => setClosing(true)}>Terminar {st.box.box_code}</Button>
          </div>
        )}
      </div>

      <Card className="lg:col-span-7 overflow-hidden">
        {!st ? (
          <EmptyState icon={Package} title="Escanee un contenedor" text="Verá los rollos que el sistema tiene en él; después escanee cada rollo que encuentre." />
        ) : (
          <>
            <div className="px-4 lg:px-5 py-3 border-b border-slate-100">
              <div className="flex items-center gap-3">
                <span className="font-semibold text-slate-800">{st.box.box_code}</span>
                <span className="text-sm text-slate-500">{st.box.found_location_code || st.box.system_location_code || "sin lugar"}</span>
                <span className="ml-auto text-sm fab-tnum text-slate-600">{c.found} de {c.expected} · {others.length} diferencia(s)</span>
              </div>
              <div className="mt-2 h-1.5 rounded-full bg-slate-100 overflow-hidden">
                <div className="h-full bg-emerald-500 transition-all" style={{ width: `${c.expected ? (c.found / c.expected) * 100 : 0}%` }} />
              </div>
            </div>
            <ul className="divide-y divide-slate-100 max-h-[60vh] overflow-y-auto">
              {others.map((s) => {
                const R = RESULT[s.result];
                return (
                  <li key={`s${s.id}`} className={cx("px-4 lg:px-5 py-2.5 flex items-center gap-3", R.tone === "amber" ? "bg-amber-50/60" : "bg-red-50/50")}>
                    <R.icon className={cx("w-5 h-5 shrink-0", R.tone === "amber" ? "text-amber-600" : "text-red-600")} />
                    <div className="min-w-0 flex-1">
                      <div className="font-mono font-semibold text-slate-900">{s.roll_no}</div>
                      <div className="text-xs text-slate-600 truncate">{whatSystemSays(s)}</div>
                    </div>
                    {!s.fixed && <RemoveBtn onClick={() => undo(s)} label={s.roll_no} />}
                  </li>
                );
              })}
              {pending.map((r) => (
                <li key={`p${r.id}`} className="px-4 lg:px-5 py-2.5 flex items-center gap-3">
                  <span className="w-5 h-5 rounded-full ring-1 ring-slate-300 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-mono text-slate-700">{r.roll_no}</div>
                    <div className="text-xs text-slate-400 truncate">{r.fabric_name || "—"} · {r.color || "—"} · {num(r.yards, 1)} yd</div>
                  </div>
                  <span className="text-xs text-slate-400">Por encontrar</span>
                </li>
              ))}
              {(st.scans || []).filter((s) => s.result === "ok").map((s) => (
                <li key={`o${s.id}`} className="px-4 lg:px-5 py-2.5 flex items-center gap-3">
                  <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0" />
                  <div className="min-w-0 flex-1">
                    <div className="font-mono font-semibold text-slate-900">{s.roll_no}</div>
                    <div className="text-xs text-slate-500 truncate">{s.fabric_name || "—"} · {s.color || "—"} · {num(s.yards, 1)} yd</div>
                  </div>
                  <RemoveBtn onClick={() => undo(s)} label={s.roll_no} />
                </li>
              ))}
              {!st.expected.length && !st.scans.length && (
                <li className="px-5 py-6 text-sm text-slate-500 text-center">El sistema no tiene rollos en {st.box.box_code}. Escanee los que encuentre.</li>
              )}
            </ul>
          </>
        )}
      </Card>

      {step === "roll" && c && (
        <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 p-3"
             style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}>
          <Button className="w-full justify-center py-3 text-base" icon={CheckCircle2} onClick={() => setClosing(true)}>
            Terminar {st.box.box_code} · {c.found}/{c.expected}
          </Button>
        </div>
      )}

      {closing && st && (
        <CloseBox st={st} pending={pending} others={others} fixable={fixable} busy={busy}
          onCancel={() => setClosing(false)} onFinish={finish} />
      )}
    </div>
  );
}

function CloseBox({ st, pending, others, fixable, busy, onCancel, onFinish }) {
  const [fix, setFix] = useState(true);
  const c = st.counts;
  return (
    <Modal open onClose={busy ? () => {} : onCancel} title={`Terminar ${st.box.box_code}`} size="md"
      footer={<>
        <Button variant="secondary" disabled={busy} onClick={onCancel}>Seguir escaneando</Button>
        <Button icon={CheckCircle2} loading={busy} onClick={() => onFinish(fix && fixable.length > 0)}>Terminar</Button>
      </>}>
      <div className="space-y-3 text-sm">
        <div className="grid grid-cols-3 gap-2 text-center">
          <Tile n={c.found} of={c.expected} label="Correctos" tone="emerald" />
          <Tile n={c.missing} label="Faltan" tone={c.missing ? "red" : "slate"} />
          <Tile n={others.length} label="Diferencias" tone={others.length ? "amber" : "slate"} />
        </div>
        {pending.length > 0 && (
          <div>
            <div className="font-medium text-slate-800 mb-1">No se encontraron aquí ({pending.length})</div>
            <div className="text-slate-600 font-mono text-xs leading-relaxed">{pending.map((r) => r.roll_no).join(" · ")}</div>
            <div className="text-xs text-slate-500 mt-1">Si aparecen en otro contenedor de esta auditoría, se marcarán como movidos allá.</div>
          </div>
        )}
        {fixable.length > 0 && (
          <label className="flex items-start gap-2 rounded-xl bg-amber-50 ring-1 ring-amber-200 p-3">
            <input type="checkbox" className="mt-0.5 rounded border-slate-300 text-indigo-600" checked={fix} onChange={(e) => setFix(e.target.checked)} />
            <span className="text-amber-900">
              <b>Corregir el sistema:</b> poner los {fixable.length} rollo(s) encontrados aquí en {st.box.box_code} ({fixable.map((s) => s.roll_no).slice(0, 5).join(", ")}{fixable.length > 5 ? "…" : ""}). Queda en su historial.
            </span>
          </label>
        )}
        {others.some((s) => s.result === "unknown" || (s.result === "not_in_stock" && !["arrived", "temporary"].includes(s.system_status))) && (
          <Banner kind="warn">Los rollos que no existen en el sistema o que figuran como devueltos / en inspección no se corrigen solos: quedan en el resumen para revisarlos.</Banner>
        )}
      </div>
    </Modal>
  );
}

// --- Resumen ------------------------------------------------------------------------
function AuditSummary({ sum, onReload, onClosed }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [tab, setTab] = useState("diff");
  const { audit: a, totals: t } = sum;
  const isOpen = a.status === "open";

  const closeAudit = async () => {
    const open = sum.boxes.filter((b) => b.status === "open");
    const ok = await confirm({
      title: `¿Cerrar la auditoría ${a.audit_no}?`,
      text: `${t.boxesDone} contenedor(es) revisados${t.boxesPending ? `, ${t.boxesPending} sin revisar` : ""}${open.length ? `. Sin terminar: ${open.map((b) => b.box_code).join(", ")}` : ""}. Después ya no se puede escanear en ella.`,
      confirmLabel: "Cerrar auditoría",
    });
    if (!ok) return;
    try { await post(`/audits/${a.id}/close`, { force: true }); toast({ kind: "ok", title: `${a.audit_no} cerrada` }); onClosed(); }
    catch (e) { toast({ kind: "err", text: e.message }); }
  };

  const diffs = useMemo(() => [
    ...sum.missing.map((m) => ({ key: `m${m.roll_id}`, type: "missing", roll_no: m.roll_no, where: `${m.expected_box_code}${m.expected_location_code ? ` · ${m.expected_location_code}` : ""}`, system: "Debía estar aquí", fixed: false, r: m })),
    ...sum.differences.map((d) => ({ key: `d${d.id}`, type: d.result, roll_no: d.roll_no, where: `${d.found_box_code}${d.found_location_code ? ` · ${d.found_location_code}` : ""}`, system: whatSystemSays(d), fixed: d.fixed, r: d })),
  ], [sum]);
  const TYPE = { missing: { label: "Falta", tone: "red" }, moved: { label: "Movido", tone: "amber" }, not_in_stock: { label: "No en inventario", tone: "red" }, unknown: { label: "Desconocido", tone: "red" } };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-2 lg:grid-cols-6 gap-3">
        <Stat label="Precisión" value={t.accuracy == null ? "—" : `${num(t.accuracy, 1)}%`} tone={t.accuracy == null ? "slate" : t.accuracy >= 98 ? "emerald" : t.accuracy >= 90 ? "amber" : "red"} />
        <Stat label="Contenedores" value={`${num(t.boxesDone)}/${num(t.boxesDone + t.boxesPending)}`} sub={t.boxesPending ? `${t.boxesPending} sin revisar` : "Todos revisados"} />
        <Stat label="Rollos correctos" value={`${num(t.found)}/${num(t.expected)}`} tone="emerald" />
        <Stat label="Faltan" value={num(t.missing)} tone={t.missing ? "red" : "slate"} />
        <Stat label="Movidos" value={num(t.moved)} tone={t.moved ? "amber" : "slate"} />
        <Stat label="Otros" value={num(t.notInStock + t.unknown)} sub="No en inventario / desconocidos" tone={t.notInStock + t.unknown ? "red" : "slate"} />
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <SegTabs value={tab} onChange={setTab} tabs={[
          { key: "diff", label: "Diferencias", count: diffs.length },
          { key: "boxes", label: "Contenedores", count: sum.boxes.length },
          { key: "pending", label: "Sin revisar", count: sum.pending.length },
        ]} />
        <div className="ml-auto flex gap-2">
          <Button variant="secondary" icon={RefreshCw} onClick={onReload}>Actualizar</Button>
          <Button variant="secondary" icon={FileSpreadsheet} onClick={() => downloadAuditExcel(sum, diffs)}>Excel</Button>
          {isOpen && <Button icon={CheckCircle2} onClick={closeAudit}>Cerrar auditoría</Button>}
        </div>
      </div>

      <Card className="overflow-hidden">
        {tab === "diff" && (!diffs.length ? <EmptyState icon={CheckCircle2} title="Sin diferencias" text="Todo lo revisado está donde dice el sistema." /> : (
          <Table head={["Tipo", "Rollo", "Encontrado en", "El sistema decía", "Tela · color", "Yardas", "Corregido"]}
            rows={diffs.map((d) => [
              <Pill tone={TYPE[d.type].tone}>{TYPE[d.type].label}</Pill>,
              <span className="font-mono font-semibold">{d.roll_no}</span>,
              d.type === "missing" ? <span className="text-slate-400">No encontrado</span> : d.where,
              d.type === "missing" ? `En ${d.where}` : d.system,
              `${d.r.fabric_name || "—"} · ${d.r.color || "—"}`,
              num(d.r.yards, 1),
              d.fixed ? <Pill tone="emerald">Sí</Pill> : <span className="text-slate-400">No</span>,
            ])} />
        ))}
        {tab === "boxes" && (!sum.boxes.length ? <EmptyState icon={Package} title="Aún no se revisa ningún contenedor" /> : (
          <Table head={["Contenedor", "Lugar (sistema)", "Lugar (encontrado)", "Esperados", "Correctos", "Faltan", "Diferencias", "Estado"]}
            rows={sum.boxes.map((b) => [
              <span className="font-mono font-semibold">{b.box_code}</span>,
              b.system_location_code || "—",
              b.found_location_code ? <span className={b.spot_ok ? "" : "text-amber-700 font-medium"}>{b.found_location_code}{b.spot_fixed ? " (corregido)" : ""}</span> : <span className="text-slate-400">—</span>,
              num(b.expected), num(b.found), b.expected - b.found ? <span className="text-red-700 font-medium">{num(b.expected - b.found)}</span> : "0", num(b.extra),
              b.status === "closed" ? <Pill tone="emerald">Terminado</Pill> : <Pill tone="indigo">En curso</Pill>,
            ])} />
        ))}
        {tab === "pending" && (!sum.pending.length ? <EmptyState icon={CheckCircle2} title="Todos los contenedores con rollos fueron revisados" /> : (
          <Table head={["Contenedor", "Lugar", "Rollos en el sistema"]}
            rows={sum.pending.map((p) => [<span className="font-mono font-semibold">{p.code}</span>, p.location_code || "—", num(p.rolls)])} />
        ))}
      </Card>
    </div>
  );
}

async function downloadAuditExcel(sum, diffs) {
  const { audit: a, totals: t } = sum;
  const TYPE = { missing: "Falta", moved: "Movido", not_in_stock: "No en inventario", unknown: "Desconocido" };
  const resumen = [
    ["Auditoría de inventario", a.audit_no],
    ["Estado", a.status === "open" ? "En curso" : "Cerrada"],
    ["Inicio", fmtDateTime(a.created_at)],
    ["Cierre", a.closed_at ? fmtDateTime(a.closed_at) : ""],
    [],
    ["Precisión (%)", t.accuracy ?? ""],
    ["Contenedores revisados", t.boxesDone],
    ["Contenedores sin revisar", t.boxesPending],
    ["Rollos esperados", t.expected],
    ["Rollos correctos", t.found],
    ["Faltan", t.missing],
    ["Movidos (en otro contenedor)", t.moved],
    ["No en inventario", t.notInStock],
    ["Desconocidos", t.unknown],
  ];
  const dif = [["Tipo", "Rollo", "Encontrado en", "El sistema decía", "PO", "Proveedor", "Tela", "Color", "Lote", "Yardas", "Corregido"],
    ...diffs.map((d) => [TYPE[d.type], d.roll_no, d.type === "missing" ? "No encontrado" : d.where, d.type === "missing" ? `En ${d.where}` : d.system,
      d.r.po_number || "", d.r.supplier || "", d.r.fabric_name || "", d.r.color || "", d.r.lot || "", d.r.yards == null ? "" : Number(d.r.yards), d.fixed ? "Sí" : "No"])];
  const cont = [["Contenedor", "Lugar (sistema)", "Lugar (encontrado)", "Esperados", "Correctos", "Faltan", "Diferencias", "Estado", "Revisó"],
    ...sum.boxes.map((b) => [b.box_code, b.system_location_code || "", b.found_location_code || "", b.expected, b.found, b.expected - b.found, b.extra,
      b.status === "closed" ? "Terminado" : "En curso", b.user_name || ""])];
  const pend = [["Contenedor", "Lugar", "Rollos en el sistema"], ...sum.pending.map((p) => [p.code, p.location_code || "", p.rolls])];
  try {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    const add = (name, aoa, widths) => { const ws = XLSX.utils.aoa_to_sheet(aoa); ws["!cols"] = widths.map((w) => ({ wch: w })); XLSX.utils.book_append_sheet(wb, ws, name); };
    add("Resumen", resumen, [30, 22]);
    add("Diferencias", dif, [16, 18, 18, 36, 14, 22, 26, 14, 10, 10, 10]);
    add("Contenedores", cont, [12, 16, 18, 10, 10, 8, 12, 12, 20]);
    add("Sin revisar", pend, [12, 12, 20]);
    XLSX.writeFile(wb, `auditoria-${a.audit_no}.xlsx`);
  } catch {
    downloadCsv(`auditoria-${a.audit_no}-diferencias.csv`, dif[0].map((label, i) => ({ label, get: (row) => row[i] })), dif.slice(1));
  }
}

// --- small bits -----------------------------------------------------------------------
function Tile({ n, of, label, tone }) {
  const cls = { emerald: "bg-emerald-50 text-emerald-900", red: "bg-red-50 text-red-900", amber: "bg-amber-50 text-amber-900", slate: "bg-slate-50 text-slate-700" }[tone];
  return (
    <div className={cx("rounded-xl px-2 py-2.5", cls)}>
      <div className="text-2xl font-bold fab-tnum leading-tight">{num(n)}{of != null && <span className="text-base font-medium opacity-60">/{num(of)}</span>}</div>
      <div className="text-xs">{label}</div>
    </div>
  );
}
function Stat({ label, value, sub, tone = "slate" }) {
  const cls = { emerald: "text-emerald-700", red: "text-red-700", amber: "text-amber-700", slate: "text-slate-900" }[tone];
  return (
    <Card className="px-4 py-3">
      <div className="text-xs text-slate-500">{label}</div>
      <div className={cx("text-2xl font-bold fab-tnum", cls)}>{value}</div>
      {sub && <div className="text-[11px] text-slate-400">{sub}</div>}
    </Card>
  );
}
function Table({ head, rows }) {
  return (
    <div className="overflow-x-auto max-h-[65vh]">
      <table className="w-full text-sm">
        <thead className="bg-slate-50 text-slate-500 text-xs sticky top-0">
          <tr>{head.map((h) => <th key={h} className="text-left font-medium px-3 py-2 whitespace-nowrap">{h}</th>)}</tr>
        </thead>
        <tbody className="divide-y divide-slate-100">
          {rows.map((r, i) => <tr key={i} className="hover:bg-slate-50">{r.map((cell, j) => <td key={j} className="px-3 py-2 whitespace-nowrap text-slate-700">{cell}</td>)}</tr>)}
        </tbody>
      </table>
    </div>
  );
}
const RemoveBtn = ({ onClick, label }) => (
  <button onClick={onClick} className="p-2 -mr-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label={`Quitar ${label}`} title="Quitar escaneo">
    <X className="w-5 h-5" />
  </button>
);