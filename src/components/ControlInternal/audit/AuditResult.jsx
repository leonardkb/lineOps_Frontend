// components/ControlInternal/audit/AuditResult.jsx
// Result of one audit, read only: a plain sentence, three tiles and the rolls of the
// chosen tile.
//   Presentes      in the container and the system has them there
//   No presentes   the system has them in this container, but they were not scanned
//   Sobrantes      scanned here, but the system has them elsewhere or does not know them
// While the audit is open «No presentes» is unknown (blind count).
// boxNow (from the server: GET /audits/:id → box_now) = rolls in the container right now;
// it can differ from the audit's count, which was taken when the audit started.
import { useState, useMemo } from "react";
import { Download } from "lucide-react";
import { num, cx, Button, fmtDateTime, downloadCsv } from "../../FabricWH/fabricShared";
import { RESULT, GROUPS, groupOf, rollDetail, KIND_LABEL, accTone, accText, ACC_TEXT_CLS } from "../ciUtils";
import AuditItemRow from "./AuditItemRow";

const TILE_CLS = {
  emerald: { on: "bg-emerald-600 text-white ring-emerald-600", off: "bg-emerald-50 text-emerald-800 ring-emerald-200" },
  red: { on: "bg-red-600 text-white ring-red-600", off: "bg-red-50 text-red-800 ring-red-200" },
  amber: { on: "bg-amber-500 text-white ring-amber-500", off: "bg-amber-50 text-amber-800 ring-amber-200" },
};

export default function AuditResult({ audit: a, items = [], boxNow = null }) {
  const closed = a.status === "closed";
  const groups = useMemo(() => {
    const g = { present: [], missing: [], surplus: [] };
    for (const i of items) g[groupOf(i)].push(i);
    return g;
  }, [items]);
  const [tab, setTab] = useState(() => (groups.missing.length ? "missing" : groups.surplus.length ? "surplus" : "present"));
  const acc = a.accuracy != null ? Number(a.accuracy) : null;
  const expected = a.expected ?? groups.present.length + groups.missing.length;
  const G = GROUPS[tab];
  const rows = groups[tab];

  const exportCsv = () => downloadCsv(`auditoria-${a.audit_code || "sin-codigo"}-${a.box_code}.csv`, [
    { label: "Rollo", get: (i) => (i.counted && !i.roll_id ? `Contado · ${i.count_color || ""}` : i.roll_no) },
    { label: "Resultado", get: (i) => (RESULT[i.result] || RESULT.unknown).label },
    { label: "Tela", key: "fabric_name" }, { label: "Color", key: "color" }, { label: "Lote", key: "lot" },
    { label: "Yardas", key: "yards" },
    { label: "Detalle", get: (i) => rollDetail(i) },
  ], [...groups.missing, ...groups.surplus, ...groups.present]);

  return (
    <div className="space-y-4">
      <div className="flex items-start gap-4">
        <div className={cx("text-4xl font-bold fab-tnum", ACC_TEXT_CLS[accTone(closed ? acc : null)])}>{closed ? accText(acc) : "—"}</div>
        <div className="min-w-0 flex-1">
          <div className="font-semibold text-slate-900">
            {a.audit_code && <span className="mr-2 rounded-md bg-indigo-50 px-1.5 py-0.5 font-mono text-sm text-indigo-700">{a.audit_code}</span>}
            Contenedor <span className="font-mono">{a.box_code}</span>{a.location_code ? ` · ${a.location_code}` : ""}
          </div>
          <div className="text-xs text-slate-500">
            {KIND_LABEL[a.kind] ? `${KIND_LABEL[a.kind]} · ` : ""}
            {a.status === "open" ? "En curso" : a.status === "cancelled" ? "Cancelada" : `Terminada ${fmtDateTime(a.finished_at)}`}
            {a.finished_by_name || a.started_by_name ? ` · ${a.finished_by_name || a.started_by_name}` : ""}
          </div>
          {a.note && <div className="text-xs text-slate-500 mt-0.5">{a.note}</div>}
        </div>
        {closed && items.length > 0 && <Button size="sm" variant="secondary" icon={Download} onClick={exportCsv}>Exportar</Button>}
      </div>

      {boxNow && (
        <div className="rounded-xl bg-indigo-50 ring-1 ring-indigo-100 px-4 py-3 flex flex-wrap items-baseline gap-x-3 gap-y-1">
          <span className="text-sm text-indigo-900">Rollos en {boxNow.code || a.box_code} hoy</span>
          <span className="text-2xl font-bold text-indigo-900 fab-tnum">{num(boxNow.stored)}</span>
          <span className="text-sm text-indigo-800 fab-tnum">{num(boxNow.yards, 1)} yd</span>
          <span className="w-full text-xs text-indigo-700">
            Según el sistema, ahora mismo.
            {closed && a.expected != null && Number(a.expected) !== Number(boxNow.stored)
              ? ` Al auditar tenía ${num(a.expected)}: cambió ${num(Math.abs(boxNow.stored - a.expected))} desde entonces.`
              : ""}
          </span>
        </div>
      )}

      {closed && (
        <p className="text-sm text-slate-700">
          El sistema tenía <b>{num(expected)}</b> rollo(s) en {a.box_code}: <b className="text-emerald-700">{num(groups.present.length)}</b> están
          y <b className="text-red-700">{num(groups.missing.length)}</b> no están.
          {groups.surplus.length > 0
            ? <> Además hay <b className="text-amber-700">{num(groups.surplus.length)}</b> sobrante(s) que no deberían estar aquí.</>
            : " No hay sobrantes."}
        </p>
      )}

      <div className="grid grid-cols-3 gap-2">
        {Object.entries(GROUPS).map(([key, g]) => {
          const unknownYet = key === "missing" && !closed;   // blind count while open
          return (
            <button key={key} type="button" disabled={unknownYet} onClick={() => setTab(key)}
              className={cx("rounded-xl ring-1 px-2 py-2.5 text-center transition disabled:opacity-60", TILE_CLS[g.tone][tab === key ? "on" : "off"])}>
              <div className="text-2xl font-bold fab-tnum">{unknownYet ? "—" : num(groups[key].length)}</div>
              <div className="text-xs font-medium">{g.label}</div>
            </button>
          );
        })}
      </div>

      <div className="rounded-xl ring-1 ring-slate-200 overflow-hidden">
        <div className="px-4 py-2.5 bg-slate-50/60 text-xs text-slate-500">
          <span className="font-semibold text-slate-800 text-sm">{G.label}</span> · {G.hint}
        </div>
        {rows.length === 0
          ? <div className="px-4 py-4 text-sm text-slate-400">Ninguno.</div>
          : <ul className="divide-y divide-slate-100 max-h-[55vh] overflow-y-auto">{rows.map((i) => <AuditItemRow key={i.id} item={i} />)}</ul>}
      </div>

      {closed && groups.missing.length + groups.surplus.length > 0 && (
        <p className="text-xs text-slate-500">Las diferencias las corrige el almacén de tela desde Inventario › Auditoría.</p>
      )}
    </div>
  );
}