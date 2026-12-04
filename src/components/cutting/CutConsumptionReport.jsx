// components/cutting/CutConsumptionReport.jsx
//
// REPORTE DE CONSUMOS (Excel). Botón "Descargar reporte" → tarjeta donde se
// elige el cliente y el periodo (día, semana o mes) → descarga un .xlsx con
// una fila por fecha · orden de corte · tela · talla, igual que el reporte
// manual "REPORTE DE CONSUMOS DE MATERIALES":
//
//   Fecha | Cliente | Estilo | PO | Color | Código de tela | Talla |
//   Cantidad de orden | Cortado | Balance | Yardas | YPU | Merma % | Merma yds
//
// De dónde sale cada dato:
//   • Fecha      = día en que el supervisor VERIFICÓ la marcada (completedAt,
//                  hora local de la planta). Sólo cuenta lo ya cortado.
//   • Cortado    = piezas de la talla en las marcadas verificadas ese día.
//                  En grupos son las piezas que le tocaron a ESA orden.
//   • Balance    = pedido de la talla − cortado acumulado hasta esa fecha
//                  (negativo = se cortó de más).
//   • Yardas     = (longitud de la marcada ÷ paneles del trazo) × piezas,
//                  convertido a yardas (ver LENGTH_UNIT).
//   • YPU        = yardas ÷ piezas cortadas.
//   • Merma %    = 100 − eficiencia de la marcada.
//   • Merma yds  = yardas × merma %.
//
import { useMemo, useState, useEffect } from "react";
import { FileSpreadsheet, X, Download } from "lucide-react";
import * as ExcelJS from "exceljs";

// La longitud de la marcada se captura en METROS en CutPlanning ("Longitud
// (m)"). Si en su planta la capturan en yardas, cambie esto a "yd".
const LENGTH_UNIT = "m";
const M_TO_YD = 1.0936132983;
const toYards = (v) => (LENGTH_UNIT === "m" ? v * M_TO_YD : v);

const num = (v) => Number(v) || 0;
const pad = (n) => String(n).padStart(2, "0");
const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
const fmtDate = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split("-");
  return d ? `${d}/${m}/${y}` : String(s);
};
// Día LOCAL (planta) de un ISO como "2026-12-03T02:10:00Z".
const localDay = (iso) => {
  if (!iso) return null;
  const d = new Date(iso);
  return isNaN(d.getTime()) ? String(iso).slice(0, 10) : ymd(d);
};

const SIZE_LABELS = {
  "130": "XXXS", "132": "XXS", "134": "XS", "136": "S", "138": "M",
  "140": "L", "142": "XL", "144": "XXL",
  "146": "XXXL", "148": "S-T", "150": "M-T", "152": "L-T", "154": "XL-T", "156": "2XL-T",
  "004": "I-XS", "006": "S", "008": "M", "010": "L",
};
const tallaText = (t) => {
  const s = String(t ?? "").trim();
  const lbl = SIZE_LABELS[s.toUpperCase()];
  return lbl ? `${s} ${lbl}` : s;
};

const MES = ["Enero", "Febrero", "Marzo", "Abril", "Mayo", "Junio", "Julio",
  "Agosto", "Septiembre", "Octubre", "Noviembre", "Diciembre"];

// Rango [desde, hasta] (YYYY-MM-DD, inclusivo) del periodo elegido.
// Semana = lunes a domingo de la fecha elegida.
const periodRange = (kind, day, month) => {
  if (kind === "month") {
    const [y, m] = month.split("-").map(Number);
    const last = new Date(y, m, 0).getDate();
    return { from: `${month}-01`, to: `${month}-${pad(last)}`, label: `${MES[m - 1]} ${y}` };
  }
  if (kind === "week") {
    const d = new Date(`${day}T00:00:00`);
    const dow = (d.getDay() + 6) % 7; // lunes = 0
    const mon = new Date(d); mon.setDate(d.getDate() - dow);
    const sun = new Date(mon); sun.setDate(mon.getDate() + 6);
    return { from: ymd(mon), to: ymd(sun), label: `Semana ${fmtDate(ymd(mon))} – ${fmtDate(ymd(sun))}` };
  }
  return { from: day, to: day, label: fmtDate(day) };
};

