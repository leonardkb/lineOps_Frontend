// components/CeoControlInternal/ContainerRackView.jsx
// Fabric warehouse as real racks: each division is a rack with two rows (Arriba / Abajo):
// A01 up, A02 down, A03 up, A04 down… Each location is a cell on a level and a
// position (1 = left). Every cell shows its
// container, rolls and last audit, so it is easy to see which container is above or
// below another. Click a cell: details, neighbours (above / below / left / right) and
// its last audits. Positions come from GET /control-internal/rack.
// Props (control interno, via ContainersView): onAudit(boxId) adds «Auditoría espontánea»
// to a container's panel; query fills the search (top-bar search).
// Control interno does not see roll counts of containers it has not just audited
// (blind count): those show «—».
import { useState, useEffect, useCallback, Fragment } from "react";
import { Search, RefreshCw, ArrowUp, ArrowDown, ArrowLeft, ArrowRight, CalendarCheck, ScanLine } from "lucide-react";
import {
  api, cx, num, accText, accTone, fmtDateTime, KIND_LABEL, ACC_GOOD, ymd,
  Card, Pill, Drawer, AuditDetailDrawer,
} from "./ciaShared";

// Row name: «Arriba» / «Abajo» on two-level racks, otherwise N1 (floor) … Nn.
// Roll count, or «—» when the server hides it (blind count for control interno).
const rollsText = (n) => (n == null ? "—" : `${num(n)} rollos`);

const levelName = (lv, levels) => (levels === 2 ? (lv === 2 ? "Arriba" : "Abajo") : `N${lv}`);

// Tone of a cell: last audit (control interno or any) and how old it is.
const cellTone = (c, mode) => {
  if (!c.box_id) return "empty";
  const acc = mode === "ci" ? c.ci_accuracy : c.accuracy;
  const at = mode === "ci" ? c.ci_finished_at : c.finished_at;
  if (!at) return "never";
  const t = accTone(acc);
  return t === "slate" ? "never" : t;
};
const TONE = {
  emerald: { box: "bg-emerald-50 border-emerald-400", text: "text-emerald-700", label: `${ACC_GOOD}–100%` },
  amber: { box: "bg-amber-50 border-amber-400", text: "text-amber-700", label: `90–${ACC_GOOD}%` },
  red: { box: "bg-red-50 border-red-400", text: "text-red-700", label: "Menos de 90%" },
  never: { box: "bg-white border-slate-300", text: "text-slate-500", label: "Sin auditoría" },
  empty: { box: "bg-slate-50/50 border-dashed border-slate-300", text: "text-slate-400", label: "Lugar vacío" },
};

// Rack sizing. Positions stretch to fill the available width (never narrower than
// SLOT_W, then the rack scrolls sideways) so a whole rack fits on a laptop.
const ROW_H = "h-[104px]";
const SLOT_W = "flex-1 min-w-[92px]";
const UPRIGHT = "w-2 sm:w-2.5 shrink-0";

