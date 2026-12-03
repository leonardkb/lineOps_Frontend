// components/FabricWH/RollEndLabels.jsx
// Almacén de Tela › Etiquetas en la punta — one-time relabeling of the rolls already in
// the warehouse. Skytex rolls have their ticket on the side, so auditors had to pull each
// roll out to scan it. Here the warehouse team prints, per container, one sticker per
// roll (barcode = roll number, the same value the PDA reads from the Skytex ticket) on
// letter sticker sheets, sticks each on the roll end, and marks the container as done.
// Labeled containers are audited by scanning; the others by counting colors.
//
// Sheets: 30 per sheet (2⅝" × 1", Avery 5160 type) or 10 per sheet (4" × 2", Avery 5163 type).
// Every container starts with a header sticker (F05 · A05 · N rollos) to keep them apart.
// Server: GET /roll-labels/boxes · GET /roll-labels/box/:id · POST /roll-labels/box/:id/done
// (roles fabric_warehouse, master, admin).
//
// Also used by control interno (ControlInternal › Re-etiquetar) with:
//   forAuditor  the server lists only the containers it audited in the last 3 days
//   onVerify(b) instead of «Marcar etiquetado»: open the relabeling audit, where every
//               sticker placed is scanned; finishing it marks the container as labeled
import { useState, useEffect, useCallback } from "react";
import { Tag, Printer, CheckCircle2, RotateCcw, RefreshCw, Boxes, Package, FileText, ScanLine } from "lucide-react";
import {
  api, post, num, cx, Card, Button, Pill, SegTabs, StatCard, EmptyState, Banner, useConfirm, useToast, fmtDateTime,
} from "./fabricShared";
import { code128Svg } from "./code128";

const SHEETS = {
  s30: { label: "30 por hoja · 2⅝ × 1 pulg", cols: 3, rows: 10, w: 2.625, h: 1, top: 0.5, side: 0.1875, gap: 0.125 },
  s10: { label: "10 por hoja · 4 × 2 pulg", cols: 2, rows: 5, w: 4, h: 2, top: 0.5, side: 0.15625, gap: 0.1875 },
};
const esc = (v) => String(v ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));