const styleOf = (co) => co.modelo_code || co.style_no || co.style_code || co.estilo || "";
const linePieces = (l) => (l?.pieces != null ? num(l.pieces) : num(l?.panels) * num(l?.perPanel));
const markerPanels = (m) =>
  (Array.isArray(m?.lines) ? m.lines : []).reduce((s, l) => s + num(l.panels), 0) || num(m?.panels);
// En una marcada de grupo, la longitud es del trazo completo (groupPanels).
const yieldPanels = (m) => num(m?.groupPanels) || markerPanels(m);

// Arma las filas del reporte para un cliente ("" = todos) y un rango.
export const buildConsumptionRows = (cutOrders, { client, from, to }) => {
  const rows = new Map(); // key → fila acumulada
  (cutOrders || []).forEach((co) => {
    if (co.status === "cancelled") return;
    if (client && String(co.customer_name || "").trim().toUpperCase() !== client.toUpperCase()) return;
    const pedido = new Map((Array.isArray(co.sizes) ? co.sizes : []).map((s) => [String(s.talla), num(s.quantity)]));
    const sizeOrder = new Map([...pedido.keys()].map((t, i) => [t, i]));

    // Eventos de corte (marcadas verificadas), en orden de fecha, para llevar
    // el acumulado por tela + talla y sacar el balance.
    const events = [];
    (Array.isArray(co.markers) ? co.markers : []).forEach((m) => {
      if (!m || !m.done) return;
      const day = localDay(m.completedAt);
      if (!day) return;
      const panels = yieldPanels(m);
      const lenPerPanel = panels > 0 ? num(m.longitud) / panels : 0;
      const eff = m.efficiency === "" || m.efficiency == null ? null : num(m.efficiency);
      const fabricCode = (m.fabricCode || co.fabric_code || "").toString().trim();
      (Array.isArray(m.lines) ? m.lines : []).forEach((l) => {
        const pcs = linePieces(l);
        if (pcs <= 0) return;
        events.push({ day, talla: String(l.talla), fabricCode, pcs, yards: toYards(lenPerPanel * pcs), eff });
      });
    });
    events.sort((a, b) => a.day.localeCompare(b.day));

    const cum = new Map(); // tela|talla → cortado acumulado
    events.forEach((e) => {
      const ck = `${e.fabricCode}|${e.talla}`;
      cum.set(ck, (cum.get(ck) || 0) + e.pcs);
      if (e.day < from || e.day > to) return;
      const key = `${e.day}|${co.id}|${ck}`;
      const r = rows.get(key) || {
        day: e.day,
        client: co.customer_name || "",
        style: styleOf(co),
        po: co.customer_po || "",
        color: co.color || "",
        fabricCode: e.fabricCode,
        talla: e.talla,
        sizeIdx: sizeOrder.has(e.talla) ? sizeOrder.get(e.talla) : 999,
        cutNo: `CORTE-${String(co.id).padStart(4, "0")}`,
        workOrder: co.work_order_no || "",
        orderQty: pedido.get(e.talla) || 0,
        cut: 0, yards: 0, mermaYds: 0, effYards: 0,
      };
      r.cut += e.pcs;
      r.yards += e.yards;
      if (e.eff != null) {
        r.mermaYds += e.yards * Math.max(0, 100 - e.eff) / 100;
        r.effYards += e.yards; // yardas con eficiencia conocida
      }
      r.balance = r.orderQty - cum.get(ck); // acumulado al cierre de ese día
      rows.set(key, r);
    });
  });

  return [...rows.values()]
    .map((r) => ({
      ...r,
      ypu: r.cut > 0 ? r.yards / r.cut : 0,
      // Merma % ponderada por yardas (varias marcadas el mismo día).
      mermaPct: r.effYards > 0 ? r.mermaYds / r.effYards : null,
      mermaYds: r.effYards > 0 ? r.mermaYds : null,
    }))
    .sort((a, b) =>
      a.day.localeCompare(b.day) || a.client.localeCompare(b.client) || a.style.localeCompare(b.style) ||
      String(a.po).localeCompare(String(b.po)) || a.color.localeCompare(b.color) ||
      a.cutNo.localeCompare(b.cutNo) || a.fabricCode.localeCompare(b.fabricCode) || a.sizeIdx - b.sizeIdx);
};

