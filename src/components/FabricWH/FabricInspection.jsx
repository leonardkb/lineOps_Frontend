// components/FabricWH/FabricInspection.jsx
// Almacén de Tela — Inspección.
//   Enviar        Scan the rolls → confirmar «Enviar». Only the roll is scanned:
//                 its container and spot are already in the system and shown
//                 next to each roll.
//                 PDA: one narrow column with the send button fixed at the bottom.
//                 Desktop (lg+): scanner on the left, scanned rolls table on the right.
//   Recibir       Rolls coming back from inspection: scan the roll → type its
//                 balance (yardas / metros) and the result → scan the
//                 container and its place → «Guardar». The roll goes back to
//                 inventory with the measured balance.
//   En inspección Rolls that are with the inspection team right now.
import { useState, useEffect, useCallback, useMemo } from "react";
import {
  MapPin, Layers, Send, X, Microscope, RefreshCw, PackageCheck, Ruler, ThumbsUp, ThumbsDown,
  CheckCircle2, Circle, Package, Save, AlertTriangle,
} from "lucide-react";
import {
  api, post, num, cx, beep, Card, Button, PageHeader, SegTabs, SearchInput, ScanBox, EmptyState,
  locationText, timeAgo, useToast, useConfirm, notifyChange, inputCls, fmtTime, todayStr, Field,
} from "./fabricShared";

export default function FabricInspection() {
  const [view, setView] = useState("send");
  const [atInspection, setAtInspection] = useState(null);

  const refreshCount = useCallback(async () => {
    try {
      const d = await api("/rolls?status=at_inspection&limit=2000");
      setAtInspection((d.rolls || []).length);
    } catch { /* the count is optional */ }
  }, []);
  useEffect(() => { refreshCount(); }, [refreshCount, view]);

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Inspección de tela"
        subtitle="Envíe rollos al equipo de inspección y recíbalos de regreso con su saldo."
        actions={
          <SegTabs
            value={view}
            onChange={setView}
            tabs={[
              { key: "send", label: "Enviar", icon: Send },
              { key: "receive", label: "Recibir", icon: PackageCheck },
              { key: "at", label: "En inspección", icon: Microscope, count: atInspection },
            ]}
          />
        }
      />
      {view === "send" && <SendByScan onSent={refreshCount} />}
      {view === "receive" && <ReceiveFromInspection onReceived={refreshCount} />}
      {view === "at" && <AtInspection />}
    </div>
  );
}