export default function ContainerRackView({ onAudit = null, query = "" }) {
  const [data, setData] = useState(null);
  const [err, setErr] = useState(null);
  const [mode, setMode] = useState("ci");          // ci = last control interno audit · any = last audit
  const [division, setDivision] = useState("all");
  const [q, setQ] = useState(query);
  useEffect(() => { setQ(query); }, [query]);
  const [todayBoxes, setTodayBoxes] = useState(new Set());
  const [sel, setSel] = useState(null);            // { div, cell }
  const [auditId, setAuditId] = useState(null);

  const load = useCallback(async () => {
    setErr(null);
    try {
      const [r, h] = await Promise.all([
        api("/control-internal/rack"),
        api("/control-internal/history?days=1").catch(() => ({ tasks: [] })),
      ]);
      setData(r);
      const today = ymd(new Date());
      setTodayBoxes(new Set((h.tasks || []).filter((t) => t.task_date === today).flatMap((t) => (t.items || []).map((i) => i.box_code))));
    } catch (e) { setErr(e.message); setData({ divisions: [] }); }
  }, []);
  useEffect(() => { load(); }, [load]);

  const divs = (data?.divisions || []).filter((d) => division === "all" || d.code === division);
  const all = (data?.divisions || []).flatMap((d) => d.cells);
  const placed = all.filter((c) => c.box_id);
  const tones = placed.reduce((m, c) => { const t = cellTone(c, mode); m[t] = (m[t] || 0) + 1; return m; }, {});
  const hit = (c) => q && [c.box_code, c.location_code].some((v) => String(v || "").toLowerCase().includes(q.toLowerCase()));
  const at = (d, level, slot) => d.cells.find((c) => c.level === level && c.slot === slot);

  return (
    <div className="space-y-4">
      {/* Filters + legend */}
      <Card className="p-4 flex flex-wrap items-center gap-3">
        <div className="inline-flex rounded-xl bg-slate-100 p-1">
          {[["ci", "Última de control interno"], ["any", "Última de cualquier equipo"]].map(([k, l]) => (
            <button key={k} onClick={() => setMode(k)}
              className={cx("rounded-lg px-3 py-1.5 text-sm", mode === k ? "bg-white shadow-sm font-semibold" : "text-slate-500")}>{l}</button>
          ))}
        </div>
        <select value={division} onChange={(e) => setDivision(e.target.value)} className="rounded-lg ring-1 ring-slate-200 px-2.5 py-1.5 text-sm bg-white">
          <option value="all">Todos los racks</option>
          {(data?.divisions || []).map((d) => <option key={d.id} value={d.code}>Rack {d.code}{d.name ? ` · ${d.name}` : ""}</option>)}
        </select>
        <div className="flex items-center gap-2 rounded-lg ring-1 ring-slate-200 px-2.5 py-1.5">
          <Search className="w-4 h-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar F05, A03…" className="w-36 text-sm focus:outline-none" />
        </div>
        <button onClick={load} className="inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-sm ring-1 ring-slate-200 hover:bg-slate-50"><RefreshCw className="w-4 h-4" />Actualizar</button>
        <div className="ml-auto flex flex-wrap gap-x-4 gap-y-1 text-xs text-slate-600">
          {["emerald", "amber", "red", "never", "empty"].map((k) => (
            <span key={k} className="inline-flex items-center gap-1.5">
              <span className={cx("w-3 h-3 rounded-sm border-2", TONE[k].box)} />{TONE[k].label}
              {k !== "empty" && <b className="tabular-nums">{num(tones[k] || 0)}</b>}
            </span>
          ))}
          <span className="inline-flex items-center gap-1.5"><CalendarCheck className="w-3.5 h-3.5 text-indigo-600" />Tarea de hoy</span>
        </div>
      </Card>
      {err && <div className="rounded-lg bg-red-50 px-3 py-2 text-sm text-red-700">{err}</div>}
      {!data && <Card className="p-6 text-sm text-slate-400">Cargando racks…</Card>}

      {/* Racks */}
      <div className="grid gap-5">
        {divs.map((d) => {
          const levels = Array.from({ length: d.levels }, (_, i) => d.levels - i);   // top level first
          const slots = Array.from({ length: d.slots }, (_, i) => i + 1);
          const placedHere = d.cells.filter((c) => c.box_id).length;
          return (
            <Card key={d.id} className="p-4 sm:p-5 overflow-hidden">
              <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 mb-3">
                <span className="text-lg font-semibold text-slate-900">Rack {d.code}</span>
                {d.name && <span className="text-sm text-slate-500">{d.name}</span>}
                <span className="ml-auto text-xs text-slate-500">{num(placedHere)} contenedores · {num(d.slots)} posiciones</span>
              </div>
              {/* Rack on the left (scrolls sideways), analytics on the right; stacked only on phones */}
              <div className="flex flex-col md:flex-row gap-4 xl:gap-5 md:items-start">
              <div className="overflow-x-auto pb-1 min-w-0 flex-1">
                <div className="flex">
                  {/* Level labels: stay visible while the rack scrolls */}
                  <div className="sticky left-0 z-10 bg-white flex flex-col pr-1.5 sm:pr-2 shrink-0">
                    {levels.map((lv) => (
                      <div key={lv} className={cx(ROW_H, "flex items-center text-[11px] sm:text-xs font-semibold text-slate-400 w-10 sm:w-14")}>{levelName(lv, d.levels)}</div>
                    ))}
                    <div className="h-6" />
                  </div>
                  {/* Frame: blue uprights, orange beams */}
                  <div className="flex-1">
                    <div className="flex">
                      <div className={cx(UPRIGHT, "bg-sky-700 rounded-t-sm")} />
                      {slots.map((s) => (
                        <Fragment key={s}>
                          <div className={cx(SLOT_W, "flex flex-col")}>
                            {levels.map((lv) => {
                              const c = at(d, lv, s);
                              return (
                                <div key={lv} className={cx(ROW_H, "flex flex-col justify-end")}>
                                  <div className="flex-1 min-h-0 px-1 sm:px-1.5 pt-2 pb-1">
                                    {c ? <Cell c={c} mode={mode} hit={hit(c)} today={c.box_code && todayBoxes.has(c.box_code)} onClick={() => setSel({ d, c })} />
                                      : <div className="h-full rounded-md" />}
                                  </div>
                                  <div className="h-2 bg-orange-500 shadow-[inset_0_-2px_0_rgba(0,0,0,0.15)]" />
                                </div>
                              );
                            })}
                          </div>
                          <div className={cx(UPRIGHT, "bg-sky-700")} />
                        </Fragment>
                      ))}
                    </div>
                    {/* Floor + position numbers (same columns as the frame) */}
                    <div className="h-1.5 bg-slate-400 rounded-b" />
                    <div className="flex">
                      <div className={UPRIGHT} />
                      {slots.map((s) => (
                        <Fragment key={s}>
                          <div className={cx(SLOT_W, "text-center text-[11px] text-slate-400 pt-1 whitespace-nowrap")}>
                            <span className="hidden md:inline">Posición </span><span className="md:hidden">P</span>{s}
                          </div>
                          <div className={UPRIGHT} />
                        </Fragment>
                      ))}
                    </div>
                  </div>
                </div>
              </div>
                <RackAnalytics d={d} mode={mode} onPick={(c) => setSel({ d, c })} />
              </div>
            </Card>
          );
        })}
      </div>
      {data && divs.length === 0 && !err && <Card className="p-6 text-sm text-slate-500">No hay racks con lugares registrados.</Card>}

      <CellDrawer sel={sel} mode={mode} at={at} onClose={() => setSel(null)} onPick={(c) => setSel({ d: sel.d, c })} onAudit={setAuditId}
        onStartAudit={onAudit ? (boxId) => { setSel(null); onAudit(boxId); } : null} />
      <AuditDetailDrawer id={auditId} onClose={() => setAuditId(null)} />
    </div>
  );
}

