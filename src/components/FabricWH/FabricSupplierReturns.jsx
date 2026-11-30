// components/FabricWH/FabricSupplierReturns.jsx
// Almacén de Tela — Devoluciones a proveedor.
//   Escanear       Scan each roll that goes back → review (supplier to return
//                  to, reason, reference) → confirm. A return note DEV-00012 is
//                  created and its Excel can be downloaded right away.
//                  PDA: one column, the review button fixed at the bottom.
//   Más de N días / Rechazados / Todo el inventario
//                  The same review, starting from rolls selected in a table.
//   Devoluciones   Return notes, each with its Excel; and every returned roll.
// Excel: SheetJS (the «xlsx» package already used to read packing lists); if
// it is missing, a CSV is downloaded instead.
import { useState, useEffect, useCallback, useMemo, Fragment } from "react";
import {
  Undo2, RefreshCw, Clock, ThumbsDown, Boxes, History, ScanLine, X, FileSpreadsheet,
  AlertTriangle, CheckCircle2, ClipboardList, ChevronRight,
} from "lucide-react";
import {
  api, post, num, cx, beep, Card, Button, PageHeader, SegTabs, SearchInput, RollTable, ActionBar, ScanBox,
  StatusBadge, Pill, DaysCell, EmptyState, Modal, Field, Banner, inputCls, locationText, boxSortKey,
  useSelection, useToast, useConfirm, fmtDateTime, downloadCsv, notifyChange,
} from "./fabricShared";

const REASONS = [
  { key: "aged", label: "Más de 30 días en inventario" },
  { key: "rejected", label: "Rechazado en inspección" },
  { key: "wrong", label: "Surtido equivocado" },
  { key: "damage", label: "Daño en transporte" },
  { key: "other", label: "Otro" },
];
const SCAN_KEY = "fabricReturnScan";   // scanned rolls survive a PDA reload
const sumYards = (rows) => rows.reduce((s, r) => s + (Number(r.yards) || 0), 0);
const sumMeters = (rows) => rows.reduce((s, r) => s + (Number(r.meters) || 0), 0);
const supplierOf = (r) => r.supplier || r.supplier_code || "Sin proveedor";
// «Skytex Mexico S.A. de C.V.» and «Skytex» are the same supplier.
const canon = (s) => {
  const k = String(s ?? "").toLowerCase().replace(/[^a-z0-9]/g, "");
  if (k.includes("skytex")) return "skytex";
  if (k.includes("sabrina")) return "sabrina";
  if (k === "ray" || k.startsWith("rayfabric")) return "ray";
  return k;
};

// --- Excel of a return note ----------------------------------------------------
const XLS_COLS = [
  { label: "#", get: (r, i) => i + 1 },
  { label: "Rollo", get: (r) => r.roll_no },
  { label: "PO", get: (r) => r.po_number },
  { label: "Proveedor del rollo", get: (r) => r.supplier },
  { label: "Código proveedor", get: (r) => r.supplier_code },
  { label: "Código de tela", get: (r) => r.fabric_item_number },
  { label: "Tela", get: (r) => r.fabric_name },
  { label: "Color", get: (r) => r.color },
  { label: "Lote", get: (r) => r.lot },
  { label: "Ancho", get: (r) => [r.width, r.width_unit].filter(Boolean).join(" ") },
  { label: "Peso", get: (r) => [r.weight, r.weight_unit].filter(Boolean).join(" ") },
  { label: "Yardas", get: (r) => (r.yards == null ? null : Number(r.yards)) },
  { label: "Metros", get: (r) => (r.meters == null ? null : Number(r.meters)) },
  { label: "Contenedor", get: (r) => r.box_code },
  { label: "Lugar", get: (r) => r.location_code },
  { label: "Días en inventario", get: (r) => r.days_in_stock },
  { label: "Recibido", get: (r) => (r.received_at ? fmtDateTime(r.received_at) : "") },
];

// One sheet: header block (number, supplier, date…) + the rolls + totals.
function returnSheetRows(head, rolls) {
  const r2 = (v) => Math.round(v * 100) / 100;
  const info = [
    ["Devolución a proveedor"],
    [],
    ["No. de devolución", head.return_no || "Borrador (sin confirmar)"],
    ["Proveedor", head.supplier || ""],
    ["Fecha", fmtDateTime(head.created_at || new Date().toISOString())],
    ["Registró", head.user_name || ""],
    ["Motivo", head.reason || ""],
    ["Referencia", head.reference || ""],
    ["Rollos", rolls.length],
    ["Yardas", r2(sumYards(rolls))],
    ["Metros", r2(sumMeters(rolls))],
    [],
  ];
  const table = [XLS_COLS.map((c) => c.label), ...rolls.map((r, i) => XLS_COLS.map((c) => c.get(r, i) ?? ""))];
  const total = XLS_COLS.map((c) => (c.label === "Rollo" ? "Total" : c.label === "Yardas" ? r2(sumYards(rolls)) : c.label === "Metros" ? r2(sumMeters(rolls)) : ""));
  return [...info, ...table, total];
}
const sheetCols = () => {
  const cols = XLS_COLS.map((c) => ({ wch: c.label === "#" ? 5 : c.label === "Tela" ? 28 : c.label === "Recibido" ? 18 : 15 }));
  cols[0] = { wch: 18 };
  return cols;
};

