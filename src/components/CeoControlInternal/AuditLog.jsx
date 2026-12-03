// components/CeoControlInternal/AuditLog.jsx
// Bitácora de auditorías: every audit with its name, date, type, container, person and
// result. Filters (dates, type, search), CSV export, click a row for its detail.
import { useState, useEffect, useCallback } from "react";
import { Search, Download, RefreshCw } from "lucide-react";
import {
  api, cx, num, accText, accTone, daysAgo, ymd, fmtDateTime, KIND_LABEL,
  Card, Pill, AuditDetailDrawer, downloadCsv,
} from "./ciaShared";

const KINDS = [
  { key: "ci", label: "Control interno" },
  { key: "recurrente", label: "Recurrentes" },
  { key: "espontanea", label: "Espontáneas" },
  { key: "almacen", label: "Almacén" },
  { key: "all", label: "Todas" },
];
const STATUS = { closed: ["Terminada", "emerald"], open: ["En curso", "indigo"], cancelled: ["Cancelada", "slate"] };

export default function AuditLog() {
  const [from, setFrom] = useState(daysAgo(29));
  const [to, setTo] = useState(ymd(new Date()));
  const [kind, setKind] = useState("ci");
  const [q, setQ] = useState("");
  const [rows, setRows] = useState(null);
  const [err, setErr] = useState(null);
  const [auditId, setAuditId] = useState(null);

  const load = useCallback(async () => {
    setRows(null); setErr(null);
    const k = ["recurrente", "espontanea", "almacen"].includes(kind) ? `&kind=${kind}` : "";
    try { setRows((await api(`/audits?from=${from}&to=${to}${k}`)).audits || []); }
    catch (e) { setErr(e.message); setRows([]); }
  }, [from, to, kind]);
  useEffect(() => { load(); }, [load]);

  const list = (rows || [])
    .filter((a) => kind !== "ci" || a.kind === "recurrente" || a.kind === "espontanea")
    .filter((a) => !q || [a.audit_code, a.box_code, a.location_code, a.container_code, a.started_by_name, a.finished_by_name]
      .some((v) => String(v || "").toLowerCase().includes(q.toLowerCase())));
  const closed = list.filter((a) => a.status === "closed");
  const found = closed.reduce((s, a) => s + (a.found || 0), 0);
  const counted = closed.reduce((s, a) => s + (a.found || 0) + (a.missing || 0) + (a.extra || 0) + (a.unknown || 0), 0);

  const exportCsv = () => downloadCsv(`bitacora-auditorias-${from}_${to}.csv`, list, [
    { label: "Auditoría", get: (a) => a.audit_code || "" },
    { label: "Fecha", get: (a) => fmtDateTime(a.finished_at || a.started_at) },
    { label: "Tipo", get: (a) => KIND_LABEL[a.kind] || a.kind },
    { label: "Contenedor", get: (a) => a.box_code },
    { label: "Lugar", get: (a) => a.location_code },
    { label: "División", get: (a) => a.container_code },
    { label: "Auditó", get: (a) => a.finished_by_name || a.started_by_name || "" },
    { label: "Esperados", get: (a) => a.expected },
    { label: "Presentes", get: (a) => a.found },
    { label: "No presentes", get: (a) => a.missing },
    { label: "Sobrantes", get: (a) => (a.extra || 0) + (a.unknown || 0) },
    { label: "Exactitud %", get: (a) => (a.status === "closed" ? a.accuracy : "") },
    { label: "Estado", get: (a) => STATUS[a.status]?.[0] || a.status },
    { label: "Nota", get: (a) => a.note || "" },
  ]);

  return (
    <Card className="overflow-hidden">
      <div className="p-4 border-b border-slate-100 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          {KINDS.map((k) => (
            <button key={k.key} onClick={() => setKind(k.key)}
              className={cx("rounded-lg px-3 py-1.5 text-sm", kind === k.key ? "bg-white shadow-sm font-semibold text-slate-900" : "text-slate-500 hover:text-slate-800")}>{k.label}</button>
          ))}
        </div>
        <label className="text-sm text-slate-500 flex items-center gap-1.5">Desde
          <input type="date" value={from} max={to} onChange={(e) => setFrom(e.target.value)} className="rounded-lg ring-1 ring-slate-200 px-2 py-1 text-sm" /></label>
        <label className="text-sm text-slate-500 flex items-center gap-1.5">Hasta
          <input type="date" value={to} min={from} onChange={(e) => setTo(e.target.value)} className="rounded-lg ring-1 ring-slate-200 px-2 py-1 text-sm" /></label>
        <div className="flex items-center gap-2 rounded-lg ring-1 ring-slate-200 px-2.5 py-1.5">
          <Search className="w-4 h-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="AR-00012, F05, persona…" className="w-44 text-sm focus:outline-none" />
        </div>
        <div className="ml-auto flex gap-2">
          <button onClick={load} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ring-1 ring-slate-200 hover:bg-slate-50"><RefreshCw className="w-4 h-4" />Actualizar</button>
          <button onClick={exportCsv} disabled={!list.length} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ring-1 ring-slate-200 hover:bg-slate-50 disabled:opacity-50"><Download className="w-4 h-4" />Exportar</button>
        </div>
      </div>
      <div className="px-4 py-2 bg-slate-50 text-sm text-slate-600 flex flex-wrap gap-x-6 gap-y-1">
        <span><b className="text-slate-900">{num(list.length)}</b> auditoría(s)</span>
        <span>Exactitud: <b className="text-slate-900">{accText(counted ? (found / counted) * 100 : null)}</b></span>
        <span>No presentes: <b className="text-red-700">{num(closed.reduce((s, a) => s + (a.missing || 0), 0))}</b></span>
        <span>Sobrantes: <b className="text-amber-700">{num(closed.reduce((s, a) => s + (a.extra || 0) + (a.unknown || 0), 0))}</b></span>
      </div>
      {err && <div className="m-4 rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
      <div className="overflow-x-auto">
        <table className="w-full text-sm">
          <thead className="text-xs text-slate-500 border-b border-slate-100">
            <tr className="text-left">
              {["Auditoría", "Fecha", "Tipo", "Contenedor", "Lugar · División", "Auditó"].map((h) => <th key={h} className="px-4 py-2.5 font-medium whitespace-nowrap">{h}</th>)}
              {["Esperados", "Presentes", "No presentes", "Sobrantes", "Exactitud"].map((h) => <th key={h} className="px-4 py-2.5 font-medium text-right whitespace-nowrap">{h}</th>)}
              <th className="px-4 py-2.5 font-medium">Estado</th>
            </tr>
          </thead>
          <tbody className="divide-y divide-slate-100">
            {!rows && <tr><td colSpan={12} className="px-4 py-6 text-slate-400">Cargando…</td></tr>}
            {rows && list.length === 0 && <tr><td colSpan={12} className="px-4 py-8 text-center text-slate-400">Sin auditorías en este periodo.</td></tr>}
            {list.map((a) => (
              <tr key={a.id} onClick={() => setAuditId(a.id)} className="cursor-pointer hover:bg-slate-50">
                <td className="px-4 py-2.5 font-mono font-semibold text-indigo-700 whitespace-nowrap">{a.audit_code || "—"}</td>
                <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{fmtDateTime(a.finished_at || a.started_at)}</td>
                <td className="px-4 py-2.5 whitespace-nowrap">{KIND_LABEL[a.kind] || a.kind}</td>
                <td className="px-4 py-2.5 font-mono font-semibold">{a.box_code}</td>
                <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{a.location_code || "—"}{a.container_code ? ` · ${a.container_code}` : ""}</td>
                <td className="px-4 py-2.5 whitespace-nowrap text-slate-600">{a.finished_by_name || a.started_by_name || "—"}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{num(a.expected)}</td>
                <td className="px-4 py-2.5 text-right tabular-nums">{num(a.status === "open" ? a.found_now : a.found)}</td>
                <td className={cx("px-4 py-2.5 text-right tabular-nums", a.missing ? "text-red-700 font-semibold" : "text-slate-400")}>{num(a.missing)}</td>
                <td className={cx("px-4 py-2.5 text-right tabular-nums", (a.extra || 0) + (a.unknown || 0) ? "text-amber-700 font-semibold" : "text-slate-400")}>{num((a.extra || 0) + (a.unknown || 0))}</td>
                <td className="px-4 py-2.5 text-right">{a.status === "closed" ? <Pill tone={accTone(a.accuracy)}>{accText(a.accuracy)}</Pill> : "—"}</td>
                <td className="px-4 py-2.5"><Pill tone={STATUS[a.status]?.[1]}>{STATUS[a.status]?.[0] || a.status}</Pill></td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
      <AuditDetailDrawer id={auditId} onClose={() => setAuditId(null)} />
    </Card>
  );
}