// Right side of each rack: how many containers are audited and, for each one,
// its rolls and accuracy (worst first). Click a row to open the container.
function RackAnalytics({ d, mode, onPick }) {
  const placed = d.cells.filter((c) => c.box_id);
  const accOf = (c) => (mode === "ci" ? c.ci_accuracy : c.accuracy);
  const whenOf = (c) => (mode === "ci" ? c.ci_finished_at : c.finished_at);
  const audited = placed.filter((c) => whenOf(c) && accOf(c) != null)
    .sort((a, b) => Number(accOf(a)) - Number(accOf(b)) || String(a.box_code).localeCompare(String(b.box_code)));
  const never = placed.filter((c) => !whenOf(c));
  const hidden = placed.some((c) => c.stored == null);   // blind count: no roll totals
  const rolls = placed.reduce((s, c) => s + (c.stored || 0), 0);
  const avg = audited.length ? audited.reduce((s, c) => s + Number(accOf(c)), 0) / audited.length : null;
  const green = audited.filter((c) => Number(accOf(c)) >= ACC_GOOD).length;
  return (
    <div className="w-full md:w-64 lg:w-72 xl:w-80 shrink-0 rounded-xl ring-1 ring-slate-200 bg-slate-50/60 overflow-hidden">
      <div className="grid grid-cols-3 divide-x divide-slate-200 bg-white border-b border-slate-200">
        {[["Auditados", `${num(audited.length)}/${num(placed.length)}`, "text-slate-900"],
          ["Rollos", hidden ? "—" : num(rolls), "text-slate-900"],
          ["Exactitud", accText(avg), { emerald: "text-emerald-600", amber: "text-amber-600", red: "text-red-600", slate: "text-slate-400" }[accTone(avg)]]].map(([l, v, c]) => (
          <div key={l} className="py-2.5 text-center">
            <div className={cx("text-lg font-semibold tabular-nums", c)}>{v}</div>
            <div className="text-[11px] text-slate-500">{l}</div>
          </div>
        ))}
      </div>
      <div className="px-3 py-2 flex items-center text-[11px] font-medium text-slate-500">
        <span className="flex-1">Contenedor</span><span className="w-16 text-right">Rollos</span><span className="w-20 text-right">Exactitud</span>
      </div>
      <ul className="max-h-56 overflow-y-auto divide-y divide-slate-100 bg-white">
        {audited.map((c) => (
          <li key={c.location_id}>
            <button onClick={() => onPick(c)} className="w-full px-3 py-1.5 flex items-center text-sm text-left hover:bg-slate-50">
              <span className="flex-1 min-w-0 truncate">
                <span className="font-mono font-semibold text-slate-900">{c.box_code}</span>
                <span className="ml-1.5 text-[11px] text-slate-400">{c.location_code}</span>
              </span>
              <span className="w-16 text-right tabular-nums text-slate-600">{c.stored == null ? "—" : num(c.stored)}</span>
              <span className="w-20 text-right"><Pill tone={accTone(accOf(c))}>{accText(accOf(c))}</Pill></span>
            </button>
          </li>
        ))}
        {audited.length === 0 && <li className="px-3 py-4 text-sm text-slate-400 text-center">Ningún contenedor auditado.</li>}
      </ul>
      <div className="px-3 py-2 text-[11px] text-slate-500 border-t border-slate-200">
        {num(green)} en verde ({ACC_GOOD}–100%) · {num(never.length)} sin auditoría
        {never.length > 0 && <span className="block truncate text-slate-400">{never.map((c) => c.box_code).join(", ")}</span>}
      </div>
    </div>
  );
}