// notes: [{ head, rolls }] → one .xlsx, one sheet per return note (DEV-00001, DEV-00002…).
async function downloadReturnsExcel(notes, fileName) {
  try {
    const XLSX = await import("xlsx");
    const wb = XLSX.utils.book_new();
    for (const { head, rolls } of notes) {
      const ws = XLSX.utils.aoa_to_sheet(returnSheetRows(head, rolls));
      ws["!cols"] = sheetCols();
      XLSX.utils.book_append_sheet(wb, ws, (head.return_no || "Borrador").slice(0, 31));
    }
    XLSX.writeFile(wb, `${fileName}.xlsx`);
  } catch {
    const all = notes.flatMap(({ head, rolls }) => rolls.map((r) => ({ ...r, _no: head.return_no || "Borrador", _sup: head.supplier })));
    downloadCsv(`${fileName}.csv`, [{ label: "No. de devolución", key: "_no" }, { label: "Devuelto a", key: "_sup" },
      ...XLS_COLS.map((c) => ({ label: c.label, get: (r) => c.get(r, all.indexOf(r)) ?? "" }))], all);
  }
}
function downloadReturnExcel(head, rolls) {
  const name = `devolucion-${head.return_no || "borrador"}-${String(head.supplier || "proveedor").replace(/[^\w-]+/g, "_")}`;
  return downloadReturnsExcel([{ head, rolls }], name);
}

