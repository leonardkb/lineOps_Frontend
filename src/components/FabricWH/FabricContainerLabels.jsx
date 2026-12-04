// components/FabricWH/FabricContainerLabels.jsx
// Almacén de Tela — Etiquetas por contenedor (Recepción).
//
//   1. Elegir el contenedor: escanear su etiqueta (F05), la de su lugar (A05) o la
//      de cualquier rollo que esté dentro; o tocarlo en la lista.
//   2. Sus rollos guardados (en inventario) se abren en FabricLabelPrint, todos
//      seleccionados: imprimir todos, o quitar los que no necesitan etiqueta.
//      «Otro contenedor» regresa al paso 1.
//
// Backend (ya existe): GET /boxes · GET /boxes/:id/rolls · POST /reception/identify
import { useState, useEffect, useCallback, useMemo, useRef } from "react";
import { Box, Search, X, AlertCircle, Loader2, ScanLine } from "lucide-react";
import { api, post, num, cx, beep, Modal, Button } from "./fabricShared";
import FabricLabelPrint from "./FabricLabelPrint";

const byCode = (a, b) => String(a.code).localeCompare(String(b.code), "es", { numeric: true });

export default function FabricContainerLabels({ open, onClose, initialBoxId = null }) {
  const [boxes, setBoxes] = useState(null);
  const [q, setQ] = useState("");
  const [code, setCode] = useState("");
  const [err, setErr] = useState(null);
  const [busy, setBusy] = useState(false);
  const [picked, setPicked] = useState(null);   // { box, rolls, ids }
  const inputRef = useRef(null);
  const focus = () => setTimeout(() => inputRef.current?.focus(), 30);

  const loadBoxes = useCallback(async () => {
    try { setBoxes((await api("/boxes")).boxes || []); }
    catch (e) { setErr(e.message); setBoxes([]); }
  }, []);

  // Load the rolls stored in the container and go to the label dialog.
  const pick = useCallback(async (boxId) => {
    setBusy(true); setErr(null);
    try {
      const d = await api(`/boxes/${boxId}/rolls`);
      const rolls = (d.rolls || []).filter((r) => r.status === "in_stock");
      if (!rolls.length) {
        beep("dup");
        setErr(`${d.box?.code || "El contenedor"} no tiene rollos guardados.`);
        focus();
        return;
      }
      beep("ok");
      setPicked({ box: d.box, rolls, ids: rolls.map((r) => r.id) });
    } catch (e) { beep("err"); setErr(e.message); focus(); }
    finally { setBusy(false); }
  }, []);

  useEffect(() => {
    if (!open) { setPicked(null); return; }
    setQ(""); setCode(""); setErr(null); setPicked(null);
    loadBoxes();
    if (initialBoxId) pick(initialBoxId);
  }, [open]); // eslint-disable-line react-hooks/exhaustive-deps

  // Container label (F05), spot label (A05) or a roll inside the container.
  const scan = async () => {
    const raw = code.trim();
    if (!raw || busy) return;
    setCode(""); setErr(null); setBusy(true);
    let boxId = null;
    let problem = null;
    try {
      const d = await post("/reception/identify", { raw, expect: "box" });
      if (d.kind === "box") boxId = d.box.id;
      else if (d.kind === "location") {
        boxId = d.location.box_id || null;
        if (!boxId) problem = `El lugar ${d.location.code} no tiene contenedor.`;
      } else if (d.kind === "invalid_box") problem = d.error;
      else if (d.kind === "roll") {
        const r = (d.rolls || []).find((x) => x.box_id && x.status === "in_stock");
        if (r) boxId = r.box_id;
        else problem = d.rolls?.length
          ? `El rollo ${d.rollNo} no está guardado en un contenedor.`
          : `No se reconoce «${raw}». Escanee el contenedor (F05), su lugar (A05) o un rollo que esté dentro.`;
      }
    } catch (e) { problem = e.message; }
    finally { setBusy(false); }
    if (boxId) return pick(boxId);
    beep("err"); setErr(problem || "No se reconoce el código."); focus();
  };

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    return (boxes || [])
      .filter((b) => Number(b.stored) > 0)
      .filter((b) => !t || [b.code, b.location_code, b.container_code].some((v) => String(v ?? "").toLowerCase().includes(t)))
      .sort(byCode);
  }, [boxes, q]);

  if (!open) return null;

  if (picked) {
    const { box, rolls, ids } = picked;
    return (
      <FabricLabelPrint
        open
        onClose={onClose}
        rolls={rolls}
        preselect={ids}
        title={`Etiquetas · ${box.code}${box.location_code ? ` · ${box.location_code}` : ""} · ${rolls.length} rollo(s)`}
        onBack={() => { setPicked(null); setErr(null); focus(); }}
        backLabel="Otro contenedor"
      />
    );
  }

  return (
    <Modal open onClose={onClose} title="Etiquetas por contenedor" size="lg"
      footer={<Button variant="secondary" onClick={onClose}>Cerrar</Button>}>
      <div className="space-y-4">
        <div>
          <div className="text-xs font-medium text-slate-500 mb-1.5">1. Escanee el contenedor (F05), su lugar (A05) o un rollo que esté dentro</div>
          <div className="flex gap-2">
            <label className="flex-1 min-w-0 flex items-center gap-3 rounded-xl border-2 border-slate-200 focus-within:border-indigo-500 bg-white px-4 h-12 cursor-text">
              <ScanLine className="w-5 h-5 text-slate-400 shrink-0" />
              <input
                ref={inputRef}
                autoFocus
                value={code}
                onChange={(e) => setCode(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") { e.preventDefault(); scan(); } }}
                placeholder="Código del contenedor…"
                aria-label="Código del contenedor"
                autoComplete="off" autoCorrect="off" autoCapitalize="characters" spellCheck={false}
                className="flex-1 min-w-0 bg-transparent font-mono text-lg uppercase outline-none placeholder:font-sans placeholder:normal-case placeholder:text-base placeholder:text-slate-400"
              />
              {busy && <Loader2 className="w-4 h-4 animate-spin text-slate-400" />}
            </label>
            <Button onClick={scan} disabled={!code.trim() || busy} className="h-12 px-5">Abrir</Button>
          </div>
          {err && (
            <div role="alert" className="mt-2 text-sm text-red-700 bg-red-50 rounded-lg px-3 py-2 flex items-start gap-2">
              <AlertCircle className="w-4 h-4 mt-0.5 shrink-0" /> {err}
            </div>
          )}
        </div>

        <div>
          <div className="flex items-center gap-3 mb-2">
            <div className="text-xs font-medium text-slate-500">o elíjalo en la lista</div>
            <div className="ml-auto flex items-center gap-2 rounded-lg bg-slate-50 ring-1 ring-slate-200 px-3 h-9 w-48">
              <Search className="w-4 h-4 text-slate-400" />
              <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="F05, A05, B…" aria-label="Filtrar contenedores"
                className="flex-1 min-w-0 bg-transparent text-sm outline-none" />
              {q && <button onClick={() => setQ("")} aria-label="Borrar filtro" className="text-slate-400 hover:text-slate-600"><X className="w-4 h-4" /></button>}
            </div>
          </div>
          {!boxes ? (
            <div className="py-8 text-sm text-slate-400 text-center">Cargando contenedores…</div>
          ) : shown.length === 0 ? (
            <div className="py-8 text-sm text-slate-500 text-center">{q ? "Ningún contenedor coincide." : "Ningún contenedor tiene rollos guardados."}</div>
          ) : (
            <div className="grid gap-2 max-h-[45vh] overflow-y-auto pr-1" style={{ gridTemplateColumns: "repeat(auto-fill, minmax(120px, 1fr))" }}>
              {shown.map((b) => (
                <button key={b.id} type="button" disabled={busy} onClick={() => pick(b.id)}
                  className={cx("text-left rounded-xl ring-1 ring-slate-200 bg-white px-3 py-2 transition",
                    "hover:ring-2 hover:ring-indigo-400 focus:outline-none focus-visible:ring-2 focus-visible:ring-indigo-500 disabled:opacity-50")}>
                  <div className="flex items-center gap-1.5">
                    <Box className="w-3.5 h-3.5 text-slate-400" />
                    <span className="font-mono font-bold text-slate-900">{b.code}</span>
                  </div>
                  <div className="text-[11px] text-slate-500 truncate">{b.location_code ? `Lugar ${b.location_code}` : "Sin lugar"}</div>
                  <div className="text-xs text-slate-700 fab-tnum">{num(b.stored)} rollo(s)</div>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </Modal>
  );
}