// One container on the rack, seen from the front.
function Cell({ c, mode, hit, today, onClick }) {
  const tone = cellTone(c, mode);
  const T = TONE[tone];
  const acc = mode === "ci" ? c.ci_accuracy : c.accuracy;
  return (
    <button onClick={onClick} title={`${c.location_code}${c.box_code ? ` · ${c.box_code}` : " · vacío"}`}
      className={cx("relative h-full w-full min-w-0 overflow-hidden rounded-md border-2 px-1.5 sm:px-2 py-1.5 text-left transition hover:-translate-y-0.5 hover:shadow-md",
        T.box, hit && "ring-4 ring-indigo-400 ring-offset-1")}>
      {today && <CalendarCheck className="absolute top-1 right-1 w-3.5 h-3.5 text-indigo-600" />}
      <div className="text-[10px] text-slate-500 truncate pr-4">{c.location_code}</div>
      {c.box_id ? (
        <>
          <div className="font-mono text-sm sm:text-base font-bold text-slate-900 leading-tight truncate">{c.box_code}</div>
          <div className="text-[10px] sm:text-[11px] text-slate-500 truncate">{rollsText(c.stored)}</div>
          <div className={cx("text-[10px] sm:text-[11px] font-semibold truncate", T.text)}>{tone === "never" ? "Sin auditoría" : accText(acc)}</div>
        </>
      ) : <div className="text-xs text-slate-400 mt-2">Vacío</div>}
    </button>
  );
}