// ---- Excel -----------------------------------------------------------------
const COLS = [
  { h: "Fecha", w: 12 },
  { h: "Cliente", w: 16 },
  { h: "Estilo", w: 14 },
  { h: "PO", w: 14 },
  { h: "Color", w: 9 },
  { h: "Código de tela", w: 15 },
  { h: "Talla", w: 10 },
  { h: "Cantidad de orden", w: 11, fmt: "#,##0" },
  { h: "Cortado", w: 10, fmt: "#,##0" },
  { h: "Balance", w: 10, fmt: "#,##0;[Red]-#,##0" },
  { h: "Yardas", w: 11, fmt: "#,##0.00" },
  { h: "YPU", w: 9, fmt: "0.000" },
  { h: "Merma %", w: 9, fmt: "0.00%" },
  { h: "Merma yds", w: 11, fmt: "#,##0.00" },
  { h: "Orden de corte", w: 13 },
  { h: "Work order", w: 22 },
];
const THIN = { style: "thin", color: { argb: "FFD1D5DB" } };
const BORDER = { top: THIN, left: THIN, bottom: THIN, right: THIN };

const writeWorkbook = async (rows, { clientLabel, periodLabel, from, to }) => {
  const wb = new ExcelJS.Workbook();
  wb.creator = "LineOps";
  wb.created = new Date();
  const ws = wb.addWorksheet("Consumos");
  COLS.forEach((c, i) => (ws.getColumn(i + 1).width = c.w));

  ws.mergeCells(1, 1, 1, COLS.length);
  ws.getCell(1, 1).value = "REPORTE DE CONSUMOS DE MATERIALES";
  ws.getCell(1, 1).font = { bold: true, size: 14 };
  ws.mergeCells(2, 1, 2, COLS.length);
  ws.getCell(2, 1).value = `Cliente: ${clientLabel}   ·   Periodo: ${periodLabel}   ·   Generado: ${fmtDate(ymd(new Date()))}`;
  ws.getCell(2, 1).font = { color: { argb: "FF6B7280" } };

  const H = 4;
  const head = ws.getRow(H);
  COLS.forEach((c, i) => {
    const cell = head.getCell(i + 1);
    cell.value = c.h;
    cell.font = { bold: true, color: { argb: "FFFFFFFF" } };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FF1F2937" } };
    cell.alignment = { horizontal: "center", vertical: "middle", wrapText: true };
    cell.border = BORDER;
  });
  head.height = 30;

  rows.forEach((r, i) => {
    const row = ws.getRow(H + 1 + i);
    const vals = [
      // Date.UTC: ExcelJS guarda la fecha en UTC; con hora local saldría corrida.
      new Date(Date.UTC(...r.day.split("-").map((v, k) => Number(v) - (k === 1 ? 1 : 0)))), r.client, r.style, r.po, r.color, r.fabricCode, tallaText(r.talla),
      r.orderQty, r.cut, r.balance, r.yards, r.ypu, r.mermaPct, r.mermaYds, r.cutNo, r.workOrder,
    ];
    vals.forEach((v, c) => {
      const cell = row.getCell(c + 1);
      cell.value = v == null ? null : v;
      cell.border = BORDER;
      if (c === 0) cell.numFmt = "dd/mm/yyyy";
      else if (COLS[c].fmt) cell.numFmt = COLS[c].fmt;
    });
  });

  // Totales: piezas y yardas se suman; YPU y merma % se recalculan ponderados.
  const last = H + rows.length;
  const T = last + 1;
  const tr = ws.getRow(T);
  const col = (i) => ws.getColumn(i).letter;
  tr.getCell(1).value = "TOTAL";
  tr.getCell(9).value = { formula: `SUM(${col(9)}${H + 1}:${col(9)}${last})` };
  tr.getCell(11).value = { formula: `SUM(${col(11)}${H + 1}:${col(11)}${last})` };
  tr.getCell(12).value = { formula: `IF(${col(9)}${T}>0,${col(11)}${T}/${col(9)}${T},0)` };
  tr.getCell(14).value = { formula: `SUM(${col(14)}${H + 1}:${col(14)}${last})` };
  tr.getCell(13).value = { formula: `IF(${col(11)}${T}>0,${col(14)}${T}/${col(11)}${T},0)` };
  for (let c = 1; c <= COLS.length; c++) {
    const cell = tr.getCell(c);
    cell.font = { bold: true };
    cell.fill = { type: "pattern", pattern: "solid", fgColor: { argb: "FFFEF3C7" } };
    cell.border = BORDER;
    if (COLS[c - 1].fmt) cell.numFmt = COLS[c - 1].fmt;
  }

  ws.autoFilter = { from: { row: H, column: 1 }, to: { row: last, column: COLS.length } };
  ws.views = [{ state: "frozen", ySplit: H }];
  ws.pageSetup = { orientation: "landscape", fitToPage: true, fitToWidth: 1, fitToHeight: 0 };

  const buf = await wb.xlsx.writeBuffer();
  const blob = new Blob([buf], { type: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  const safe = (s) => String(s).replace(/[^\w-]+/g, "_").replace(/_+/g, "_");
  a.href = url;
  a.download = `consumos_${safe(clientLabel)}_${from}${to !== from ? `_${to}` : ""}.xlsx`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
};

// ---- UI --------------------------------------------------------------------
const KINDS = [
  { id: "day", label: "Día" },
  { id: "week", label: "Semana" },
  { id: "month", label: "Mes" },
];

export default function CutConsumptionReport({ cutOrders }) {
  const [open, setOpen] = useState(false);
  const today = ymd(new Date());
  const [client, setClient] = useState("");
  const [kind, setKind] = useState("day");
  const [day, setDay] = useState(today);
  const [month, setMonth] = useState(today.slice(0, 7));
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");

  const clients = useMemo(
    () => [...new Set((cutOrders || []).map((co) => String(co.customer_name || "").trim()).filter(Boolean))]
      .sort((a, b) => a.localeCompare(b)),
    [cutOrders]
  );

  const range = useMemo(() => periodRange(kind, day || today, month || today.slice(0, 7)), [kind, day, month, today]);
  const rows = useMemo(
    () => (open ? buildConsumptionRows(cutOrders, { client, from: range.from, to: range.to }) : []),
    [open, cutOrders, client, range]
  );
  const totals = useMemo(() => rows.reduce(
    (a, r) => ({ cut: a.cut + r.cut, yards: a.yards + r.yards, merma: a.merma + (r.mermaYds || 0) }),
    { cut: 0, yards: 0, merma: 0 }
  ), [rows]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e) => e.key === "Escape" && setOpen(false);
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open]);

  const download = async () => {
    setError("");
    if (!rows.length) return setError("No hay corte verificado en ese periodo.");
    setBusy(true);
    try {
      await writeWorkbook(rows, {
        clientLabel: client || "Todos los clientes",
        periodLabel: range.label,
        from: range.from,
        to: range.to,
      });
      setOpen(false);
    } catch (err) {
      setError(`No se pudo generar el Excel: ${err.message}`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <>
      <button
        onClick={() => { setError(""); setOpen(true); }}
        className="inline-flex items-center gap-1.5 text-sm text-white bg-emerald-700 hover:bg-emerald-800 px-3 py-1.5 rounded-lg"
      >
        <Download className="w-4 h-4" /> Reporte de consumos
      </button>

      {open && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/40 p-4" onClick={() => setOpen(false)}>
          <div
            role="dialog"
            aria-modal="true"
            className="w-full max-w-md rounded-2xl bg-white shadow-xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center gap-2 px-5 py-4 border-b">
              <FileSpreadsheet className="w-5 h-5 text-emerald-700" />
              <h3 className="font-semibold text-gray-900">Reporte de consumos</h3>
              <button onClick={() => setOpen(false)} aria-label="Cerrar" className="ml-auto p-1.5 rounded-lg text-gray-400 hover:bg-gray-100 hover:text-gray-700">
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <label className="block">
                <span className="block text-xs font-medium text-gray-600 mb-1">Cliente</span>
                <select
                  value={client}
                  onChange={(e) => setClient(e.target.value)}
                  className="w-full rounded-lg border border-gray-200 bg-white px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-gray-900/10"
                >
                  <option value="">Todos los clientes</option>
                  {clients.map((c) => <option key={c} value={c}>{c}</option>)}
                </select>
              </label>

              <div>
                <span className="block text-xs font-medium text-gray-600 mb-1">Periodo</span>
                <div className="grid grid-cols-3 rounded-lg bg-gray-100 p-1">
                  {KINDS.map((k) => (
                    <button
                      key={k.id}
                      onClick={() => setKind(k.id)}
                      className={`py-1.5 text-sm rounded-md transition ${kind === k.id ? "bg-white text-gray-900 font-semibold shadow-sm" : "text-gray-500 hover:text-gray-800"}`}
                    >
                      {k.label}
                    </button>
                  ))}
                </div>
              </div>

              <label className="block">
                <span className="block text-xs font-medium text-gray-600 mb-1">
                  {kind === "month" ? "Mes" : kind === "week" ? "Cualquier día de la semana" : "Día"}
                </span>
                {kind === "month" ? (
                  <input type="month" value={month} max={today.slice(0, 7)} onChange={(e) => setMonth(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-gray-900/10" />
                ) : (
                  <input type="date" value={day} max={today} onChange={(e) => setDay(e.target.value)}
                    className="w-full rounded-lg border border-gray-200 px-3 py-2 text-sm outline-none focus:ring-2 focus:ring-gray-900/10" />
                )}
                <span className="block text-[11px] text-gray-500 mt-1">{range.label}</span>
              </label>

              <div className="rounded-lg border border-gray-200 bg-gray-50 px-3 py-2 text-xs text-gray-600">
                {rows.length === 0 ? (
                  <span className="text-amber-700">Sin corte verificado en este periodo.</span>
                ) : (
                  <>
                    <span className="font-semibold text-gray-900">{rows.length.toLocaleString()}</span> filas ·{" "}
                    {Math.round(totals.cut).toLocaleString()} pzas cortadas ·{" "}
                    {totals.yards.toLocaleString(undefined, { maximumFractionDigits: 1 })} yds ·{" "}
                    merma {totals.merma.toLocaleString(undefined, { maximumFractionDigits: 1 })} yds
                  </>
                )}
                <span className="block mt-1 text-[11px] text-gray-400">
                  Sólo marcadas verificadas, por la fecha en que se verificaron.
                </span>
              </div>

              {error && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{error}</div>}
            </div>

            <div className="flex gap-2 px-5 pb-5">
              <button onClick={() => setOpen(false)} className="flex-1 rounded-lg border border-gray-200 px-3 py-2 text-sm text-gray-600 hover:bg-gray-50">
                Cancelar
              </button>
              <button
                onClick={download}
                disabled={busy || rows.length === 0}
                className="flex-[2] inline-flex items-center justify-center gap-1.5 rounded-lg bg-emerald-700 px-3 py-2 text-sm font-medium text-white hover:bg-emerald-800 disabled:opacity-40"
              >
                <Download className="w-4 h-4" /> {busy ? "Generando…" : "Descargar Excel"}
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
}