// components/CeoControlInternal/ciaShared.jsx
// Shared helpers of the CEO «Control Interno» analytics: API call, formats, colors,
// small UI pieces and the side panel with one audit's detail.
import { useEffect, useState } from "react";
import { X, CheckCircle2, PackageX, PackagePlus, HelpCircle } from "lucide-react";
import { API_URL } from "../../lib/masterCodeCatalog";

// GET /api/fabric-warehouse/<path> with the logged-in user's token.
// Pass only the part after /api/fabric-warehouse, e.g. api("/audits?from=…").
// The URL is built once here, so a full address passed by mistake is not doubled.
const ROOT = String(API_URL || "").replace(/\/+$/, "");
export const fwUrl = (path) => {
  let p = String(path || "");
  if (/^https?:\/\//i.test(p)) p = p.replace(/^https?:\/\/[^/]+/i, "");     // drop "http://host:port"
  p = p.replace(/^\/api\/fabric-warehouse/, "");                              // drop a repeated base
  if (!p.startsWith("/")) p = `/${p}`;
  return `${ROOT}/api/fabric-warehouse${p}`;
};

export async function api(path) {
  const token = localStorage.getItem("token");
  const res = await fetch(fwUrl(path), {
    headers: token ? { Authorization: `Bearer ${token}` } : {},
  });
  const data = await res.json().catch(() => ({}));
  if (!res.ok || data.success === false) throw new Error(data.error || `Error ${res.status}`);
  return data;
}

export const cx = (...a) => a.filter(Boolean).join(" ");
export const num = (v, d = 0) =>
  Number(v || 0).toLocaleString("es-MX", { minimumFractionDigits: d, maximumFractionDigits: d });
export const accText = (a) => (a == null || Number.isNaN(Number(a)) ? "—" : `${num(a, 1)}%`);

// A day / container is «green» at 99% accuracy or more.
export const ACC_GOOD = 99;
export const accTone = (a) =>
  a == null || Number.isNaN(Number(a)) ? "slate" : Number(a) >= ACC_GOOD ? "emerald" : Number(a) >= 90 ? "amber" : "red";

export const ymd = (d) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
export const daysAgo = (n) => { const d = new Date(); d.setDate(d.getDate() - n); return ymd(d); };
export const fmtDateTime = (v) =>
  v ? new Date(v).toLocaleString("es-MX", { day: "2-digit", month: "short", hour: "2-digit", minute: "2-digit" }) : "—";
export const hhmm = (v) => (v ? new Date(v).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtDayLong = (s) => {
  const [y, m, d] = String(s).split("-").map(Number);
  const t = new Date(y, m - 1, d).toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
  return t.charAt(0).toUpperCase() + t.slice(1);
};

export const KIND_LABEL = { recurrente: "Recurrente", espontanea: "Espontánea", almacen: "Almacén" };
export const TASK_LABEL = { pending: "No iniciada", in_progress: "En curso", completed: "Completada", expired: "Tiempo terminado" };

const PILL = {
  emerald: "bg-emerald-50 text-emerald-700 ring-emerald-200",
  amber: "bg-amber-50 text-amber-700 ring-amber-200",
  red: "bg-red-50 text-red-700 ring-red-200",
  indigo: "bg-indigo-50 text-indigo-700 ring-indigo-200",
  slate: "bg-slate-100 text-slate-600 ring-slate-200",
};
export const Pill = ({ tone = "slate", children, className = "" }) => (
  <span className={cx("inline-flex items-center rounded-full px-2 py-0.5 text-xs font-medium ring-1", PILL[tone], className)}>{children}</span>
);
export const Card = ({ className = "", children }) => (
  <div className={cx("bg-white rounded-2xl ring-1 ring-slate-200 shadow-sm", className)}>{children}</div>
);
export const Stat = ({ icon: Icon, label, value, sub, tone = "slate" }) => (
  <Card className="p-4 flex items-start gap-3">
    <span className={cx("w-9 h-9 rounded-xl grid place-items-center ring-1 shrink-0", PILL[tone])}><Icon className="w-4 h-4" /></span>
    <span className="min-w-0">
      <span className="block text-sm text-slate-600">{label}</span>
      <span className="block text-2xl font-semibold text-slate-900 tabular-nums">{value}</span>
      {sub && <span className="block text-xs text-slate-500 truncate">{sub}</span>}
    </span>
  </Card>
);

// Right-side panel.
export function Drawer({ open, onClose, title, subtitle, children }) {
  useEffect(() => {
    if (!open) return undefined;
    const k = (e) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", k);
    return () => window.removeEventListener("keydown", k);
  }, [open, onClose]);
  if (!open) return null;
  return (
    <div className="fixed inset-0 z-[60]">
      <div className="absolute inset-0 bg-slate-900/40" onClick={onClose} />
      <aside className="absolute right-0 top-0 bottom-0 w-full max-w-xl bg-white shadow-2xl flex flex-col">
        <div className="px-5 py-4 border-b border-slate-100 flex items-start gap-3">
          <div className="min-w-0 flex-1">
            <div className="font-semibold text-slate-900">{title}</div>
            {subtitle && <div className="text-xs text-slate-500">{subtitle}</div>}
          </div>
          <button onClick={onClose} className="p-1.5 rounded-lg text-slate-400 hover:bg-slate-100 hover:text-slate-700"><X className="w-5 h-5" /></button>
        </div>
        <div className="flex-1 overflow-y-auto">{children}</div>
      </aside>
    </div>
  );
}

const RESULT = {
  found: ["Encontrados", "Están donde el sistema dice.", CheckCircle2, "emerald"],
  missing: ["Faltantes", "En el sistema, no en el contenedor.", PackageX, "red"],
  extra: ["Sobrantes", "En el contenedor, el sistema los tiene en otro lugar.", PackagePlus, "amber"],
  unknown: ["Desconocidos", "Etiquetas que el sistema no reconoce.", HelpCircle, "slate"],
};

// Panel with one audit's result (GET /audits/:id).
export function AuditDetailDrawer({ id, onClose }) {
  const [d, setD] = useState(null);
  const [err, setErr] = useState(null);
  useEffect(() => {
    if (!id) return;
    setD(null); setErr(null);
    api(`/audits/${id}`).then(setD).catch((e) => setErr(e.message));
  }, [id]);
  const a = d?.audit;
  return (
    <Drawer open={!!id} onClose={onClose} title={a ? `${a.audit_code || "Auditoría"} · ${a.box_code}` : "Auditoría"}
      subtitle={a ? `${a.location_code || "—"}${a.container_code ? ` · División ${a.container_code}` : ""} · ${KIND_LABEL[a.kind] || ""}` : ""}>
      <div className="p-5 space-y-4">
        {err && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
        {!d && !err && <div className="text-sm text-slate-400">Cargando…</div>}
        {a && (
          <>
            <div className="flex items-end gap-4">
              <div className={cx("text-4xl font-bold tabular-nums",
                { emerald: "text-emerald-600", amber: "text-amber-600", red: "text-red-600", slate: "text-slate-400" }[accTone(a.accuracy)])}>
                {a.status === "closed" ? accText(a.accuracy) : "—"}
              </div>
              <div className="text-xs text-slate-500 pb-1">
                {a.status === "open" ? "En curso" : a.status === "cancelled" ? "Cancelada" : `Terminada ${fmtDateTime(a.finished_at)}`}
                {a.finished_by_name || a.started_by_name ? ` · ${a.finished_by_name || a.started_by_name}` : ""}
                {a.note ? <span className="block">{a.note}</span> : null}
              </div>
            </div>
            <div className="grid grid-cols-4 gap-2 text-center">
              {[["Esperados", a.expected], ["Encontrados", a.found], ["Faltantes", a.missing], ["Sobrantes", (a.extra || 0) + (a.unknown || 0)]].map(([l, v]) => (
                <div key={l} className="rounded-xl bg-slate-50 py-2">
                  <div className="text-lg font-semibold text-slate-900 tabular-nums">{num(v)}</div>
                  <div className="text-[11px] text-slate-500">{l}</div>
                </div>
              ))}
            </div>
            {Object.entries(RESULT).map(([key, [title, hint, Icon, tone]]) => {
              const rows = (d.items || []).filter((i) => i.result === key);
              if (!rows.length) return null;
              return (
                <details key={key} open={key !== "found"} className="rounded-xl ring-1 ring-slate-200 overflow-hidden">
                  <summary className="px-4 py-2.5 cursor-pointer bg-slate-50 flex items-center gap-2 text-sm">
                    <Pill tone={tone}>{rows.length}</Pill><b className="text-slate-800">{title}</b>
                    <span className="text-xs text-slate-500 truncate">· {hint}</span>
                  </summary>
                  <ul className="divide-y divide-slate-100">
                    {rows.map((i) => (
                      <li key={i.id} className="px-4 py-2 flex items-center gap-2 text-sm">
                        <Icon className="w-4 h-4 text-slate-400" />
                        <span className="font-mono font-semibold text-slate-900">{i.roll_no}</span>
                        <span className="flex-1 truncate text-xs text-slate-500">
                          {[i.fabric_name, i.color].filter(Boolean).join(" · ")}
                          {key === "extra" && i.system_box_code ? ` · sistema: ${i.system_box_code}` : ""}
                        </span>
                        {i.yards != null && <span className="text-xs text-slate-500 tabular-nums">{num(i.yards, 1)} yd</span>}
                      </li>
                    ))}
                  </ul>
                </details>
              );
            })}
          </>
        )}
      </div>
    </Drawer>
  );
}

// Download rows as CSV (Excel opens it). cols: [{ label, get(row) }]
export function downloadCsv(name, rows, cols) {
  const esc = (v) => `"${String(v ?? "").replace(/"/g, '""')}"`;
  const csv = [cols.map((c) => esc(c.label)).join(","), ...rows.map((r) => cols.map((c) => esc(c.get(r))).join(","))].join("\r\n");
  const url = URL.createObjectURL(new Blob(["﻿" + csv], { type: "text/csv;charset=utf-8" }));
  const a = document.createElement("a"); a.href = url; a.download = name; a.click();
  setTimeout(() => URL.revokeObjectURL(url), 1000);
}