// --- Send: scan the rolls -------------------------------------------------
// The system already knows each roll's container and spot, so only the roll is
// scanned. The list shows where each one is so it can be picked up.
function SendByScan({ onSent }) {
  const toast = useToast();
  const confirm = useConfirm();
  const [rolls, setRolls] = useState([]);   // newest first
  const [msg, setMsg] = useState(null);     // { kind: ok|dup|err, text }
  const [busy, setBusy] = useState(false);

  const yards = rolls.reduce((s, r) => s + (Number(r.yards) || 0), 0);
  const boxes = new Set(rolls.map((r) => r.box_code).filter(Boolean)).size;

  const say = (kind, text) => { beep(kind); setMsg({ kind, text }); };

  const onScan = async (raw) => {
    if (busy) return;
    try {
      const d = await post("/inspection/scan", { raw, step: "roll" });
      const r = d.roll;
      if (!r) return;
      if (rolls.some((x) => String(x.id) === String(r.id))) { say("dup", `${r.roll_no} ya estaba escaneado`); return; }
      setRolls((list) => [r, ...list]);
      say("ok", `${r.roll_no} agregado · ${locationText(r)}`);
    } catch (e) { say("err", e.message); }
  };

  const remove = (id) => setRolls((list) => list.filter((r) => r.id !== id));
  const clearAll = async () => {
    if (await confirm({ title: `¿Quitar los ${rolls.length} rollo(s) escaneados?`, confirmLabel: "Quitar", cancelLabel: "Volver", danger: true })) { setRolls([]); setMsg(null); }
  };

  const send = async () => {
    if (!rolls.length) return;
    if (!(await confirm({ title: `¿Enviar ${rolls.length} rollo(s) a inspección?`, text: `${num(yards, 1)} yd en total.`, confirmLabel: "Enviar" }))) return;
    setBusy(true);
    try {
      const d = await post("/rolls/send-to-inspection", { ids: rolls.map((r) => r.id) });
      toast({ kind: "ok", title: `${d.sent} rollo(s) enviados a inspección` });
      setRolls([]); setMsg(null);
      notifyChange(); onSent();
    } catch (e) { say("err", e.message); }
    finally { setBusy(false); }
  };

  const sendLabel = `Enviar ${rolls.length || ""} rollo(s) a inspección`;

  return (
    <div className="max-w-xl mx-auto lg:max-w-none grid lg:grid-cols-12 gap-4 lg:gap-6 items-start pb-24 lg:pb-0">
      {/* Scanner column */}
      <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-4">
        <Card className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <Layers className="w-4 h-4 text-indigo-600" /> Escanee cada rollo que va a inspección
          </div>
          <ScanBox onScan={onScan} placeholder="Escanee el rollo…" />
          {msg && (
            <div className={cx("rounded-lg px-3 py-2.5 text-base font-semibold",
              msg.kind === "ok" ? "bg-emerald-50 text-emerald-800" : msg.kind === "dup" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700")}>
              {msg.text}
            </div>
          )}
          <p className="text-xs text-slate-500">El contenedor y el lugar de cada rollo ya están registrados; no hace falta escanearlos.</p>
        </Card>

        {/* Desktop: send button inline under the scanner */}
        {/* (wrapped: Button's own inline-flex would override «hidden») */}
        <div className="hidden lg:block">
          <Button icon={Send} className="w-full justify-center py-3 text-base" disabled={!rolls.length} loading={busy} onClick={send}>
            {sendLabel}
          </Button>
        </div>
      </div>

      {/* Scanned rolls */}
      <Card className="lg:col-span-7 overflow-hidden">
        <div className="px-4 lg:px-5 py-3 border-b border-slate-100 flex items-center gap-3">
          <span className="font-semibold text-slate-800">Rollos escaneados</span>
          <span className="ml-auto text-sm text-slate-500 fab-tnum">
            {rolls.length} · {num(yards, 1)} yd{boxes > 0 && ` · ${boxes} contenedor(es)`}
          </span>
          {rolls.length > 0 && <Button size="sm" variant="ghost" icon={X} onClick={clearAll}>Quitar todos</Button>}
        </div>
        {!rolls.length ? (
          <EmptyState icon={Layers} title="Sin rollos" text="Escanee los rollos que van a inspección." />
        ) : (
          <>
            {/* PDA: compact list */}
            <ul className="lg:hidden divide-y divide-slate-100">
              {rolls.map((r) => (
                <li key={r.id} className="px-4 py-3 flex items-center gap-3">
                  <div className="min-w-0 flex-1">
                    <div className="font-mono font-semibold text-slate-900">{r.roll_no}</div>
                    <div className="text-xs text-slate-500 truncate">
                      <MapPin className="w-3 h-3 inline -mt-0.5" /> {locationText(r)} · {r.fabric_name || "—"} · {r.color || "—"}
                    </div>
                  </div>
                  <div className="text-sm fab-tnum text-slate-600">{num(r.yards, 1)} yd</div>
                  <RemoveBtn roll={r} onClick={() => remove(r.id)} />
                </li>
              ))}
            </ul>
            {/* Desktop: table */}
            <div className="hidden lg:block overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="bg-slate-50 text-slate-500 text-xs">
                  <tr>
                    <Th>Rollo</Th><Th>Contenedor · lugar</Th><Th>Tela</Th><Th>Lote</Th><Th>PO</Th><Th right>Yardas</Th><Th />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {rolls.map((r) => (
                    <tr key={r.id} className="hover:bg-slate-50">
                      <Td mono>{r.roll_no}</Td>
                      <Td>{locationText(r)}</Td>
                      <Td>{r.fabric_name || "—"} <span className="text-slate-400">· {r.color || "—"}</span></Td>
                      <Td>{r.lot || "—"}</Td>
                      <Td>{r.po_number || "—"}</Td>
                      <Td right>{num(r.yards, 1)}</Td>
                      <td className="px-3 py-2 text-right"><RemoveBtn roll={r} onClick={() => remove(r.id)} /></td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </>
        )}
      </Card>

      {/* PDA: send button fixed at the bottom */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 p-3"
           style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}>
        <Button icon={Send} className="w-full justify-center py-3 text-base" disabled={!rolls.length} loading={busy} onClick={send}>
          {sendLabel}
        </Button>
      </div>
    </div>
  );
}

// --- Receive: rolls coming back from inspection ---------------------------
// 1 scan the roll · 2 type its balance + result · 3 scan the container ·
// 4 scan the place → Guardar. Labels can be scanned in any order: the server
// says what each code is. Nothing is saved until «Guardar».
const YD_TO_M = 0.9144;
const toNum = (v) => {
  const n = Number(String(v ?? "").replace(",", "."));
  return String(v ?? "").trim() !== "" && Number.isFinite(n) ? n : null;
};
const fix = (n, d = 2) => (n == null ? "" : String(Math.round(n * 10 ** d) / 10 ** d));

function ReceiveFromInspection({ onReceived }) {
  const toast = useToast();
  const [roll, setRoll] = useState(null);
  const [yards, setYards] = useState("");
  const [meters, setMeters] = useState("");
  const [result, setResult] = useState("approved");
  const [note, setNote] = useState("");
  const [box, setBox] = useState(null);
  const [place, setPlace] = useState(null);
  const [msg, setMsg] = useState(null);       // { kind: ok|dup|err, text }
  const [busy, setBusy] = useState(false);
  const [history, setHistory] = useState(null);
  const [day, setDay] = useState(todayStr());

  const say = (kind, text) => { beep(kind); setMsg({ kind, text }); };

  const loadHistory = useCallback(async () => {
    try {
      const d = await api(`/inspection/returns?from=${day}&to=${day}`);
      setHistory(d.returns || []);
    } catch { setHistory([]); }
  }, [day]);
  useEffect(() => { loadHistory(); }, [loadHistory]);

  const resetForm = () => {
    setRoll(null); setYards(""); setMeters(""); setResult("approved"); setNote("");
    setBox(null); setPlace(null);
  };

  // Yards and meters are the same length: typing one fills the other.
  const onYards = (v) => { setYards(v); const n = toNum(v); setMeters(n == null ? "" : fix(n * YD_TO_M)); };
  const onMeters = (v) => { setMeters(v); const n = toNum(v); setYards(n == null ? "" : fix(n / YD_TO_M)); };

  const yd = toNum(yards), m = toNum(meters);
  const before = { yd: Number(roll?.yards) || null, m: Number(roll?.meters) || null };
  const used = before.yd != null && yd != null ? before.yd - yd : null;
  const balanceOk = yd > 0 && m > 0;
  const placeOk = box && place && String(box.location_id) === String(place.id);
  const ready = roll && balanceOk && placeOk;
  const step = !roll ? 1 : !balanceOk ? 2 : !box ? 3 : !place ? 4 : 5;

  const onScan = async (raw) => {
    if (busy) return;
    const expect = !roll ? "roll" : step === 4 ? "location" : step === 3 || step === 2 ? "box" : "roll";
    try {
      const d = await post("/inspection/return-scan", { raw, expect });
      if (d.kind === "roll") {
        const r = d.roll;
        if (roll && String(roll.id) === String(r.id)) { say("dup", `${r.roll_no} ya está en pantalla`); return; }
        if (ready) { say("err", `Primero guarde ${roll.roll_no} (botón Guardar) o quítelo con la ✕.`); return; }
        const changed = !!roll;
        resetForm();
        setRoll(r);
        say("ok", changed ? `Cambió a ${r.roll_no}. Escriba su saldo.` : `${r.roll_no} · escriba el saldo en yardas o metros`);
        return;
      }
      if (d.kind === "box") {
        const b = d.box;
        if (!b.location_id) { say("err", `${b.code} no tiene lugar registrado. Use otro contenedor o regístrelo en Ubicaciones.`); return; }
        if (place && String(b.location_id) !== String(place.id)) {
          say("err", `${b.code} no está en ${place.code} (está en ${b.location_code}).`); return;
        }
        setBox(b);
        say("ok", place ? `Contenedor ${b.code} en ${place.code}` : `Contenedor ${b.code} · ahora escanee el lugar (${b.location_code})`);
        return;
      }
      if (d.kind === "location") {
        const l = d.location;
        if (box && String(box.location_id) !== String(l.id)) {
          say("err", `${l.code} no es el lugar de ${box.code} (está en ${box.location_code}).`); return;
        }
        setPlace(l);
        say("ok", box ? `Lugar ${l.code} confirmado` : l.box_code ? `Lugar ${l.code} · aquí está ${l.box_code}, escanéelo` : `Lugar ${l.code} · no tiene contenedor`);
      }
    } catch (e) { say("err", e.message); }
  };

  const save = async () => {
    if (!ready || busy) return;
    setBusy(true);
    try {
      const d = await post("/inspection/receive", {
        rollId: roll.id, result, yards: yd, meters: m, boxId: box.id, locationId: place.id, note,
      });
      const r = d.roll;
      toast({ kind: "ok", title: `${r.roll_no} recibido de inspección`, text: `Saldo ${num(yd, 2)} yd · ${num(m, 2)} m → ${box.code} · ${place.code}` });
      say("ok", `${r.roll_no} guardado en ${box.code}. Escanee el siguiente rollo.`);
      resetForm();
      notifyChange(); onReceived?.();
      if (day === todayStr()) loadHistory(); else setDay(todayStr());
    } catch (e) { say("err", e.message); }
    finally { setBusy(false); }
  };

  const blurOnEnter = (e) => { if (e.key === "Enter") e.currentTarget.blur(); };
  const numCls = cx(inputCls, "w-full text-lg font-semibold fab-tnum py-2.5");

  return (
    <div className="max-w-xl mx-auto lg:max-w-none grid lg:grid-cols-12 gap-4 lg:gap-6 items-start pb-28 lg:pb-0">
      <div className="lg:col-span-7 space-y-4">
        {/* Scanner + progress */}
        <Card className="p-4 space-y-3">
          <StepBar step={step} />
          <ScanBox
            onScan={onScan}
            busy={busy}
            placeholder={step === 1 ? "Escanee el rollo…" : step === 2 ? "Escriba el saldo; después escanee el contenedor…" : step === 3 ? "Escanee el contenedor…" : step === 4 ? "Escanee el lugar…" : "Escanee el siguiente rollo…"}
          />
          {msg && (
            <div className={cx("rounded-lg px-3 py-2.5 text-base font-semibold",
              msg.kind === "ok" ? "bg-emerald-50 text-emerald-800" : msg.kind === "dup" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700")}>
              {msg.text}
            </div>
          )}
        </Card>

        {/* 1 · Roll */}
        <Card className="p-4">
          <SectionTitle n={1} done={!!roll} title="Rollo" />
          {!roll ? (
            <p className="mt-2 text-sm text-slate-500">Escanee la etiqueta del rollo que regresa de inspección.</p>
          ) : (
            <div className="mt-3 flex items-start gap-3">
              <div className="min-w-0 flex-1">
                <div className="font-mono text-lg font-bold text-slate-900">{roll.roll_no}</div>
                <div className="text-sm text-slate-600">{roll.fabric_name || "—"} · {roll.color || "—"}{roll.lot ? ` · Lote ${roll.lot}` : ""}</div>
                <div className="text-xs text-slate-500 mt-0.5">PO {roll.po_number || "—"} · {roll.supplier || "—"} · enviado {timeAgo(roll.out_at)}</div>
                <div className="text-xs text-slate-500 mt-0.5"><MapPin className="w-3 h-3 inline -mt-0.5" /> Venía de {locationText(roll)}</div>
              </div>
              <button onClick={() => { resetForm(); setMsg(null); }} className="p-2 -m-1 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label="Quitar rollo" title="Quitar">
                <X className="w-5 h-5" />
              </button>
            </div>
          )}
        </Card>

        {/* 2 · Balance */}
        <Card className={cx("p-4 space-y-4", !roll && "opacity-50 pointer-events-none")}>
          <SectionTitle n={2} done={balanceOk} title="Saldo después de inspección" />
          <div className="grid grid-cols-2 gap-3">
            <Field label="Yardas">
              <input className={numCls} inputMode="decimal" value={yards} onChange={(e) => onYards(e.target.value)} onKeyDown={blurOnEnter} placeholder="0.00" disabled={!roll} />
            </Field>
            <Field label="Metros">
              <input className={numCls} inputMode="decimal" value={meters} onChange={(e) => onMeters(e.target.value)} onKeyDown={blurOnEnter} placeholder="0.00" disabled={!roll} />
            </Field>
          </div>
          {roll && (
            <div className="rounded-lg bg-slate-50 px-3 py-2 text-sm text-slate-600 flex flex-wrap gap-x-4 gap-y-1">
              <span className="inline-flex items-center gap-1"><Ruler className="w-3.5 h-3.5 text-slate-400" />Antes: <b className="text-slate-800">{num(before.yd, 2)} yd</b> · {num(before.m, 2)} m</span>
              {used != null && used > 0 && <span className="text-indigo-700 font-medium">Se usaron {num(used, 2)} yd en inspección</span>}
            </div>
          )}
          {used != null && used < 0 && (
            <div className="rounded-lg bg-amber-50 px-3 py-2 text-sm text-amber-800 flex gap-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" /> El saldo es mayor que lo que tenía el rollo ({num(before.yd, 2)} yd). Revise la medida.
            </div>
          )}
          <div>
            <div className="text-xs font-medium text-slate-600 mb-1.5">Resultado de la inspección</div>
            <div className="grid grid-cols-2 gap-2">
              {[["approved", "Aprobado", ThumbsUp, "bg-emerald-600 ring-emerald-600"], ["rejected", "Rechazado", ThumbsDown, "bg-red-600 ring-red-600"]].map(([key, label, Icon, on]) => (
                <button key={key} type="button" onClick={() => setResult(key)} disabled={!roll}
                  className={cx("rounded-lg py-2.5 text-sm font-semibold ring-1 ring-inset inline-flex items-center justify-center gap-2 transition",
                    result === key ? `${on} text-white` : "bg-white text-slate-700 ring-slate-300 hover:ring-slate-400")}>
                  <Icon className="w-4 h-4" />{label}
                </button>
              ))}
            </div>
            {result === "rejected" && <p className="mt-1.5 text-xs text-red-700">Aparecerá en Devoluciones › Rechazados para regresarlo al proveedor.</p>}
          </div>
          <Field label="Nota (opcional)">
            <input className={inputCls} value={note} onChange={(e) => setNote(e.target.value)} onKeyDown={blurOnEnter} placeholder="Ej. se cortó muestra de 1 m" disabled={!roll} />
          </Field>
        </Card>

        {/* 3 + 4 · Container and place */}
        <Card className={cx("p-4", !roll && "opacity-50")}>
          <SectionTitle n={3} done={!!placeOk} title="Dónde se guarda" />
          <div className="mt-3 grid grid-cols-2 gap-3">
            <ScanSlot icon={Package} label="Contenedor" value={box?.code} sub={box ? `en ${box.location_code}` : "Escanee el contenedor"} active={step === 3} onClear={box ? () => setBox(null) : null} />
            <ScanSlot icon={MapPin} label="Lugar" value={place?.code} sub={place ? (place.box_code ? `tiene ${place.box_code}` : "sin contenedor") : "Escanee el lugar"} active={step === 4} onClear={place ? () => setPlace(null) : null} />
          </div>
          {roll?.box_code && !box && (
            <p className="mt-2 text-xs text-slate-500">Venía de {roll.box_code}{roll.location_code ? ` · ${roll.location_code}` : ""}. Puede regresarlo ahí o a otro contenedor.</p>
          )}
        </Card>

        {/* Desktop save */}
        <div className="hidden lg:block">
          <Button icon={Save} className="w-full justify-center py-3 text-base" disabled={!ready} loading={busy} onClick={save}>
            {ready ? `Guardar ${roll.roll_no} en ${box.code} · ${place.code}` : "Guardar"}
          </Button>
        </div>
      </div>

      {/* Received list */}
      <Card className="lg:col-span-5 overflow-hidden lg:sticky lg:top-4">
        <div className="px-4 py-3 border-b border-slate-100 flex items-center gap-3">
          <span className="font-semibold text-slate-800">Recibidos</span>
          <input type="date" value={day} max={todayStr()} onChange={(e) => e.target.value && setDay(e.target.value)} className={cx(inputCls, "py-1 text-xs")} aria-label="Día" />
          <span className="ml-auto text-sm text-slate-500 fab-tnum">{history ? history.length : "—"}</span>
        </div>
        {!history ? (
          <div className="p-6 text-sm text-slate-400">Cargando…</div>
        ) : !history.length ? (
          <EmptyState icon={PackageCheck} title="Ninguno todavía" text={day === todayStr() ? "Los rollos que reciba hoy aparecerán aquí." : "No se recibieron rollos ese día."} />
        ) : (
          <ul className="divide-y divide-slate-100 max-h-[70vh] overflow-y-auto">
            {history.map((h) => {
              const diff = (Number(h.yards_before) || 0) - (Number(h.yards_balance) || 0);
              return (
                <li key={h.id} className="px-4 py-3">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">{h.roll_no}</span>
                    <span className={cx("text-[11px] font-semibold rounded-full px-2 py-0.5", h.result === "approved" ? "bg-emerald-50 text-emerald-700" : "bg-red-50 text-red-700")}>
                      {h.result === "approved" ? "Aprobado" : "Rechazado"}
                    </span>
                    <span className="ml-auto text-xs text-slate-400">{fmtTime(h.created_at)}</span>
                  </div>
                  <div className="text-xs text-slate-500 truncate">{h.fabric_name || "—"} · {h.color || "—"} · {h.box_code} · {h.location_code}</div>
                  <div className="mt-1 text-sm text-slate-700 fab-tnum">
                    {num(h.yards_before, 2)} → <b>{num(h.yards_balance, 2)} yd</b>
                    <span className="text-slate-400"> · {num(h.meters_balance, 2)} m</span>
                    {diff > 0 && <span className="text-indigo-600"> · −{num(diff, 2)} yd</span>}
                  </div>
                  {(h.note || h.user_name) && <div className="text-xs text-slate-400 mt-0.5">{[h.note, h.user_name].filter(Boolean).join(" · ")}</div>}
                </li>
              );
            })}
          </ul>
        )}
      </Card>

      {/* PDA: save button fixed at the bottom */}
      <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 p-3"
           style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}>
        <Button icon={Save} className="w-full justify-center py-3 text-base" disabled={!ready} loading={busy} onClick={save}>
          {ready ? `Guardar en ${box.code} · ${place.code}` : step === 1 ? "Escanee el rollo" : step === 2 ? "Escriba yardas o metros" : step === 3 ? "Escanee el contenedor" : "Escanee el lugar"}
        </Button>
      </div>
    </div>
  );
}

const STEPS = ["Rollo", "Saldo", "Contenedor", "Lugar"];
function StepBar({ step }) {
  return (
    <ol className="grid grid-cols-4 gap-1.5">
      {STEPS.map((label, i) => {
        const n = i + 1;
        const done = step > n, now = step === n;
        return (
          <li key={label} className="min-w-0">
            <div className={cx("h-1.5 rounded-full", done ? "bg-emerald-500" : now ? "bg-indigo-500" : "bg-slate-200")} />
            <div className={cx("mt-1 text-[11px] font-medium truncate", done ? "text-emerald-700" : now ? "text-indigo-700" : "text-slate-400")}>{n}. {label}</div>
          </li>
        );
      })}
    </ol>
  );
}

function SectionTitle({ n, done, title }) {
  return (
    <div className="flex items-center gap-2 font-semibold text-slate-800">
      {done ? <CheckCircle2 className="w-5 h-5 text-emerald-600" /> : <Circle className="w-5 h-5 text-slate-300" />}
      <span className="text-slate-400 font-medium">{n}.</span> {title}
    </div>
  );
}

function ScanSlot({ icon: Icon, label, value, sub, active, onClear }) {
  return (
    <div className={cx("relative rounded-xl px-3 py-2.5 ring-1 ring-inset",
      value ? "bg-emerald-50 ring-emerald-200" : active ? "bg-indigo-50 ring-indigo-300" : "bg-slate-50 ring-slate-200")}>
      <div className="flex items-center gap-1.5 text-xs font-medium text-slate-500"><Icon className="w-3.5 h-3.5" />{label}</div>
      <div className={cx("text-xl font-bold font-mono", value ? "text-slate-900" : "text-slate-300")}>{value || "—"}</div>
      <div className={cx("text-xs", active && !value ? "text-indigo-700 font-medium" : "text-slate-500")}>{sub}</div>
      {onClear && (
        <button onClick={onClear} className="absolute top-1.5 right-1.5 p-1 rounded-md text-slate-400 hover:text-red-600" aria-label={`Quitar ${label}`}>
          <X className="w-4 h-4" />
        </button>
      )}
    </div>
  );
}

// --- Rolls currently with the inspection team -------------------------------
function AtInspection() {
  const toast = useToast();
  const [rolls, setRolls] = useState([]);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const d = await api("/rolls?status=at_inspection&limit=2000");
      const list = d.rolls || [];
      list.sort((a, b) => String(b.out_at || "").localeCompare(String(a.out_at || "")));
      setRolls(list);
    } catch (e) { toast({ kind: "err", text: e.message }); }
    finally { setLoading(false); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return rolls;
    return rolls.filter((r) => [r.roll_no, r.po_number, r.supplier, r.fabric_name, r.color, r.lot, r.box_code, r.location_code]
      .some((v) => String(v ?? "").toLowerCase().includes(t)));
  }, [rolls, q]);
  const yards = shown.reduce((s, r) => s + (Number(r.yards) || 0), 0);

  return (
    <Card className="overflow-hidden">
      <div className="px-4 lg:px-5 py-3 border-b border-slate-100 flex flex-wrap items-center gap-3">
        <span className="font-semibold text-slate-800">Rollos en inspección</span>
        <span className="text-sm text-slate-500 fab-tnum">{shown.length} · {num(yards, 1)} yd</span>
        <div className="ml-auto flex items-center gap-2 w-full sm:w-auto">
          <SearchInput value={q} onChange={setQ} placeholder="Rollo, tela, lote, PO…" className="flex-1 sm:w-72" />
          <Button size="sm" variant="ghost" icon={RefreshCw} loading={loading} onClick={load}>Actualizar</Button>
        </div>
      </div>
      {!loading && !shown.length ? (
        <EmptyState icon={Microscope} title={q ? "Sin resultados" : "No hay rollos en inspección"} />
      ) : (
        <>
          {/* PDA: compact list */}
          <ul className="lg:hidden divide-y divide-slate-100">
            {shown.map((r) => (
              <li key={r.id} className="px-4 py-3 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="font-mono font-semibold text-slate-900">{r.roll_no}</div>
                  <div className="text-xs text-slate-500 truncate">{locationText(r)} · {r.fabric_name || "—"} · {r.color || "—"}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm fab-tnum text-slate-600">{num(r.yards, 1)} yd</div>
                  <div className="text-[11px] text-slate-400">{timeAgo(r.out_at)}</div>
                </div>
              </li>
            ))}
          </ul>
          {/* Desktop: table */}
          <div className="hidden lg:block overflow-x-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs">
                <tr>
                  <Th>Rollo</Th><Th>Tela</Th><Th>Lote</Th><Th>PO</Th><Th>Proveedor</Th><Th>Contenedor original</Th><Th right>Yardas</Th><Th>Enviado</Th>
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {shown.map((r) => (
                  <tr key={r.id} className="hover:bg-slate-50">
                    <Td mono>{r.roll_no}</Td>
                    <Td>{r.fabric_name || "—"} <span className="text-slate-400">· {r.color || "—"}</span></Td>
                    <Td>{r.lot || "—"}</Td>
                    <Td>{r.po_number || "—"}</Td>
                    <Td>{r.supplier || "—"}</Td>
                    <Td>{locationText(r)}</Td>
                    <Td right>{num(r.yards, 1)}</Td>
                    <Td><span title={r.out_at || ""}>{timeAgo(r.out_at)}</span></Td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </>
      )}
    </Card>
  );
}

// --- small bits -------------------------------------------------------------
const Th = ({ children, right }) => (
  <th className={cx("px-3 py-2 font-medium whitespace-nowrap", right ? "text-right" : "text-left")}>{children}</th>
);
const Td = ({ children, right, mono }) => (
  <td className={cx("px-3 py-2.5 whitespace-nowrap text-slate-700", right && "text-right fab-tnum", mono && "font-mono font-semibold text-slate-900")}>{children}</td>
);
const RemoveBtn = ({ roll, onClick }) => (
  <button onClick={onClick} className="p-2 -mr-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label={`Quitar ${roll.roll_no}`} title="Quitar">
    <X className="w-5 h-5" />
  </button>
);