// components/ControlInternal/ciUtils.js
// Shared constants and helpers of the control interno screens.
import { CalendarCheck, CheckCircle2, XCircle, Circle, Loader2, Sparkles, LayoutDashboard, Warehouse, PackageX, PackagePlus, HelpCircle } from "lucide-react";
import { num } from "../FabricWH/fabricShared";

export const TASK_STATUS = {
  pending: { label: "Por iniciar", tone: "slate" },
  in_progress: { label: "En curso", tone: "indigo" },
  completed: { label: "Completada", tone: "emerald" },
  expired: { label: "Tiempo terminado", tone: "red" },
};
export const ITEM_STATE = {
  pending: { label: "Por auditar", tone: "slate", icon: Circle, cls: "text-slate-300" },
  in_progress: { label: "En curso", tone: "indigo", icon: Loader2, cls: "text-indigo-600" },
  done: { label: "Auditado", tone: "emerald", icon: CheckCircle2, cls: "text-emerald-600" },
  missed: { label: "No auditado", tone: "red", icon: XCircle, cls: "text-red-500" },
};
// Result of one roll in an audit. The user sees three groups:
//   Presentes (found) · No presentes (missing) · Sobrantes (extra + unknown)
export const RESULT = {
  found: { label: "Presente", tone: "emerald", icon: CheckCircle2, cls: "text-emerald-600" },
  missing: { label: "No presente", tone: "red", icon: PackageX, cls: "text-red-600" },
  extra: { label: "Sobrante", tone: "amber", icon: PackagePlus, cls: "text-amber-600" },
  unknown: { label: "Sobrante", tone: "amber", icon: HelpCircle, cls: "text-amber-600" },
};
export const GROUPS = {
  present: { label: "Presentes", tone: "emerald", hint: "Están en el contenedor y el sistema también los tiene ahí." },
  missing: { label: "No presentes", tone: "red", hint: "El sistema los tiene en este contenedor, pero no se escanearon." },
  surplus: { label: "Sobrantes", tone: "amber", hint: "Están en el contenedor, pero el sistema los tiene en otro lugar o no los conoce." },
};
export const groupOf = (i) => (i.result === "found" ? "present" : i.result === "missing" ? "missing" : "surplus");
export const STATUS_TEXT = {
  requested: "en Skytex", assigned: "reservado, sin recibir", arrived: "en recepción, sin guardar",
  temporary: "en lugar temporal", in_stock: "en inventario", at_inspection: "en inspección",
  returned: "devuelto al proveedor", cancelled: "cancelado",
};
// Where the system has a roll: «F12 · A03».
export const systemWhere = (i) => (i.system_box_code ? `${i.system_box_code}${i.system_location_code ? ` · ${i.system_location_code}` : ""}` : "");
// One short line that explains why a roll is in its group.
export const rollDetail = (i) => {
  const g = groupOf(i);
  if (g === "surplus") {
    if (!i.roll_id) return i.counted ? `Contado por color (${i.count_color || "—"}), sin rollo en el sistema` : "No está registrado en el sistema";
    const where = systemWhere(i);
    const st = i.system_status_text || STATUS_TEXT[i.system_status] || i.system_status || "";
    return `El sistema lo tiene ${where ? `en ${where} · ` : ""}${st}${i.fixed_at ? " · ya se movió aquí" : ""}`;
  }
  if (g === "missing") {
    if (i.status_now && i.status_now !== "in_stock") {
      return `No se escaneó · hoy está ${i.box_now ? `en ${i.box_now} · ` : ""}${STATUS_TEXT[i.status_now] || i.status_now}`;
    }
    return "No se escaneó en el contenedor";
  }
  return i.counted ? "Contado por color" : "";
};
export const KIND_LABEL = { recurrente: "Recurrente", espontanea: "Espontánea", reetiquetado: "Re-etiquetado" };

export const accTone = (a) => (a == null || Number.isNaN(a) ? "slate" : a >= 98 ? "emerald" : a >= 90 ? "amber" : "red");
export const accText = (a) => (a == null || Number.isNaN(a) ? "—" : `${num(a, 1)}%`);
export const ACC_TEXT_CLS = { emerald: "text-emerald-700", amber: "text-amber-700", red: "text-red-700", slate: "text-slate-400" };
export const mmss = (s) => `${Math.floor(Math.max(0, s) / 60)}:${String(Math.max(0, s) % 60).padStart(2, "0")}`;
export const hhmm = (d) => (d ? new Date(d).toLocaleTimeString("es-MX", { hour: "2-digit", minute: "2-digit" }) : "—");
export const fmtDay = (ymd) => {
  const [y, m, d] = String(ymd).split("-").map(Number);
  return new Date(y, m - 1, d).toLocaleDateString("es-MX", { weekday: "short", day: "numeric", month: "short" });
};
export const daysAgo = (n) => {
  const d = new Date(); d.setDate(d.getDate() - n);
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
};

// YYYY-MM-DD of a timestamp in the browser's time zone.
export const localDay = (ts) => {
  const f = new Date(ts);
  return `${f.getFullYear()}-${String(f.getMonth() + 1).padStart(2, "0")}-${String(f.getDate()).padStart(2, "0")}`;
};
// Days since the container's last finished audit (null = never audited).
export const boxAgeDays = (b) => (b.finished_at ? Math.floor((Date.now() - new Date(b.finished_at).getTime()) / 86400000) : null);

// Sidebar: groups of entries (same layout as Almacén de Tela).
export const MENU = [
  { group: "Operación", items: [
    { key: "dashboard", label: "Dashboard", icon: LayoutDashboard },
  ] },
  { group: "Auditoría", items: [
    { key: "recurrent", label: "Auditoría recurrente", icon: CalendarCheck },
    { key: "spontaneous", label: "Auditoría espontánea", icon: Sparkles },
  ] },
  { group: "Almacenes", items: [
    { key: "fabric", label: "Almacén de Tela", icon: Warehouse },
  ] },
];
export const SECTION_TITLES = {
  dashboard: ["Dashboard", ""],
  recurrent: ["Auditoría recurrente", "Contenedores elegidos al azar para hoy"],
  spontaneous: ["Auditoría espontánea", "Audite cualquier contenedor cuando lo decida"],
  fabric: ["Almacén de Tela", "Contenedores por división y su última auditoría"],
};

// «Buenos días / Buenas tardes / Buenas noches» and «Martes, 1 de diciembre».
export const greeting = (d = new Date()) => {
  const h = d.getHours();
  return h < 12 ? "Buenos días" : h < 19 ? "Buenas tardes" : "Buenas noches";
};
export const longDate = (d = new Date()) => {
  const s = d.toLocaleDateString("es-MX", { weekday: "long", day: "numeric", month: "long" });
  return s.charAt(0).toUpperCase() + s.slice(1);
};
export const initials = (name) =>
  String(name || "CI").trim().split(/\s+/).slice(0, 2).map((w) => w.charAt(0).toUpperCase()).join("") || "CI";

// Sidebar color (same navy as Almacén de Tela).
export const SIDEBAR_BG = "#18234a";