// Details of one cell, its neighbours and last audits.
function CellDrawer({ sel, mode, at, onClose, onPick, onAudit, onStartAudit }) {
  const c = sel?.c;
  const d = sel?.d;
  const near = c ? [
    ["Arriba", ArrowUp, at(d, c.level + 1, c.slot)],
    ["Abajo", ArrowDown, at(d, c.level - 1, c.slot)],
    ["Izquierda", ArrowLeft, at(d, c.level, c.slot - 1)],
    ["Derecha", ArrowRight, at(d, c.level, c.slot + 1)],
  ] : [];
  return (
    <Drawer open={!!c} onClose={onClose}
      title={c ? (c.box_code ? `Contenedor ${c.box_code}` : `Lugar ${c.location_code} · vacío`) : ""}
      subtitle={c ? `Rack ${d.code} · Lugar ${c.location_code} · ${levelName(c.level, d.levels)} · Posición ${c.slot}` : ""}>
      {c && (
        <div className="p-5 space-y-5">
          {c.box_id && (
            <div className="grid grid-cols-3 gap-2 text-center">
              {[["Rollos", c.stored == null ? "—" : num(c.stored)], ["Yardas", c.yards == null ? "—" : num(c.yards, 1)], ["Auditorías CI (90 d)", num(c.ci_audits_90)]].map(([l, v]) => (
                <div key={l} className="rounded-xl bg-slate-50 py-2.5">
                  <div className="text-lg font-semibold tabular-nums">{v}</div>
                  <div className="text-[11px] text-slate-500">{l}</div>
                </div>
              ))}
            </div>
          )}

          <div>
            <div className="text-sm font-semibold text-slate-800 mb-2">Alrededor</div>
            <div className="grid grid-cols-2 gap-2">
              {near.map(([label, Icon, n]) => (
                <button key={label} disabled={!n} onClick={() => n && onPick(n)}
                  className="rounded-xl ring-1 ring-slate-200 px-3 py-2 text-left hover:bg-slate-50 disabled:opacity-50 disabled:hover:bg-transparent">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500"><Icon className="w-3.5 h-3.5" />{label}</div>
                  <div className="font-mono font-semibold text-slate-900">{n ? n.box_code || "Vacío" : "—"}</div>
                  {n && <div className="text-[11px] text-slate-500">{n.location_code}{n.box_id ? ` · ${rollsText(n.stored)}` : ""}</div>}
                </button>
              ))}
            </div>
          </div>

          {c.box_id && (
            <div className="space-y-2">
              <div className="text-sm font-semibold text-slate-800">Últimas auditorías</div>
              {[["Control interno", c.ci_audit_id, c.ci_audit_code, c.ci_kind, c.ci_accuracy, c.ci_finished_at, c.ci_audit_viewable],
                ["Cualquier equipo", c.audit_id, c.audit_code, c.audit_kind, c.accuracy, c.finished_at, c.audit_viewable]].map(([l, id, code, kind, acc, when, viewable]) => {
                // Control interno opens only its own audits: the server flags the others
                // (viewable === false). undefined = older server, keep the old behaviour.
                const canOpen = !!id && viewable !== false;
                return (
                  <button key={l} disabled={!canOpen} onClick={() => canOpen && onAudit(id)}
                    title={id && !canOpen ? "La hizo otro usuario: solo puede abrir sus propias auditorías" : undefined}
                    className="w-full rounded-xl ring-1 ring-slate-200 px-3 py-2.5 flex items-center gap-3 text-left hover:bg-slate-50 disabled:hover:bg-transparent disabled:cursor-default">
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs text-slate-500">{l}</span>
                      <span className="block text-sm text-slate-800">
                        {id ? <><span className={cx("font-mono font-semibold", canOpen ? "text-indigo-700" : "text-slate-500")}>{code || "—"}</span> · {KIND_LABEL[kind] || kind} · {fmtDateTime(when)}</> : "Nunca auditado"}
                      </span>
                      {id && !canOpen && <span className="block text-[11px] text-slate-400">Hecha por otro usuario · no se puede abrir</span>}
                    </span>
                    {id && <Pill tone={accTone(acc)}>{accText(acc)}</Pill>}
                  </button>
                );
              })}
              {(c.missing || 0) + (c.extra || 0) + (c.unknown || 0) > 0 && (
                <div className="text-xs text-slate-500">Última auditoría: {num(c.missing)} no presente(s) · {num((c.extra || 0) + (c.unknown || 0))} sobrante(s)</div>
              )}
            </div>
          )}
          {c.box_id && onStartAudit && (
            <div className="space-y-1.5">
              <button onClick={() => onStartAudit(c.box_id)}
                className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white hover:bg-indigo-700">
                <ScanLine className="w-4 h-4" />Auditoría espontánea
              </button>
              <p className="text-[11px] text-slate-500">Abre la auditoría de {c.box_code}; después escanee cada rollo que esté dentro.</p>
            </div>
          )}
          <p className="text-[11px] text-slate-400">Colores según la {mode === "ci" ? "última auditoría de control interno" : "última auditoría de cualquier equipo"}.</p>
        </div>
      )}
    </Drawer>
  );
}