export default function RollEndLabels({ forAuditor = false, onVerify = null }) {
  const confirm = useConfirm();
  const toast = useToast();
  const [boxes, setBoxes] = useState(null);
  const [totals, setTotals] = useState(null);       // whole warehouse progress (server)
  const [days, setDays] = useState(3);
  const [err, setErr] = useState(null);
  const [filter, setFilter] = useState("pending");
  const [sel, setSel] = useState(new Set());
  const [sheet, setSheet] = useState("s30");
  const [newSheet, setNewSheet] = useState(false);   // each container on a new sheet
  const [busy, setBusy] = useState(false);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const d = await api("/roll-labels/boxes");
      setBoxes(d.boxes || []); setTotals(d.totals || null); setDays(d.relabel_days || 3);
    } catch (e) { setErr(e.message); setBoxes([]); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const withRolls = (boxes || []).filter((b) => b.stored > 0);
  const done = withRolls.filter((b) => b.end_labeled_at);
  const list = (boxes || []).filter((b) =>
    filter === "all" ? true : filter === "done" ? !!b.end_labeled_at : !b.end_labeled_at && b.stored > 0);
  const chosen = (boxes || []).filter((b) => sel.has(b.id));
  const S = SHEETS[sheet];
  const perSheet = S.cols * S.rows;
  const stickers = chosen.reduce((s, b) => s + b.stored + 1, 0);
  const sheets = newSheet
    ? chosen.reduce((s, b) => s + Math.ceil((b.stored + 1) / perSheet), 0)
    : Math.ceil(stickers / perSheet);
  const boxesAll = totals ? totals.boxes : withRolls.length;
  const boxesDone = totals ? totals.labeled : done.length;
  const pct = boxesAll ? Math.round((boxesDone / boxesAll) * 100) : 0;
  const rollsDone = totals ? totals.rolls_labeled : done.reduce((s, b) => s + b.stored, 0);
  const rollsAll = totals ? totals.rolls : withRolls.reduce((s, b) => s + b.stored, 0);

  const toggle = (id) => setSel((s) => { const n = new Set(s); n.has(id) ? n.delete(id) : n.add(id); return n; });
  const allOn = list.length > 0 && list.every((b) => sel.has(b.id));
  const toggleAll = () => setSel((s) => {
    const n = new Set(s);
    list.forEach((b) => (allOn ? n.delete(b.id) : n.add(b.id)));
    return n;
  });

  // Build the sheets and print them from a hidden frame (no pop-up to block).
  const print = async (targets) => {
    if (!targets.length) return;
    setBusy(true);
    try {
      const data = [];
      for (const b of targets) data.push(await api(`/roll-labels/box/${b.id}`));
      const cells = [];
      const pad = () => { while (cells.length % perSheet) cells.push(null); };
      for (const { box, rolls } of data) {
        if (newSheet) pad();
        cells.push({ head: true, box, n: rolls.length });
        for (const r of rolls) cells.push({ box, r });
      }
      const big = sheet === "s10";
      const label = (c) => {
        if (!c) return `<div class="l"></div>`;
        if (c.head) {
          return `<div class="l h"><div class="hb">${esc(c.box.code)}</div><div class="hs">Lugar ${esc(c.box.location_code || "—")}${c.box.container_code ? ` · División ${esc(c.box.container_code)}` : ""}<br>${num(c.n)} rollo(s)</div></div>`;
        }
        const { r, box } = c;
        return `<div class="l"><div class="top"><b>${esc(box.code)}</b><span>${esc(r.color || "")}</span></div>
          <div class="bc">${code128Svg(r.roll_no, { height: 60 })}</div>
          <div class="bot"><b>${esc(r.roll_no)}</b><span>${r.yards != null ? `${num(r.yards, 1)} yd` : ""}</span></div></div>`;
      };
      const pages = [];
      for (let i = 0; i < cells.length; i += perSheet) pages.push(cells.slice(i, i + perSheet));
      const html = `<!doctype html><html><head><meta charset="utf-8"><title>Etiquetas de rollos</title><style>
        @page { size: letter; margin: 0; }
        * { box-sizing: border-box; margin: 0; }
        body { font-family: Arial, Helvetica, sans-serif; color: #000; }
        .page { width: 8.5in; height: 11in; padding: ${S.top}in ${S.side}in 0; display: grid;
          grid-template-columns: repeat(${S.cols}, ${S.w}in); grid-auto-rows: ${S.h}in; column-gap: ${S.gap}in;
          page-break-after: always; break-after: page; overflow: hidden; }
        .page:last-child { page-break-after: auto; break-after: auto; }
        .l { width: ${S.w}in; height: ${S.h}in; padding: ${big ? "0.12in 0.18in" : "0.05in 0.12in"}; display: flex; flex-direction: column; overflow: hidden; }
        .top, .bot { display: flex; justify-content: space-between; gap: 6px; font-size: ${big ? 12 : 7.5}pt; line-height: 1.15; white-space: nowrap; }
        .top span, .bot span { overflow: hidden; text-overflow: ellipsis; }
        .bot b { font-size: ${big ? 14 : 9}pt; letter-spacing: .5px; }
        .bc { flex: 1; min-height: 0; padding: ${big ? "4px 0" : "1px 0"}; }
        .bc svg { width: 100%; height: 100%; display: block; }
        .h { justify-content: center; align-items: center; text-align: center; border: 2px dashed #000; }
        .hb { font-size: ${big ? 40 : 20}pt; font-weight: bold; line-height: 1; }
        .hs { font-size: ${big ? 11 : 7}pt; margin-top: 2px; }
      </style></head><body>${pages.map((p) => `<div class="page">${p.map(label).join("")}</div>`).join("")}</body></html>`;

      const frame = document.createElement("iframe");
      frame.style.cssText = "position:fixed;right:0;bottom:0;width:0;height:0;border:0";
      document.body.appendChild(frame);
      frame.contentDocument.open(); frame.contentDocument.write(html); frame.contentDocument.close();
      setTimeout(() => {
        frame.contentWindow.focus(); frame.contentWindow.print();
        setTimeout(() => frame.remove(), 60000);
      }, 300);
      toast({ kind: "ok", title: "Etiquetas listas para imprimir", text: `${num(cells.filter(Boolean).length)} etiqueta(s) en ${num(pages.length)} hoja(s)` });
    } catch (e) { setErr(e.message); }
    finally { setBusy(false); }
  };

  const mark = async (b, isDone) => {
    if (isDone) {
      const ok = await confirm({
        title: `¿${b.code} ya tiene las etiquetas puestas?`,
        text: `Confirme que cada uno de los ${num(b.stored)} rollos tiene su etiqueta en la punta. Desde ahora sus auditorías serán solo escaneando.`,
        confirmLabel: "Sí, etiquetado",
      });
      if (!ok) return;
    }
    try {
      await post(`/roll-labels/box/${b.id}/done`, { done: isDone });
      setSel((s) => { const n = new Set(s); n.delete(b.id); return n; });
      load();
    } catch (e) { setErr(e.message); }
  };

  return (
    <div className="space-y-5">
      <div>
        {forAuditor ? (
          <ol className="text-sm text-slate-600 space-y-0.5 list-decimal list-inside">
            <li>Aquí aparecen los contenedores que usted auditó en los últimos {num(days)} días y aún no tienen etiquetas.</li>
            <li>Imprima la hoja del contenedor y pegue cada etiqueta en la punta de su rollo.</li>
            <li>Toque <b>Verificar etiquetas</b> y escanee cada etiqueta que pegó. Al terminar, el contenedor queda etiquetado.</li>
          </ol>
        ) : (
          <>
            <h1 className="text-2xl font-semibold text-slate-900">Etiquetas en la punta de los rollos</h1>
            <p className="text-sm text-slate-500">Imprima una etiqueta por rollo, péguela en la punta y marque el contenedor como etiquetado. Así la auditoría se hace escaneando, sin sacar rollos.</p>
          </>
        )}
      </div>
      {err && <Banner kind="err">{err}</Banner>}

      <div className="grid grid-cols-1 sm:grid-cols-3 gap-4">
        <StatCard icon={Tag} label="Contenedores etiquetados" tone={pct === 100 ? "emerald" : "indigo"}
          value={boxes ? `${num(boxesDone)} / ${num(boxesAll)}` : "·"} sub={`${pct}% del almacén`} />
        <StatCard icon={Package} label="Rollos con etiqueta en la punta" tone="slate"
          value={boxes ? `${num(rollsDone)} / ${num(rollsAll)}` : "·"} sub="En contenedores marcados como etiquetados" />
        <StatCard icon={FileText} label="Hojas a imprimir" tone="amber"
          value={num(sheets)} sub={chosen.length ? `${num(chosen.length)} contenedor(es) · ${num(stickers)} etiqueta(s)` : "Seleccione contenedores"} />
      </div>
      <div className="h-2 rounded-full bg-slate-100 overflow-hidden"><div className="h-full bg-emerald-500 transition-all" style={{ width: `${pct}%` }} /></div>

      <Card className="p-4 flex flex-wrap items-center gap-3">
        <SegTabs size="sm" value={filter} onChange={(v) => { setFilter(v); setSel(new Set()); }} tabs={[
          { key: "pending", label: "Por etiquetar" }, { key: "done", label: "Etiquetados" }, { key: "all", label: "Todos" },
        ]} />
        <select value={sheet} onChange={(e) => setSheet(e.target.value)} className="rounded-lg border border-slate-200 bg-white px-2.5 py-1.5 text-sm">
          {Object.entries(SHEETS).map(([k, v]) => <option key={k} value={k}>{v.label}</option>)}
        </select>
        <label className="inline-flex items-center gap-2 text-sm text-slate-600">
          <input type="checkbox" checked={newSheet} onChange={(e) => setNewSheet(e.target.checked)} />Cada contenedor en hoja nueva
        </label>
        <div className="ml-auto flex gap-2">
          <Button variant="ghost" icon={RefreshCw} onClick={load}>Actualizar</Button>
          <Button icon={Printer} loading={busy} disabled={!chosen.length} onClick={() => print(chosen)}>
            Imprimir {chosen.length ? `(${num(chosen.length)})` : ""}
          </Button>
        </div>
      </Card>

      <Card className="overflow-hidden">
        {!boxes ? <div className="px-5 py-6 text-sm text-slate-400">Cargando…</div>
          : list.length === 0 ? <EmptyState icon={Boxes} title={filter === "pending" ? "No hay contenedores por etiquetar" : "Sin contenedores"}
              text={filter !== "pending" ? "" : forAuditor
                ? `Cuando termine la auditoría de un contenedor sin etiquetas, aparecerá aquí durante ${num(days)} días.`
                : "Todos los contenedores con rollos ya tienen etiquetas en la punta."} />
          : (
            <div className="overflow-x-auto">
              <table className="w-full text-sm">
                <thead className="text-xs text-slate-500 border-b border-slate-100 bg-slate-50">
                  <tr className="text-left">
                    <th className="px-4 py-2.5 w-10"><input type="checkbox" checked={allOn} onChange={toggleAll} aria-label="Seleccionar todos" /></th>
                    <th className="px-4 py-2.5 font-medium">Contenedor</th>
                    <th className="px-4 py-2.5 font-medium">Lugar · División</th>
                    <th className="px-4 py-2.5 font-medium text-right">Rollos</th>
                    <th className="px-4 py-2.5 font-medium">Estado</th>
                    <th className="px-4 py-2.5" />
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {list.map((b) => (
                    <tr key={b.id} className={cx(sel.has(b.id) && "bg-indigo-50/50")}>
                      <td className="px-4 py-2.5"><input type="checkbox" checked={sel.has(b.id)} onChange={() => toggle(b.id)} aria-label={`Seleccionar ${b.code}`} /></td>
                      <td className="px-4 py-2.5 font-mono font-bold text-slate-900">{b.code}</td>
                      <td className="px-4 py-2.5 text-slate-600">{b.location_code || "—"}{b.container_code ? ` · ${b.container_code}` : ""}</td>
                      <td className="px-4 py-2.5 text-right fab-tnum">{num(b.stored)}</td>
                      <td className="px-4 py-2.5">
                        {b.end_labeled_at
                          ? <Pill tone="emerald">Etiquetado {fmtDateTime(b.end_labeled_at)}{b.end_labeled_by_name ? ` · ${b.end_labeled_by_name}` : ""}</Pill>
                          : <Pill tone="amber">Por etiquetar</Pill>}
                      </td>
                      <td className="px-4 py-2.5">
                        <div className="flex justify-end gap-2">
                          <Button size="sm" variant="secondary" icon={Printer} disabled={busy || !b.stored} onClick={() => print([b])}>Imprimir</Button>
                          {onVerify
                            ? !b.end_labeled_at && (
                              <Button size="sm" icon={ScanLine} disabled={!b.stored} onClick={() => onVerify(b)}>
                                {b.relabel_audit_id ? "Continuar verificación" : "Verificar etiquetas"}
                              </Button>)
                            : b.end_labeled_at
                              ? <Button size="sm" variant="ghost" icon={RotateCcw} onClick={() => mark(b, false)}>Quitar</Button>
                              : <Button size="sm" icon={CheckCircle2} disabled={!b.stored} onClick={() => mark(b, true)}>Marcar etiquetado</Button>}
                        </div>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
      </Card>
    </div>
  );
}