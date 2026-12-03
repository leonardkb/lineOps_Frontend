// components/ControlInternal/audit/ColorCount.jsx
// «Contar por color» — for rolls whose label cannot be seen without pulling them out
// (Skytex rolls with the ticket on the side, until the container gets end labels).
// The auditor first scans every roll that shows a label, then types here how many of
// the OTHER rolls he sees of each color. Saved as he types; compared at «Terminar».
// Opens by itself when the container has no end labels yet.
//   auditId   open audit        onTotal(n)  rolls counted so far (for «Terminar»)
//   scanned   rolls scanned so far (single-color containers need CI spot-check scans)
import { useState, useEffect, useRef } from "react";
import { Palette, Minus, Plus, Check, Loader2, ChevronDown, Tag, Shuffle, ArrowRightLeft } from "lucide-react";
import { api, post, num, cx, Card } from "../../FabricWH/fabricShared";

export default function ColorCount({ auditId, onTotal = () => {}, scanned = 0 }) {
  const [colors, setColors] = useState([]);       // colors of this container (names only)
  const [qty, setQty] = useState({});             // { COLOR: n }
  const [labeled, setLabeled] = useState(true);
  const [spot, setSpot] = useState(0);            // single color: rolls to pull and scan
  const [moved, setMoved] = useState(0);          // rolls in «Rollos movidos aquí»
  const [open, setOpen] = useState(false);
  const [other, setOther] = useState("");
  const [state, setState] = useState("idle");     // idle | saving | saved | error
  const [err, setErr] = useState(null);
  const loaded = useRef(false);
  const timer = useRef(null);

  useEffect(() => {
    loaded.current = false;
    api(`/audits/${auditId}/colors`).then((d) => {
      const q = Object.fromEntries((d.counts || []).map((c) => [c.color, c.qty]));
      setColors([...new Set([...(d.colors || []), ...Object.keys(q)])]);
      setQty(q);
      setLabeled(!!d.end_labeled);
      setSpot(d.spot_check || 0);
      setMoved(d.moved || 0);
      setOpen(!d.end_labeled || Object.keys(q).length > 0);
      loaded.current = true;
    }).catch((e) => setErr(e.message));
  }, [auditId]);

  const total = Object.values(qty).reduce((s, n) => s + (n || 0), 0);
  useEffect(() => { onTotal(total); }, [total]); // eslint-disable-line react-hooks/exhaustive-deps

  // Save shortly after each change.
  useEffect(() => {
    if (!loaded.current) return undefined;
    clearTimeout(timer.current);
    setState("saving");
    timer.current = setTimeout(async () => {
      try {
        await post(`/audits/${auditId}/count`, { counts: Object.entries(qty).map(([color, n]) => ({ color, qty: n })) });
        setState("saved"); setErr(null);
      } catch (e) { setState("error"); setErr(e.message); }
    }, 600);
    return () => clearTimeout(timer.current);
  }, [qty, auditId]);

  const set = (c, n) => setQty((q) => ({ ...q, [c]: Math.max(0, Math.min(999, n || 0)) }));
  const addOther = () => {
    const c = other.trim().toUpperCase();
    if (!c) return;
    if (!colors.includes(c)) setColors((l) => [...l, c]);
    setOther("");
  };

  return (
    <Card className={cx("overflow-hidden", !labeled && "ring-2 ring-amber-300")}>
      <button onClick={() => setOpen((v) => !v)} className="w-full px-4 py-3 flex items-center gap-3 text-left">
        <span className={cx("w-9 h-9 rounded-lg grid place-items-center shrink-0", labeled ? "bg-slate-100 text-slate-600" : "bg-amber-100 text-amber-700")}>
          <Palette className="w-5 h-5" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block font-semibold text-slate-900">Contar por color</span>
          <span className="block text-xs text-slate-500">
            {labeled ? "Para rollos sin etiqueta a la vista" : "Este contenedor aún no tiene etiquetas en la punta de los rollos"}
          </span>
        </span>
        {total > 0 && <span className="rounded-full bg-indigo-50 px-2 py-0.5 text-sm font-semibold text-indigo-700 fab-tnum">{num(total)}</span>}
        <ChevronDown className={cx("w-5 h-5 text-slate-400 transition-transform", open && "rotate-180")} />
      </button>

      {open && (
        <div className="px-4 pb-4 space-y-3 border-t border-slate-100 pt-3">
          <p className="text-xs text-slate-600">
            1) Escanee primero los rollos que <b>sí</b> muestran etiqueta. 2) Aquí cuente, por color, los rollos que <b>quedan sin escanear</b>.
            Al terminar se comparan con lo que el sistema espera.
          </p>
          {moved > 0 && (
            <p className="flex items-start gap-1.5 rounded-lg bg-sky-50 px-3 py-2 text-xs text-sky-800">
              <ArrowRightLeft className="w-3.5 h-3.5 mt-px shrink-0" />No cuente los {num(moved)} rollo(s) de «Rollos movidos aquí»: esos se escanean.
            </p>
          )}
          {spot > 0 && total > 0 && (
            <p className={cx("flex items-start gap-1.5 rounded-lg px-3 py-2 text-xs",
              scanned >= spot ? "bg-emerald-50 text-emerald-800" : "bg-amber-50 text-amber-800")}>
              <Shuffle className="w-3.5 h-3.5 mt-px shrink-0" />
              <span>Contenedor de un solo color: saque <b>{num(spot)} rollos al azar</b> (o todos, si hay menos) y escanee su etiqueta antes de terminar
                · lleva <b className="fab-tnum">{num(scanned)}</b>.</span>
            </p>
          )}
          <ul className="space-y-2">
            {colors.map((c) => (
              <li key={c} className="flex items-center gap-2">
                <span className="flex-1 min-w-0 truncate text-sm font-medium text-slate-800">{c}</span>
                <button onClick={() => set(c, (qty[c] || 0) - 1)} className="w-10 h-10 rounded-lg ring-1 ring-slate-200 grid place-items-center active:bg-slate-100" aria-label={`Menos ${c}`}>
                  <Minus className="w-4 h-4" />
                </button>
                <input inputMode="numeric" value={qty[c] || ""} placeholder="0"
                  onChange={(e) => set(c, parseInt(e.target.value.replace(/\D/g, ""), 10))}
                  className="w-14 h-10 rounded-lg ring-1 ring-slate-200 text-center text-lg font-semibold fab-tnum focus:outline-none focus:ring-2 focus:ring-indigo-300" />
                <button onClick={() => set(c, (qty[c] || 0) + 1)} className="w-10 h-10 rounded-lg bg-indigo-600 text-white grid place-items-center active:bg-indigo-700" aria-label={`Más ${c}`}>
                  <Plus className="w-4 h-4" />
                </button>
              </li>
            ))}
          </ul>
          <div className="flex gap-2">
            <input value={other} onChange={(e) => setOther(e.target.value)} onKeyDown={(e) => e.key === "Enter" && addOther()}
              placeholder="Otro color que vea…" className="flex-1 min-w-0 h-10 rounded-lg ring-1 ring-slate-200 px-3 text-sm focus:outline-none focus:ring-2 focus:ring-indigo-300" />
            <button onClick={addOther} className="h-10 px-3 rounded-lg ring-1 ring-slate-200 text-sm hover:bg-slate-50">Agregar</button>
          </div>
          <div className="flex items-center gap-2 text-xs">
            <span className="text-slate-600">Contados: <b className="text-slate-900 fab-tnum">{num(total)}</b> rollo(s)</span>
            <span className="ml-auto inline-flex items-center gap-1 text-slate-500">
              {state === "saving" && <><Loader2 className="w-3.5 h-3.5 animate-spin" />Guardando…</>}
              {state === "saved" && <><Check className="w-3.5 h-3.5 text-emerald-600" />Guardado</>}
            </span>
          </div>
          {err && <div className="rounded-lg bg-red-50 px-3 py-2 text-xs text-red-700">{err}</div>}
          {!labeled && (
            <p className="flex items-start gap-1.5 text-[11px] text-slate-500">
              <Tag className="w-3.5 h-3.5 mt-px shrink-0" />Después de esta auditoría, póngale etiquetas en la punta en «Re-etiquetar»: así ya no hará falta contar.
            </p>
          )}
        </div>
      )}
    </Card>
  );
}