// --- Page ----------------------------------------------------------------------
export default function FabricSupplierReturns() {
  const toast = useToast();
  const [view, setView] = useState("scan");
  const [rolls, setRolls] = useState([]);
  const [returned, setReturned] = useState([]);
  const [notes, setNotes] = useState([]);
  const [aging, setAging] = useState(30);
  const [loading, setLoading] = useState(true);
  const [q, setQ] = useState("");
  const [review, setReview] = useState(null);     // { rolls, from: "scan" | "table" }
  const [done, setDone] = useState(null);         // { return, rolls } after confirming
  const [noteSel, setNoteSel] = useState(() => new Set());   // notes ticked for one Excel
  const [noteOpen, setNoteOpen] = useState(null);            // note expanded
  const [noteRolls, setNoteRolls] = useState({});            // id → rolls (cache)
  const [dl, setDl] = useState(null);                        // id being downloaded, or "many"
  const { sel, toggle, setAll, clear } = useSelection();
  const [scanned, setScanned] = useState(() => { try { return JSON.parse(sessionStorage.getItem(SCAN_KEY) || "[]"); } catch { return []; } });
  useEffect(() => { try { sessionStorage.setItem(SCAN_KEY, JSON.stringify(scanned)); } catch { /* ignore */ } }, [scanned]);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const [a, b, c] = await Promise.all([
        api("/rolls?status=in_stock,at_inspection"),
        api("/rolls?status=returned&limit=1000"),
        api("/returns").catch(() => ({ returns: [] })),
      ]);
      setRolls(a.rolls || []);
      setAging(a.agingDays || 30);
      setReturned(b.rolls || []);
      setNotes(c.returns || []);
    } catch (e) { toast({ kind: "err", text: e.message }); }
    finally { setLoading(false); }
  }, [toast]);
  useEffect(() => { load(); }, [load]);

  const isAged = useCallback((r) => r.status === "in_stock" && (r.days_in_stock ?? 0) >= aging, [aging]);
  const aged = rolls.filter(isAged);
  const rejected = rolls.filter((r) => r.inspection_result === "rejected");
  const base = view === "aged" ? aged : view === "rejected" ? rejected : view === "history" ? returned : rolls;

  const shown = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return base;
    return base.filter((r) => [r.roll_no, r.po_number, r.supplier, r.supplier_code, r.fabric_name, r.color, r.lot, r.customer, r.out_reference, r.out_reason, r.returned_to, r.box_code, r.location_code]
      .some((v) => String(v ?? "").toLowerCase().includes(t)));
  }, [base, q]);

  const pickView = (v) => { setView(v); clear(); setQ(""); };
  const chosen = rolls.filter((r) => sel.has(r.id));

  const finished = (d, from) => {
    setReview(null);
    setDone({ return: d.return, rolls: d.rolls || [], skipped: d.skipped });
    if (from === "scan") setScanned([]); else clear();
    notifyChange();
    load();
  };

  const rollsOf = async (n) => {
    if (n.legacy) return legacy;
    if (noteRolls[n.id]) return noteRolls[n.id];
    const d = await api(`/returns/${n.id}`);
    const v = { head: d.return, rolls: d.rolls || [] };
    setNoteRolls((p) => ({ ...p, [n.id]: v }));
    return v;
  };
  const openNote = async (n) => {
    setDl(n.id);
    try { const v = await rollsOf(n); await downloadReturnExcel(v.head, v.rolls); }
    catch (e) { toast({ kind: "err", text: e.message }); }
    finally { setDl(null); }
  };
  const downloadSelected = async () => {
    const picked = allNotes.filter((n) => noteSel.has(n.id));
    if (!picked.length) return;
    setDl("many");
    try {
      const all = [];
      for (const n of picked) all.push(await rollsOf(n));
      const nums = picked.map((n) => n.return_no);
      await downloadReturnsExcel(all, picked.length === 1 ? `devolucion-${nums[0]}` : `devoluciones-${nums[nums.length - 1]}_a_${nums[0]}`);
    } catch (e) { toast({ kind: "err", text: e.message }); }
    finally { setDl(null); }
  };
  const toggleNote = async (n) => {
    if (noteOpen === n.id) return setNoteOpen(null);
    setNoteOpen(n.id);
    try { await rollsOf(n); } catch (e) { toast({ kind: "err", text: e.message }); }
  };
  // Rolls returned before return notes existed: one extra row, «Anteriores».
  const legacy = useMemo(() => {
    const rows = returned.filter((r) => !r.return_id);
    if (!rows.length) return null;
    const head = { id: "legacy", return_no: "Anteriores", supplier: "Varios", reason: "Devueltos antes de las notas DEV", reference: null,
      rolls: rows.length, yards: sumYards(rows), created_at: rows.reduce((m, r) => (String(r.out_at) > String(m) ? r.out_at : m), "") || null, legacy: true };
    return { head, rolls: rows };
  }, [returned]);
  const allNotes = useMemo(() => (legacy ? [...notes, legacy.head] : notes), [notes, legacy]);
  const shownNotes = useMemo(() => {
    const t = q.trim().toLowerCase();
    if (!t) return allNotes;
    // A note matches by its own data or by any of its rolls (roll number, PO).
    return allNotes.filter((n) => [n.return_no, n.supplier, n.reason, n.reference, n.user_name].some((v) => String(v ?? "").toLowerCase().includes(t))
      || returned.some((r) => (n.legacy ? !r.return_id : String(r.return_id) === String(n.id))
        && [r.roll_no, r.po_number].some((v) => String(v ?? "").toLowerCase().includes(t))));
  }, [allNotes, returned, q]);

  const candidateCols = [
    { key: "box_code", label: "Contenedor", sortValue: boxSortKey, render: (r) => <span className="font-medium text-slate-900">{locationText(r)}</span> },
    { key: "roll_no", label: "Rollo", mono: true },
    { key: "supplier", label: "Proveedor" },
    { key: "po_number", label: "PO" },
    { key: "fabric_name", label: "Tela", render: (r) => <span>{r.fabric_name || "—"} <span className="text-slate-400">· {r.color || "—"}</span></span> },
    { key: "lot", label: "Lote" },
    { key: "yards", label: "Yardas", align: "right", render: (r) => num(r.yards, 1) },
    { key: "days_in_stock", label: "Días", align: "right", render: (r) => <DaysCell days={r.days_in_stock} limit={aging} /> },
    {
      key: "status", label: "Estado", sortable: false,
      render: (r) => <span className="inline-flex gap-1"><StatusBadge status={r.status} />{r.inspection_result === "rejected" && <Pill tone="red">Rechazado</Pill>}</span>,
    },
  ];
  const emptyFor = {
    aged: <EmptyState icon={Clock} title={`Ningún rollo pasa de ${aging} días`} text="El inventario está rotando." />,
    rejected: <EmptyState icon={ThumbsDown} title="No hay rollos rechazados" text="Los rollos que inspección rechace aparecerán aquí." />,
    all: <EmptyState icon={Boxes} title="El inventario está vacío" />,
    history: <EmptyState icon={History} title="Aún no se ha devuelto ningún rollo" />,
  };

  return (
    <div className="space-y-4 lg:space-y-6">
      <PageHeader
        title="Devoluciones a proveedor"
        subtitle="Escanee los rollos que regresan, revíselos, elija el proveedor y descargue el Excel de la devolución."
        actions={<Button variant="secondary" icon={RefreshCw} loading={loading} onClick={load}>Actualizar</Button>}
      />

      <div className="overflow-x-auto no-scrollbar -mx-1 px-1">
        <SegTabs
          value={view}
          onChange={pickView}
          tabs={[
            { key: "scan", label: "Escanear", icon: ScanLine, count: scanned.length || undefined },
            { key: "aged", label: `Más de ${aging} días`, icon: Clock, count: aged.length },
            { key: "rejected", label: "Rechazados", icon: ThumbsDown, count: rejected.length },
            { key: "all", label: "Todo el inventario", icon: Boxes, count: rolls.length },
            { key: "history", label: "Devoluciones", icon: History, count: allNotes.length },
          ]}
        />
      </div>

      {view === "scan" && (
        <ScanReturn scanned={scanned} setScanned={setScanned} aging={aging} onReview={() => setReview({ rolls: scanned, from: "scan" })} />
      )}

      {(view === "aged" || view === "rejected" || view === "all") && (
        <Card className="overflow-hidden">
          <div className="px-5 py-3.5 border-b border-slate-100 flex flex-wrap items-center gap-3">
            <SearchInput value={q} onChange={setQ} placeholder="Rollo, PO, proveedor…" className="flex-1 min-w-[220px]" />
          </div>
          <RollTable
            rows={shown}
            columns={candidateCols}
            selected={sel}
            onToggle={toggle}
            onToggleAll={(on, ids) => setAll(ids, on)}
            loading={loading}
            rowClass={(r) => (isAged(r) ? "bg-red-50/40" : "")}
            defaultSort={{ key: "days_in_stock", dir: "desc" }}
            empty={emptyFor[view]}
            key={view}
          />
        </Card>
      )}

      {view === "history" && (
        <div className="space-y-4">
          <Card className="overflow-hidden">
            <div className="px-5 py-3 border-b border-slate-100 flex flex-wrap items-center gap-3">
              <span className="font-semibold text-slate-800">Notas de devolución</span>
              <span className="text-sm text-slate-500">{notes.length}</span>
              <SearchInput value={q} onChange={setQ} placeholder="DEV-00001, proveedor, rollo…" className="flex-1 min-w-[200px]" />
              {noteSel.size > 0 && (
                <Button icon={FileSpreadsheet} loading={dl === "many"} onClick={downloadSelected}>
                  Descargar {noteSel.size} en un Excel
                </Button>
              )}
            </div>
            {!shownNotes.length ? (
              <EmptyState icon={ClipboardList} title={q ? "Ninguna nota coincide" : "Aún no hay notas de devolución"}
                text={q ? undefined : "Cada devolución confirmada en el PDA crea aquí su nota (DEV-00001…) con su Excel."} />
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full text-sm">
                  <thead className="bg-slate-50 text-slate-500 text-xs">
                    <tr>
                      <th className="w-10 px-3 py-2">
                        <input type="checkbox" aria-label="Seleccionar todas" className="rounded border-slate-300 text-indigo-600"
                          checked={shownNotes.length > 0 && shownNotes.every((n) => noteSel.has(n.id))}
                          onChange={(e) => setNoteSel(e.target.checked ? new Set(shownNotes.map((n) => n.id)) : new Set())} />
                      </th>
                      <th className="text-left font-medium px-3 py-2">No. devolución</th>
                      <th className="text-left font-medium px-3 py-2">Fecha</th>
                      <th className="text-left font-medium px-3 py-2">Devuelto a</th>
                      <th className="text-right font-medium px-3 py-2">Rollos</th>
                      <th className="text-right font-medium px-3 py-2">Yardas</th>
                      <th className="text-left font-medium px-3 py-2">Motivo</th>
                      <th className="text-left font-medium px-3 py-2">Referencia</th>
                      <th className="text-left font-medium px-3 py-2">Registró</th>
                      <th className="text-right font-medium px-3 py-2">Excel</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {shownNotes.map((n) => {
                      const isOpen = noteOpen === n.id;
                      const nr = n.legacy ? legacy : noteRolls[n.id];
                      return (
                        <Fragment key={n.id}>
                          <tr className={cx("hover:bg-slate-50", isOpen && "bg-slate-50")}>
                            <td className="px-3 py-2.5">
                              <input type="checkbox" aria-label={`Seleccionar ${n.return_no}`} className="rounded border-slate-300 text-indigo-600"
                                checked={noteSel.has(n.id)}
                                onChange={() => setNoteSel((p) => { const x = new Set(p); x.has(n.id) ? x.delete(n.id) : x.add(n.id); return x; })} />
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap">
                              <button onClick={() => toggleNote(n)} aria-expanded={isOpen} title="Ver los rollos"
                                className={cx("inline-flex items-center gap-1.5 font-semibold text-slate-900 hover:text-indigo-700", !n.legacy && "font-mono")}>
                                <ChevronRight className={cx("w-4 h-4 text-slate-400 transition-transform", isOpen && "rotate-90")} />{n.return_no}
                              </button>
                            </td>
                            <td className="px-3 py-2.5 whitespace-nowrap text-slate-600">{n.legacy ? "—" : fmtDateTime(n.created_at)}</td>
                            <td className="px-3 py-2.5 font-medium text-slate-800">{n.supplier}</td>
                            <td className="px-3 py-2.5 text-right fab-tnum">{num(n.rolls)}</td>
                            <td className="px-3 py-2.5 text-right fab-tnum">{num(n.yards, 1)}</td>
                            <td className="px-3 py-2.5 text-slate-600 max-w-[220px] truncate" title={n.reason}>{n.reason}</td>
                            <td className="px-3 py-2.5 text-slate-600 font-mono">{n.reference || "—"}</td>
                            <td className="px-3 py-2.5 text-slate-600">{n.user_name || "—"}</td>
                            <td className="px-3 py-2.5 text-right">
                              <Button size="sm" icon={FileSpreadsheet} loading={dl === n.id} onClick={() => openNote(n)}>Descargar</Button>
                            </td>
                          </tr>
                          {isOpen && (
                            <tr>
                              <td colSpan={10} className="bg-slate-50/60 px-5 py-3">
                                {!nr ? <div className="text-sm text-slate-500">Cargando…</div> : (
                                  <div className="rounded-xl ring-1 ring-slate-200 bg-white max-h-72 overflow-auto">
                                    <table className="w-full text-xs">
                                      <thead className="bg-slate-50 text-slate-500 sticky top-0">
                                        <tr>{["#", "Rollo", "PO", "Proveedor", "Tela · color", "Lote", "Yardas", "Contenedor", ...(n.legacy ? ["Fecha"] : [])].map((h) => <th key={h} className="text-left font-medium px-3 py-1.5">{h}</th>)}</tr>
                                      </thead>
                                      <tbody className="divide-y divide-slate-100">
                                        {nr.rolls.map((r, i) => (
                                          <tr key={r.id}>
                                            <td className="px-3 py-1.5 text-slate-400">{i + 1}</td>
                                            <td className="px-3 py-1.5 font-mono font-semibold">{r.roll_no}</td>
                                            <td className="px-3 py-1.5">{r.po_number || "—"}</td>
                                            <td className="px-3 py-1.5">{r.supplier || r.supplier_code || "—"}</td>
                                            <td className="px-3 py-1.5">{r.fabric_name || "—"} <span className="text-slate-400">· {r.color || "—"}</span></td>
                                            <td className="px-3 py-1.5">{r.lot || "—"}</td>
                                            <td className="px-3 py-1.5 fab-tnum">{num(r.yards, 1)}</td>
                                            <td className="px-3 py-1.5">{locationText(r)}</td>
                                            {n.legacy && <td className="px-3 py-1.5 whitespace-nowrap">{fmtDateTime(r.out_at)}</td>}
                                          </tr>
                                        ))}
                                      </tbody>
                                    </table>
                                  </div>
                                )}
                              </td>
                            </tr>
                          )}
                        </Fragment>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      )}

      {view !== "scan" && view !== "history" && (
        <ActionBar count={sel.size} summary={`${num(sumYards(chosen), 1)} yd`} onClear={clear}>
          <Button variant="danger" icon={Undo2} onClick={() => setReview({ rolls: chosen, from: "table" })}>Revisar devolución</Button>
        </ActionBar>
      )}

      {review && (
        <ReviewModal
          rolls={review.rolls}
          aging={aging}
          defaultReason={view === "rejected" ? "rejected" : "aged"}
          onRemove={(ids) => {
            const drop = new Set(ids.map(String));
            setReview((r) => ({ ...r, rolls: r.rolls.filter((x) => !drop.has(String(x.id))) }));
            if (review.from === "scan") setScanned((list) => list.filter((x) => !drop.has(String(x.id))));
            else setAll(ids, false);
          }}
          onClose={() => setReview(null)}
          onDone={(d) => finished(d, review.from)}
        />
      )}

      {done && (
        <Modal open onClose={() => setDone(null)} title="Devolución registrada" size="md"
          footer={<>
            <Button variant="secondary" onClick={() => setDone(null)}>Cerrar</Button>
            <Button icon={FileSpreadsheet} onClick={() => downloadReturnExcel(done.return, done.rolls)}>Descargar Excel</Button>
          </>}>
          <div className="space-y-3">
            <div className="flex items-start gap-3 rounded-xl bg-emerald-50 ring-1 ring-emerald-200 p-3">
              <CheckCircle2 className="w-5 h-5 text-emerald-600 shrink-0 mt-0.5" />
              <div className="text-sm text-emerald-900">
                <div className="font-semibold"><span className="font-mono">{done.return.return_no}</span> · {num(done.rolls.length)} rollo(s) a {done.return.supplier}</div>
                <div>{num(sumYards(done.rolls), 1)} yd · {done.return.reason}</div>
              </div>
            </div>
            {done.skipped > 0 && <Banner kind="warn">{done.skipped} rollo(s) ya no estaban disponibles y no se incluyeron.</Banner>}
            <p className="text-sm text-slate-600">Los rollos salieron del inventario. El Excel también se puede descargar después en «Devoluciones».</p>
          </div>
        </Modal>
      )}
    </div>
  );
}

// --- Escanear --------------------------------------------------------------------
function ScanReturn({ scanned, setScanned, aging, onReview }) {
  const confirm = useConfirm();
  const [msg, setMsg] = useState(null);
  const say = (kind, text) => { beep(kind); setMsg({ kind, text }); };
  const yards = sumYards(scanned);
  const suppliers = new Set(scanned.map((r) => canon(supplierOf(r)))).size;

  const onScan = async (raw) => {
    try {
      const d = await post("/returns/scan", { raw });
      const r = d.roll;
      if (scanned.some((x) => String(x.id) === String(r.id))) { say("dup", `${r.roll_no} ya estaba escaneado`); return; }
      setScanned((list) => [r, ...list]);
      say("ok", `${r.roll_no} agregado · ${supplierOf(r)} · ${locationText(r)}`);
    } catch (e) { say("err", e.message); }
  };
  const remove = (id) => setScanned((list) => list.filter((r) => r.id !== id));
  const clearAll = async () => {
    if (await confirm({ title: `¿Quitar los ${scanned.length} rollo(s) escaneados?`, confirmLabel: "Quitar", cancelLabel: "Volver", danger: true })) { setScanned([]); setMsg(null); }
  };
  const label = `Revisar devolución (${scanned.length})`;

  return (
    <div className="max-w-xl mx-auto lg:max-w-none grid lg:grid-cols-12 gap-4 lg:gap-6 items-start pb-24 lg:pb-0">
      <div className="lg:col-span-5 space-y-4 lg:sticky lg:top-4">
        <Card className="p-4 space-y-3">
          <div className="flex items-center gap-2 text-sm font-medium text-slate-700">
            <ScanLine className="w-4 h-4 text-red-600" /> Escanee cada rollo que regresa al proveedor
          </div>
          <ScanBox onScan={onScan} placeholder="Escanee el rollo…" />
          {msg && (
            <div className={cx("rounded-lg px-3 py-2.5 text-base font-semibold",
              msg.kind === "ok" ? "bg-emerald-50 text-emerald-800" : msg.kind === "dup" ? "bg-amber-50 text-amber-800" : "bg-red-50 text-red-700")}>
              {msg.text}
            </div>
          )}
          <p className="text-xs text-slate-500">Solo rollos en inventario o en inspección. Después revise la lista y elija el proveedor.</p>
        </Card>
        <div className="hidden lg:block">
          <Button variant="danger" icon={ClipboardList} className="w-full justify-center py-3 text-base" disabled={!scanned.length} onClick={onReview}>{label}</Button>
        </div>
      </div>

      <Card className="lg:col-span-7 overflow-hidden">
        <div className="px-4 lg:px-5 py-3 border-b border-slate-100 flex items-center gap-3">
          <span className="font-semibold text-slate-800">Rollos escaneados</span>
          <span className="ml-auto text-sm text-slate-500 fab-tnum">{scanned.length} · {num(yards, 1)} yd{suppliers > 1 ? ` · ${suppliers} proveedores` : ""}</span>
          {scanned.length > 0 && <Button size="sm" variant="ghost" icon={X} onClick={clearAll}>Quitar todos</Button>}
        </div>
        {!scanned.length ? (
          <EmptyState icon={Undo2} title="Sin rollos" text="Escanee los rollos que se devuelven." />
        ) : (
          <ul className="divide-y divide-slate-100 max-h-[65vh] overflow-y-auto">
            {scanned.map((r) => (
              <li key={r.id} className="px-4 lg:px-5 py-3 flex items-center gap-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <span className="font-mono font-semibold text-slate-900">{r.roll_no}</span>
                    {r.inspection_result === "rejected" && <Pill tone="red">Rechazado</Pill>}
                    {r.status === "at_inspection" && <Pill tone="violet">En inspección</Pill>}
                  </div>
                  <div className="text-xs text-slate-500 truncate">{supplierOf(r)} · {locationText(r)} · {r.fabric_name || "—"} · {r.color || "—"}</div>
                </div>
                <div className="text-right">
                  <div className="text-sm fab-tnum text-slate-600">{num(r.yards, 1)} yd</div>
                  <div className="text-[11px]"><DaysCell days={r.days_in_stock} limit={aging} /></div>
                </div>
                <button onClick={() => remove(r.id)} className="p-2 -mr-2 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label={`Quitar ${r.roll_no}`}>
                  <X className="w-5 h-5" />
                </button>
              </li>
            ))}
          </ul>
        )}
      </Card>

      <div className="lg:hidden fixed inset-x-0 bottom-0 z-20 bg-white/95 backdrop-blur border-t border-slate-200 p-3"
           style={{ paddingBottom: "calc(0.75rem + env(safe-area-inset-bottom, 0px))" }}>
        <Button variant="danger" icon={ClipboardList} className="w-full justify-center py-3 text-base" disabled={!scanned.length} onClick={onReview}>{label}</Button>
      </div>
    </div>
  );
}

// --- Review: supplier, reason, reference → confirm ---------------------------------
function ReviewModal({ rolls, aging, defaultReason, onRemove, onClose, onDone }) {
  const toast = useToast();
  const [suppliers, setSuppliers] = useState([]);
  const [supplier, setSupplier] = useState(() => {
    const m = new Map();
    for (const r of rolls) { const s = supplierOf(r); m.set(s, (m.get(s) || 0) + 1); }
    return [...m.entries()].sort((a, b) => b[1] - a[1])[0]?.[0] || "";
  });
  const [reason, setReason] = useState(() => (rolls.some((r) => r.inspection_result === "rejected") && !rolls.some((r) => (r.days_in_stock ?? 0) >= aging) ? "rejected" : defaultReason));
  const [detail, setDetail] = useState("");
  const [reference, setReference] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => { api("/returns/suppliers").then((d) => setSuppliers(d.suppliers || [])).catch(() => {}); }, []);

  const bySupplier = useMemo(() => {
    const m = new Map();
    for (const r of rolls) {
      const k = supplierOf(r);
      const c = m.get(k) || { rolls: 0, yards: 0 };
      c.rolls++; c.yards += Number(r.yards) || 0;
      m.set(k, c);
    }
    return [...m.entries()].sort((a, b) => b[1].rolls - a[1].rolls);
  }, [rolls]);
  const other = supplier.trim() ? rolls.filter((r) => canon(supplierOf(r)) !== canon(supplier)) : [];
  const reasonLabel = REASONS.find((r) => r.key === reason)?.label.replace("30", String(aging));
  const fullReason = reason === "other" ? detail.trim() : [reasonLabel, detail.trim()].filter(Boolean).join(" — ");
  const ready = rolls.length > 0 && supplier.trim() && fullReason;

  const confirm = async () => {
    if (!supplier.trim()) return toast({ kind: "warn", text: "Elija el proveedor al que se devuelven." });
    if (!fullReason) return toast({ kind: "warn", text: "Escriba el motivo de la devolución." });
    setBusy(true);
    try {
      const d = await post("/rolls/return-to-supplier", { ids: rolls.map((r) => r.id), reason: fullReason, reference, supplier: supplier.trim() });
      onDone(d);
    } catch (e) { toast({ kind: "err", text: e.message }); }
    finally { setBusy(false); }
  };
  const draftExcel = () => downloadReturnExcel({ supplier: supplier.trim(), reason: fullReason, reference }, rolls);

  return (
    <Modal open onClose={busy ? () => {} : onClose} title={`Revisar devolución · ${rolls.length} rollo(s)`} size="xl"
      footer={<>
        <Button variant="secondary" icon={FileSpreadsheet} disabled={!rolls.length} onClick={draftExcel}>Excel (borrador)</Button>
        <Button variant="secondary" onClick={onClose} disabled={busy}>Volver</Button>
        <Button variant="danger" icon={Undo2} loading={busy} disabled={!ready} onClick={confirm}>Confirmar devolución</Button>
      </>}>
      <div className="space-y-5">
        <div className="grid sm:grid-cols-2 gap-4">
          <Field label="Proveedor al que se devuelven" hint="Elija de la lista o escriba el nombre">
            <input className={cx(inputCls, "h-11 text-base")} list="fab-return-suppliers" value={supplier}
              onChange={(e) => setSupplier(e.target.value)} placeholder="Skytex" />
            <datalist id="fab-return-suppliers">
              {suppliers.map((s) => <option key={s.name} value={s.name}>{s.in_stock ? `${s.in_stock} en inventario` : ""}</option>)}
            </datalist>
          </Field>
          <Field label="Referencia / folio (opcional)" hint="RMA o número de nota del proveedor">
            <input className={cx(inputCls, "h-11 text-base")} value={reference} onChange={(e) => setReference(e.target.value)} placeholder="RMA-2026-0012" />
          </Field>
        </div>

        {other.length > 0 && (
          <div className="rounded-xl bg-amber-50 ring-1 ring-amber-200 px-3 py-2.5 text-sm text-amber-900">
            <div className="flex items-start gap-2">
              <AlertTriangle className="w-4 h-4 mt-0.5 shrink-0" />
              <div className="flex-1">
                <b>{other.length} rollo(s) son de otro proveedor:</b>{" "}
                {other.slice(0, 6).map((r) => `${r.roll_no} (${supplierOf(r)})`).join(", ")}{other.length > 6 ? "…" : ""}
              </div>
              <Button size="sm" variant="secondary" onClick={() => onRemove(other.map((r) => r.id))}>Quitarlos</Button>
            </div>
          </div>
        )}

        <div>
          <div className="text-xs font-medium text-slate-600 mb-2">Motivo</div>
          <div className="flex flex-wrap gap-2">
            {REASONS.map((r) => (
              <button key={r.key} onClick={() => setReason(r.key)}
                className={cx("rounded-lg px-3 py-2 text-sm ring-1 ring-inset transition",
                  reason === r.key ? "bg-red-600 text-white ring-red-600" : "bg-white text-slate-700 ring-slate-300 hover:ring-red-300")}>
                {r.label.replace("30", String(aging))}
              </button>
            ))}
          </div>
          <input className={cx(inputCls, "mt-2 w-full")} value={detail} onChange={(e) => setDetail(e.target.value)}
            placeholder={reason === "other" ? "Describa el motivo" : "Detalle (opcional), ej. manchas en los primeros metros"} />
        </div>

        <div>
          <div className="text-xs font-medium text-slate-600 mb-2">Rollos ({rolls.length} · {num(sumYards(rolls), 1)} yd)</div>
          <div className="flex flex-wrap gap-1.5 mb-2">
            {bySupplier.map(([s, v]) => (
              <span key={s} className={cx("rounded-full px-2.5 py-0.5 text-xs ring-1",
                supplier.trim() && canon(s) !== canon(supplier) ? "bg-amber-50 ring-amber-200 text-amber-900" : "bg-slate-50 ring-slate-200 text-slate-700")}>
                <b>{s}</b> · {v.rolls} · {num(v.yards, 1)} yd
              </span>
            ))}
          </div>
          <div className="rounded-xl ring-1 ring-slate-200 max-h-64 overflow-auto">
            <table className="w-full text-sm">
              <thead className="bg-slate-50 text-slate-500 text-xs sticky top-0">
                <tr>
                  <th className="text-left font-medium px-3 py-2">Rollo</th>
                  <th className="text-left font-medium px-3 py-2">Proveedor</th>
                  <th className="text-left font-medium px-3 py-2 hidden sm:table-cell">Tela · color</th>
                  <th className="text-left font-medium px-3 py-2 hidden sm:table-cell">Contenedor</th>
                  <th className="text-right font-medium px-3 py-2">Yardas</th>
                  <th />
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {rolls.map((r) => (
                  <tr key={r.id} className={supplier.trim() && canon(supplierOf(r)) !== canon(supplier) ? "bg-amber-50/60" : ""}>
                    <td className="px-3 py-1.5 font-mono font-semibold text-slate-900">{r.roll_no}</td>
                    <td className="px-3 py-1.5">{supplierOf(r)}</td>
                    <td className="px-3 py-1.5 hidden sm:table-cell">{r.fabric_name || "—"} <span className="text-slate-400">· {r.color || "—"}</span></td>
                    <td className="px-3 py-1.5 hidden sm:table-cell">{locationText(r)}</td>
                    <td className="px-3 py-1.5 text-right fab-tnum">{num(r.yards, 1)}</td>
                    <td className="px-2 py-1 text-right">
                      <button onClick={() => onRemove([r.id])} className="p-1.5 rounded-lg text-slate-400 hover:text-red-600 hover:bg-red-50" aria-label={`Quitar ${r.roll_no}`}>
                        <X className="w-4 h-4" />
                      </button>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </div>
        <Banner kind="warn">Al confirmar, los rollos salen del inventario y se crea la nota de devolución con su Excel.</Banner>
      </div>
    </Modal>
  );
}