import { useState, useEffect, useLayoutEffect, useMemo, useRef, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import axios from 'axios';
import {
  ComposedChart, Bar, Line, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ResponsiveContainer
} from 'recharts';
import NavDashboard from '../components/NavDashboard';

// ---------------------------------------------------------------------------
// Settings
// ---------------------------------------------------------------------------
const REFRESH_MS = 60_000;          // one request per minute, only for today
const PRODUCTION_START = '08:00:00';
const PRODUCTION_END = '17:36:00';  // after this, daily efficiency replaces RT

// Palette (matches the reference board: white cards, efficiency colours)
const C = {
  floor: '#F2F4F7',
  panel: '#FFFFFF',
  ink: '#111827',
  muted: '#6B7280',
  rule: '#E5E7EB',
  track: '#E5E7EB',
  box: '#F7F8FA',
  label: '#1E3A8A',
};

// Card colour follows efficiency, like the reference design.
const EFF_BANDS = [
  { key: 'alta',    label: 'Alta',    range: '70% o más', min: 70,        color: '#4C9F1A' },
  { key: 'media',   label: 'Media',   range: '60–69%',    min: 60,        color: '#D18E00' },
  { key: 'baja',    label: 'Baja',    range: '40–59%',    min: 40,        color: '#F05A12' },
  { key: 'critica', label: 'Crítica', range: 'menos de 40%', min: -Infinity, color: '#E0182D' },
];
const effBand = (e) => EFF_BANDS.find((b) => (Number(e) || 0) >= b.min);

// Variance status (still shown in the detail panel).
const STATUS = {
  critico:     { label: 'Crítico',      color: '#E0182D' },
  atrasado:    { label: 'Atrasado',     color: '#F05A12' },
  enRuta:      { label: 'En ruta',      color: '#4C9F1A' },
  adelantado:  { label: 'Adelantado',   color: '#1F7383' },
  superando:   { label: 'Superando',    color: '#2B58A3' },
  sinObjetivo: { label: 'Sin objetivo', color: '#7B8691' },
};

// ---------------------------------------------------------------------------
// Formatting
// ---------------------------------------------------------------------------
const localYMD = (d = new Date()) =>
  `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;

const fmtInt = (n) => Math.round(Number(n) || 0).toLocaleString('es-MX');
const fmtPct = (n) =>
  `${(Number(n) || 0).toLocaleString('es-MX', { minimumFractionDigits: 1, maximumFractionDigits: 1 })}%`;
const fmtSigned = (n) => {
  const v = Math.round(Number(n) || 0);
  if (v > 0) return `+${fmtInt(v)}`;
  if (v < 0) return `−${fmtInt(-v)}`;
  return '0';
};
const fmtTime = (d) => d?.toLocaleTimeString('es-MX', { hour: '2-digit', minute: '2-digit' }) ?? '';
const fmtDateLong = (ymd) =>
  new Date(`${ymd}T12:00:00`).toLocaleDateString('es-MX', { weekday: 'long', day: 'numeric', month: 'long' });

const effColor = (e) => effBand(e).color;

const getStatusKey = (variancePct, target) => {
  if (!(target > 0)) return 'sinObjetivo';
  if (variancePct < -15) return 'critico';
  if (variancePct < -5) return 'atrasado';
  if (variancePct <= 5) return 'enRuta';
  if (variancePct <= 15) return 'adelantado';
  return 'superando';
};

// ---------------------------------------------------------------------------
// Production maths (same rules as before)
//
// Same style / different colour = one crew: target and capacity count ONCE
// per style; production (finished garments) sums across every colour.
// ---------------------------------------------------------------------------
const sumTargetByStyle = (runs, getTarget) => {
  const byStyle = new Map();
  for (const run of runs || []) {
    const t = Number(getTarget(run)) || 0;
    if (!(t > 0) || !isFinite(t)) continue;
    const key = String(run.style ?? '');
    byStyle.set(key, Math.max(byStyle.get(key) || 0, t));
  }
  let total = 0;
  for (const v of byStyle.values()) total += v;
  return total;
};

const isProductionEnded = (date, now) => now >= new Date(`${date}T${PRODUCTION_END}`);

const runEndTime = (run, date) => {
  const ends = (run.slotEnds || [])
    .map((e) => new Date(`${date}T${e}`))
    .filter((d) => !Number.isNaN(d.getTime()));
  return ends.length
    ? new Date(Math.max(...ends.map((d) => d.getTime())))
    : new Date(`${date}T${PRODUCTION_END}`);
};

const capacityMinutes = (run) =>
  run.operatorsCount > 0 && run.workingHours > 0 && run.samMinutes > 0
    ? run.operatorsCount * run.workingHours * 60
    : 0;

const realtimeTarget = (run, date, now) => {
  const total = run.targetPcs || 0;
  if (isProductionEnded(date, now)) return total;
  const start = new Date(`${date}T${PRODUCTION_START}`);
  const end = runEndTime(run, date);
  if (now < start) return 0;
  if (now >= end) return total;
  const span = end - start;
  if (!(span > 0)) return 0;
  return Math.min(Math.round(total * ((now - start) / span) * 100) / 100, total);
};

// null = production over, show daily efficiency instead.
const realtimeEfficiency = (run, date, now) => {
  if (isProductionEnded(date, now)) return null;
  const start = new Date(`${date}T${PRODUCTION_START}`);
  const end = runEndTime(run, date);
  if (now < start) return 0;
  if (now >= end) return null;
  const elapsedMin = Math.min((now - start) / 60000, (end - start) / 60000);
  const available = (run.operatorsCount || 0) * elapsedMin;
  if (!(available > 0)) return 0;
  return Math.round(((run.finished * (run.samMinutes || 0)) / available) * 100 * 100) / 100;
};

function buildCrew(style, runs, date, now) {
  const sewed = runs.reduce((s, r) => s + r.finished, 0);
  const rtTarget = runs.reduce((m, r) => Math.max(m, realtimeTarget(r, date, now)), 0);
  const fullTarget = runs.reduce((m, r) => Math.max(m, r.targetPcs || 0), 0);
  const samOutput = runs.reduce((s, r) => s + r.finished * (r.samMinutes || 0), 0);
  const capacity = runs.reduce((m, r) => Math.max(m, capacityMinutes(r)), 0);
  const dailyEff = capacity > 0 ? (samOutput / capacity) * 100 : 0;

  const rtValid = runs
    .map((r) => ({ e: realtimeEfficiency(r, date, now), t: realtimeTarget(r, date, now) }))
    .filter((x) => x.e !== null && x.t > 0);
  const rtNum = rtValid.reduce((s, x) => s + x.e * x.t, 0);
  const rtDen = rtValid.length ? Math.max(...rtValid.map((x) => x.t)) : 0;
  const rtEff = rtDen > 0 ? rtNum / rtDen : null;

  const colors = runs.map((r) => r.color).filter(Boolean);
  const variance = sewed - rtTarget;
  const variancePct = rtTarget > 0 ? (variance / rtTarget) * 100 : 0;

  return {
    style,
    colors,
    label: colors.length ? `${style} · ${colors.join(' / ')}` : style,
    runs: runs.map((r) => ({ id: r.id, color: r.color, workOrderNo: r.workOrderNo })),
    operators: runs.reduce((m, r) => Math.max(m, r.operatorsCount || 0), 0),
    sewed,
    rtTarget,
    fullTarget,
    dailyEff,
    rtEff,
    variance,
    variancePct,
    status: getStatusKey(variancePct, rtTarget),
  };
}

function buildModel(runs, assignments, date, now) {
  const ended = isProductionEnded(date, now);

  const byLine = new Map();
  for (const run of runs) {
    const key = String(run.lineNo);
    if (!byLine.has(key)) byLine.set(key, []);
    byLine.get(key).push(run);
  }

  const lines = [...byLine.entries()].map(([lineNo, lineRuns]) => {
    const crewMap = new Map();
    for (const r of lineRuns) {
      const k = String(r.style ?? '');
      if (!crewMap.has(k)) crewMap.set(k, []);
      crewMap.get(k).push(r);
    }
    const crews = [...crewMap.entries()]
      .map(([style, rs]) => buildCrew(style, rs, date, now))
      .sort((a, b) => a.style.localeCompare(b.style));

    const sewed = lineRuns.reduce((s, r) => s + r.finished, 0);
    const rtTarget = sumTargetByStyle(lineRuns, (r) => realtimeTarget(r, date, now));
    const fullTarget = sumTargetByStyle(lineRuns, (r) => r.targetPcs);
    const samOutput = lineRuns.reduce((s, r) => s + r.finished * (r.samMinutes || 0), 0);
    const capacity = sumTargetByStyle(lineRuns, capacityMinutes);
    const dailyEff = capacity > 0 ? (samOutput / capacity) * 100 : 0;

    const rtValid = lineRuns.filter(
      (r) => realtimeEfficiency(r, date, now) !== null && realtimeTarget(r, date, now) > 0
    );
    const rtNum = rtValid.reduce(
      (s, r) => s + realtimeEfficiency(r, date, now) * realtimeTarget(r, date, now), 0
    );
    const rtDen = sumTargetByStyle(rtValid, (r) => realtimeTarget(r, date, now));
    // RT efficiency while the line is running; daily once it has finished
    // (or the day is over), shown with the label "Diario".
    const hasRt = !ended && rtDen > 0;
    const rtEff = rtDen > 0 ? rtNum / rtDen : 0;
    const displayEff = hasRt ? rtEff : dailyEff;
    const effLabel = hasRt ? 'RT' : 'Diario';

    const workOrders = [...new Set(lineRuns.map((r) => r.workOrderNo).filter(Boolean))];
    const styleLabel = crews.length === 1 ? crews[0].label : crews.map((c) => c.style).join(' / ');

    const variance = sewed - rtTarget;
    const variancePct = rtTarget > 0 ? (variance / rtTarget) * 100 : 0;

    return {
      lineNo,
      crews,
      sewed,
      rtTarget,
      fullTarget,
      dailyEff,
      rtEff,
      displayEff,
      effLabel,
      band: effBand(displayEff).key,
      workOrders,
      styleLabel,
      variance,
      variancePct,
      status: getStatusKey(variancePct, rtTarget),
      operators: crews.reduce((s, c) => s + c.operators, 0),
      assignments: assignments.filter((a) => String(a.line_no) === lineNo),
    };
  });

  lines.sort((a, b) => (parseInt(a.lineNo, 10) || 0) - (parseInt(b.lineNo, 10) || 0));

  // Plant totals
  const totalTarget = lines.reduce((s, l) => s + l.fullTarget, 0);
  const totalRtTarget = lines.reduce((s, l) => s + l.rtTarget, 0);
  const totalSewed = lines.reduce((s, l) => s + l.sewed, 0);

  let rtNum = 0;
  const rtDenByLineStyle = new Map();
  for (const r of runs) {
    const e = realtimeEfficiency(r, date, now);
    const t = realtimeTarget(r, date, now);
    if (e === null || !(t > 0)) continue;
    rtNum += e * t;
    const k = `${r.lineNo}||${r.style ?? ''}`;
    rtDenByLineStyle.set(k, Math.max(rtDenByLineStyle.get(k) || 0, t));
  }
  const rtDen = [...rtDenByLineStyle.values()].reduce((a, b) => a + b, 0);
  const plantRtEff = rtDen > 0 ? rtNum / rtDen : 0;

  const samOut = runs.reduce((s, r) => s + r.finished * (r.samMinutes || 0), 0);
  const capByLineStyle = new Map();
  for (const r of runs) {
    const k = `${r.lineNo}||${r.style ?? ''}`;
    const cap = (r.operatorsCount || 0) * (r.workingHours || 0) * 60;
    capByLineStyle.set(k, Math.max(capByLineStyle.get(k) || 0, cap));
  }
  const cap = [...capByLineStyle.values()].reduce((a, b) => a + b, 0);
  const plantDailyEff = cap > 0 ? (samOut / cap) * 100 : 0;

  const counts = {};
  for (const l of lines) counts[l.band] = (counts[l.band] || 0) + 1;

  return {
    ended,
    lines,
    counts,
    totals: {
      totalTarget,
      totalRtTarget,
      totalSewed,
      variance: totalSewed - totalRtTarget,
      rtEff: plantRtEff,
      dailyEff: plantDailyEff,
      achievement: totalTarget > 0 ? (totalSewed / totalTarget) * 100 : 0,
      dayProgress: totalTarget > 0 ? (totalRtTarget / totalTarget) * 100 : 0,
    },
  };
}

// ---------------------------------------------------------------------------
// Fit every line tile on screen: pick the column count whose tiles are big
// enough and closest to a comfortable shape. Falls back to scrolling only
// when the screen is truly too small (phones).
// ---------------------------------------------------------------------------
function useFitGrid(el, count, { minW = 190, minH = 78, gap = 10, maxRowH = 215 } = {}) {
  const [layout, setLayout] = useState({ cols: 4, fits: true, rowH: 150 });

  useLayoutEffect(() => {
    if (!el) return undefined;
    const calc = () => {
      const W = el.clientWidth;
      const H = el.clientHeight;
      if (!W || !count) return;
      if (window.innerWidth < 1024) {
        setLayout({ cols: W < 520 ? 1 : 2, fits: false, rowH: 186 });
        return;
      }
      let best = null;
      for (let c = 1; c <= count; c += 1) {
        const r = Math.ceil(count / c);
        const w = (W - gap * (c - 1)) / c;
        const h = (H - gap * (r - 1)) / r;
        if (w < minW) break;
        if (h < minH) continue;
        const score = Math.abs(Math.log((w / Math.min(h, maxRowH)) / 1.3));
        if (!best || score < best.score) best = { cols: c, rowH: Math.min(h, maxRowH), score };
      }
      if (best) setLayout({ cols: best.cols, fits: true, rowH: Math.floor(best.rowH) });
      else setLayout({ cols: Math.max(1, Math.floor((W + gap) / (minW + gap))), fits: false, rowH: minH });
    };
    calc();
    const ro = new ResizeObserver(calc);
    ro.observe(el);
    window.addEventListener('resize', calc);
    return () => { ro.disconnect(); window.removeEventListener('resize', calc); };
  }, [el, count, minW, minH, gap, maxRowH]);

  return layout;
}

// ---------------------------------------------------------------------------
// Pieces
// ---------------------------------------------------------------------------
function ProgressBar({ value, target, marker, color, height = 6, label }) {
  const pct = target > 0 ? Math.min(value / target, 1) * 100 : 0;
  const markPct = target > 0 && marker != null ? Math.min(marker / target, 1) * 100 : null;
  return (
    <div
      role="img"
      aria-label={label}
      className="relative w-full rounded-full"
      style={{ height, background: C.track }}
    >
      <div className="sd-grow absolute inset-y-0 left-0 rounded-full" style={{ width: `${pct}%`, background: color }} />
      {markPct != null && (
        <div
          className="absolute"
          style={{ left: `calc(${markPct}% - 1px)`, top: -3, bottom: -3, width: 2, background: C.ink, borderRadius: 1 }}
        />
      )}
    </div>
  );
}

function Kpi({ label, value, sub, valueColor }) {
  return (
    <div
      className="min-w-0 rounded-lg px-1.5 py-1.5 xl:px-3 xl:py-2.5 text-center"
      style={{ background: C.panel, border: `1px solid ${C.rule}`, boxShadow: '0 1px 2px rgba(17,24,39,.05)' }}
    >
      <p className="text-[11px] xl:text-xs font-semibold tracking-wide truncate" style={{ color: C.label }}>{label}</p>
      <p className="sd-num text-lg xl:text-2xl leading-tight truncate" style={{ color: valueColor || C.ink }}>{value}</p>
      {sub && <p className="text-[11px] xl:text-xs leading-tight truncate" style={{ color: C.muted }}>{sub}</p>}
    </div>
  );
}

function Variance({ value, pct, small, noPct }) {
  const up = value > 0;
  const down = value < 0;
  const color = up ? '#16A34A' : down ? '#E0182D' : C.muted;
  return (
    <span className={`sd-mono whitespace-nowrap font-bold ${small ? 'text-xs' : 'text-sm'}`} style={{ color }}>
      {up ? '↑+' : down ? '↓' : ''}{fmtInt(Math.abs(value))}
      {!noPct && <span className="font-normal ml-0.5" style={{ fontSize: '0.7em' }}>({Math.round(Math.abs(pct))}%)</span>}
    </span>
  );
}

function WoChip({ wo }) {
  return (
    <span className="sd-mono truncate rounded px-1.5 py-0.5 text-[11px]" style={{ background: '#EEF0F3', color: '#374151' }}>
      {wo}
    </span>
  );
}

function LineTile({ line, ended, rowH, onOpen, active }) {
  const band = effBand(line.displayEff);
  const size = rowH >= 192 ? 'full' : rowH >= 140 ? 'compact' : 'tight';
  const targetLabel = ended ? 'Meta' : 'Obj RT';
  const wos = line.workOrders;

  return (
    <button
      type="button"
      onClick={() => onOpen(line.lineNo)}
      className="sd-tile sd-tile-rows relative flex flex-col text-left rounded-lg overflow-hidden w-full"
      style={{
        height: '100%',
        background: C.panel,
        border: `1px solid ${band.color}`,
        borderLeft: `4px solid ${band.color}`,
        boxShadow: active ? `0 0 0 2px ${C.ink}` : '0 1px 2px rgba(17,24,39,.06)',
        padding: size === 'tight' ? '6px 9px' : '9px 11px',
        gap: size === 'tight' ? 3 : 6,
      }}
      aria-label={`Línea ${line.lineNo}. Eficiencia ${line.effLabel} ${fmtPct(line.displayEff)}. Cosido ${fmtInt(line.sewed)} de ${fmtInt(line.rtTarget)}. Ver detalle.`}
    >
      {/* Line, work order, status dot */}
      <div className="flex items-center gap-1.5 w-full min-w-0">
        <span className="sd-num text-base leading-none" style={{ color: C.ink }}>L{line.lineNo}</span>
        {size === 'tight' ? (
          <span className="text-xs truncate" style={{ color: '#374151' }}>{line.styleLabel}</span>
        ) : wos.length > 0 && (
          <>
            <span className="text-[11px] font-semibold" style={{ color: C.muted }}>WO</span>
            <WoChip wo={wos[0]} />
            {wos.length > 1 && <span className="text-[11px] font-semibold" style={{ color: C.muted }}>+{wos.length - 1}</span>}
          </>
        )}
        <span
          aria-hidden
          className="ml-auto shrink-0 rounded-full"
          style={{ width: 10, height: 10, background: band.color, boxShadow: `0 0 0 3px ${band.color}2E` }}
        />
      </div>

      {size !== 'tight' && (
        <p className="text-xs font-medium truncate w-full" style={{ color: '#374151' }} title={line.crews.map((c) => c.label).join('\n')}>
          {line.styleLabel}
        </p>
      )}

      {/* Efficiency */}
      <div className="w-full">
        <div className="flex items-baseline justify-between">
          <span className="text-[11px]" style={{ color: C.muted }}>{line.effLabel}</span>
          <span className="sd-num text-base leading-none" style={{ color: band.color }}>{fmtPct(line.displayEff)}</span>
        </div>
        <div className="mt-1 w-full rounded-full" style={{ height: size === 'tight' ? 5 : 7, background: C.track }}>
          <div className="sd-grow h-full rounded-full" style={{ width: `${Math.min(line.displayEff, 100)}%`, background: band.color }} />
        </div>
      </div>

      {/* Target vs sewn */}
      {size === 'full' ? (
        <>
          <div className="grid grid-cols-2 gap-1.5 w-full">
            {[[targetLabel, line.rtTarget], ['Cosido', line.sewed]].map(([k, v]) => (
              <div key={k} className="rounded-md px-2 py-1.5" style={{ background: C.box }}>
                <p className="text-[11px]" style={{ color: C.muted }}>{k}</p>
                <p className="sd-num text-base leading-tight" style={{ color: C.ink }}>{fmtInt(v)}</p>
              </div>
            ))}
          </div>
          <div className="mt-auto flex items-center justify-between w-full pt-1.5" style={{ borderTop: `1px solid ${C.rule}` }}>
            <span className="text-[11px]" style={{ color: C.muted }}>Var</span>
            <Variance value={line.variance} pct={line.variancePct} />
          </div>
        </>
      ) : size === 'compact' ? (
        <div className="mt-auto grid grid-cols-3 gap-1.5 w-full">
          {[[targetLabel, fmtInt(line.rtTarget)], ['Cosido', fmtInt(line.sewed)]].map(([k, v]) => (
            <div key={k} className="rounded-md px-2 py-1" style={{ background: C.box }}>
              <p className="text-[11px] leading-tight" style={{ color: C.muted }}>{k}</p>
              <p className="sd-num text-sm leading-tight" style={{ color: C.ink }}>{v}</p>
            </div>
          ))}
          <div className="rounded-md px-2 py-1 text-right" style={{ background: C.box }}>
            <p className="text-[11px] leading-tight" style={{ color: C.muted }}>Var</p>
            <Variance value={line.variance} pct={line.variancePct} small />
          </div>
        </div>
      ) : (
        <div className="mt-auto flex items-center justify-between gap-2 w-full text-xs" style={{ color: C.muted }}>
          <span className="whitespace-nowrap">
            {ended ? 'Meta' : 'Obj'} <b className="sd-num text-sm" style={{ color: C.ink }}>{fmtInt(line.rtTarget)}</b>
          </span>
          <span className="whitespace-nowrap">
            Cosido <b className="sd-num text-sm" style={{ color: C.ink }}>{fmtInt(line.sewed)}</b>
          </span>
          <Variance value={line.variance} pct={line.variancePct} small noPct />
        </div>
      )}
    </button>
  );
}

function Segmented({ value, onChange, options, label }) {
  return (
    <div role="group" aria-label={label} className="inline-flex rounded-md p-0.5" style={{ background: C.track }}>
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          aria-pressed={value === o.value}
          className="px-3 py-1 text-sm rounded"
          style={{
            background: value === o.value ? C.panel : 'transparent',
            color: value === o.value ? C.ink : C.muted,
            fontWeight: value === o.value ? 600 : 500,
          }}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

function StatBox({ label, value, color }) {
  return (
    <div className="rounded-md px-3 py-2" style={{ background: C.floor }}>
      <p className="text-xs" style={{ color: C.muted }}>{label}</p>
      <p className="sd-num text-xl" style={{ color: color || C.ink }}>{value}</p>
    </div>
  );
}

function AssignmentRow({ a, showLine }) {
  return (
    <li className="py-2 flex items-start justify-between gap-3 text-sm" style={{ borderTop: `1px solid ${C.rule}` }}>
      <div className="min-w-0">
        {showLine && <p className="font-semibold" style={{ color: C.ink }}>Línea {a.line_no}</p>}
        <p style={{ color: C.ink }}>
          Op. {a.target_operator_no}{a.target_operator_name ? ` (${a.target_operator_name})` : ''} ayuda a
          Op. {a.source_operator_no}{a.source_operator_name ? ` (${a.source_operator_name})` : ''}
        </p>
      </div>
      <span className="sd-num whitespace-nowrap" style={{ color: C.ink }}>
        {fmtInt(a.total_helped_pieces)} pzs
      </span>
    </li>
  );
}

function SidePanel({ open, title, subtitle, accent, onClose, wide, children }) {
  const ref = useRef(null);
  useEffect(() => {
    if (!open) return undefined;
    ref.current?.focus();
    const onKey = (e) => { if (e.key === 'Escape') onClose(); };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;
  return (
    <div className="fixed inset-0 flex justify-end" style={{ zIndex: 1000 }}>
      <div className="absolute inset-0" style={{ background: 'rgba(23,32,42,0.35)' }} onClick={onClose} aria-hidden />
      <aside
        ref={ref}
        tabIndex={-1}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        className={`sd-panel relative h-full w-full ${wide ? 'max-w-4xl' : 'max-w-md'} flex flex-col outline-none`}
        style={{ background: C.panel, borderLeft: `8px solid ${accent || C.ink}` }}
      >
        <header className="flex items-start justify-between gap-3 px-5 py-4" style={{ borderBottom: `1px solid ${C.rule}` }}>
          <div>
            <h2 className="sd-num text-2xl" style={{ color: C.ink }}>{title}</h2>
            {subtitle && <p className="text-sm font-semibold" style={{ color: accent || C.muted }}>{subtitle}</p>}
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Cerrar panel"
            className="shrink-0 inline-flex items-center gap-2 px-4 py-2 text-sm font-semibold rounded-md"
            style={{ background: C.ink, color: '#fff' }}
          >
            <svg aria-hidden width="14" height="14" viewBox="0 0 14 14" fill="none">
              <path d="M2 2l10 10M12 2L2 12" stroke="currentColor" strokeWidth="2" strokeLinecap="round" />
            </svg>
            Cerrar
          </button>
        </header>
        <div className="flex-1 overflow-y-auto px-5 py-4">{children}</div>
      </aside>
    </div>
  );
}

function LineSummary({ line, ended, date, navigate }) {
  return (
    <>
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
        <StatBox label="Cosido" value={fmtInt(line.sewed)} />
        <StatBox label={ended ? 'Meta del día' : 'Esperado a esta hora'} value={fmtInt(line.rtTarget)} />
        <StatBox
          label="Diferencia"
          value={fmtSigned(line.variance)}
          color={line.variance < 0 ? STATUS.critico.color : line.variance > 0 ? STATUS.enRuta.color : C.ink}
        />
        <StatBox label={ended ? 'Eficiencia del día' : 'Eficiencia ahora'} value={fmtPct(line.displayEff)} color={effColor(line.displayEff)} />
      </div>

      <h3 className="mt-6 mb-2 text-sm font-semibold" style={{ color: C.ink }}>
        {line.crews.length === 1 ? 'Estilo en producción' : `${line.crews.length} estilos en producción`}
      </h3>

      <ul className="grid gap-3 sm:grid-cols-2">
        {line.crews.map((crew) => {
          const cs = STATUS[crew.status];
          const eff = ended ? crew.dailyEff : (crew.rtEff ?? crew.dailyEff);
          return (
            <li key={crew.style} className="rounded-lg p-3" style={{ border: `1px solid ${C.rule}` }}>
              <div className="flex items-baseline justify-between gap-2">
                <p className="font-semibold truncate" style={{ color: C.ink }}>{crew.label}</p>
                <span className="text-sm font-semibold whitespace-nowrap" style={{ color: cs.color }}>{cs.label}</span>
              </div>
              {crew.runs.some((r) => r.workOrderNo) && (
                <div className="mt-1 flex flex-wrap items-center gap-1">
                  <span className="text-[11px] font-semibold" style={{ color: C.muted }}>WO</span>
                  {[...new Set(crew.runs.map((r) => r.workOrderNo).filter(Boolean))].map((wo) => <WoChip key={wo} wo={wo} />)}
                </div>
              )}
              <div className="mt-2">
                <ProgressBar
                  value={crew.sewed}
                  target={crew.fullTarget}
                  marker={ended ? null : crew.rtTarget}
                  color={cs.color}
                  label={`${fmtInt(crew.sewed)} de ${fmtInt(crew.fullTarget)} piezas del día`}
                />
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-x-3 gap-y-2 text-sm">
                {[
                  ['Cosido', fmtInt(crew.sewed)],
                  [ended ? 'Meta' : 'Esperado', fmtInt(crew.rtTarget)],
                  ['Diferencia', fmtSigned(crew.variance)],
                  ['Meta del día', fmtInt(crew.fullTarget)],
                  ['Operadores', fmtInt(crew.operators)],
                  ['Eficiencia', fmtPct(eff)],
                ].map(([k, v]) => (
                  <div key={k}>
                    <dt className="text-xs" style={{ color: C.muted }}>{k}</dt>
                    <dd className="sd-num text-base" style={{ color: k === 'Eficiencia' ? effColor(eff) : C.ink }}>{v}</dd>
                  </div>
                ))}
              </dl>
              <div className="mt-3 flex flex-wrap gap-2">
                {crew.runs.map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => navigate(`/admin-dashboard?line=${line.lineNo}&date=${date}&runId=${r.id}`)}
                    className="px-3 py-1.5 text-sm font-semibold rounded-md"
                    style={{ background: C.ink, color: '#fff' }}
                  >
                    {crew.runs.length > 1 && r.color ? `Ver hora por hora, ${r.color}` : 'Ver hora por hora'}
                  </button>
                ))}
              </div>
            </li>
          );
        })}
      </ul>

      {line.assignments.length > 0 && (
        <>
          <h3 className="mt-6 mb-1 text-sm font-semibold" style={{ color: C.ink }}>Ayudas en esta línea</h3>
          <ul>{line.assignments.map((a, i) => <AssignmentRow key={i} a={a} />)}</ul>
        </>
      )}
    </>
  );
}

// ---------------------------------------------------------------------------
// Operator detail (same rules as the "Detalle por hora" page, AdminDashboard)
// Loaded only when a line's panel is open: 1 request per style/colour run.
// ---------------------------------------------------------------------------
const SEVERITY_ORDER = { HIGH: 0, MEDIUM: 1, LOW: 2 };
const SEVERITY = {
  HIGH:   { label: 'Alta',  color: '#E0182D', tint: '#FFF1F2' },
  MEDIUM: { label: 'Media', color: '#D18E00', tint: '#FFF8E6' },
};
const sumValues = (obj) => Object.values(obj || {}).reduce((s, q) => s + (parseFloat(q) || 0), 0);

function buildOperatorRows(data) {
  const rows = [];
  for (const group of data?.operations || []) {
    const op = group.operator || {};
    for (const o of group.operations || []) {
      const sewed = sumValues(o.sewed_data);
      const cap = Number(o.capacity_per_hour || 0);
      rows.push({
        key: `${op.operator_no}-${o.id ?? o.operation_name}`,
        operatorNo: op.operator_no,
        operatorName: op.operator_name || `Operador ${op.operator_no}`,
        operationName: o.operation_name,
        totalSewed: sewed,
        plannedQty: sumValues(o.stitched_data),
        capacityPerHour: cap,
        efficiency: cap > 0 ? sewed / cap : 0, // same ratio the detail page uses
      });
    }
  }
  return rows;
}

// Line target expected by now for this run (the detail page applies it to every operation).
function runRealtimeTarget(data, date, now) {
  const total = Number(data?.run?.target_pcs || 0);
  const start = new Date(`${date}T${PRODUCTION_START}`);
  const ends = (data?.slots || [])
    .map((sl) => new Date(`${date}T${sl.slot_end}`))
    .filter((d) => !Number.isNaN(d.getTime()));
  const end = ends.length ? new Date(Math.max(...ends.map((d) => d.getTime()))) : new Date(`${date}T${PRODUCTION_END}`);
  if (now < start) return 0;
  if (now >= end) return total;
  const span = end - start;
  return span > 0 ? Math.min(Math.round(total * ((now - start) / span) * 100) / 100, total) : 0;
}

function buildAlerts(rows, rt) {
  const list = [];
  for (const r of rows) {
    const variance = r.totalSewed - rt;
    const eff = r.efficiency;
    const who = `Operador ${r.operatorNo} (${r.operatorName})`;
    const base = { operatorNo: r.operatorNo, operationName: r.operationName, efficiency: eff, variance };
    if (variance < 0 && Math.abs(variance) > rt * 0.1) {
      list.push({ ...base, key: `v-${r.key}`, severity: Math.abs(variance) > rt * 0.3 ? 'HIGH' : 'MEDIUM',
        message: `${who} está ${fmtInt(Math.abs(variance))} piezas debajo del objetivo en tiempo real para ${r.operationName}` });
    }
    if (eff < 0.6 && eff > 0) {
      list.push({ ...base, key: `e-${r.key}`, severity: 'HIGH',
        message: `${who} tiene una eficiencia muy baja de ${fmtPct(eff * 100)} para ${r.operationName}` });
    }
    if (eff >= 0.6 && eff < 0.8) {
      list.push({ ...base, key: `w-${r.key}`, severity: 'MEDIUM',
        message: `${who} tiene baja eficiencia de ${fmtPct(eff * 100)} para ${r.operationName}` });
    }
    if (r.totalSewed === 0 && rt > 0) {
      list.push({ ...base, key: `z-${r.key}`, severity: 'HIGH',
        message: `${who} tiene producción cero para ${r.operationName} (se esperaban ${fmtInt(rt)} piezas)` });
    }
    if (variance < 0 && Math.abs(variance) > rt * 0.5) {
      list.push({ ...base, key: `c-${r.key}`, severity: 'HIGH',
        message: `CRÍTICO: ${who} está ${fmtPct((Math.abs(variance) / rt) * 100)} debajo del objetivo en tiempo real para ${r.operationName}` });
    }
  }
  return list.sort((x, y) => SEVERITY_ORDER[x.severity] - SEVERITY_ORDER[y.severity]);
}

const opEffColor = (e) => (e >= 1 ? '#15803D' : e >= 0.8 ? '#1D4ED8' : '#B45309');

function OperatorTable({ rows, rt, alerts }) {
  const [onlyAlerts, setOnlyAlerts] = useState(false);
  const worstByOperator = useMemo(() => {
    const m = new Map();
    for (const a of alerts) {
      const cur = m.get(a.operatorNo);
      if (!cur || SEVERITY_ORDER[a.severity] < SEVERITY_ORDER[cur]) m.set(a.operatorNo, a.severity);
    }
    return m;
  }, [alerts]);
  const shown = onlyAlerts ? rows.filter((r) => worstByOperator.has(r.operatorNo)) : rows;

  return (
    <>
      <div className="flex items-center justify-between gap-2 mb-2">
        <p className="text-sm" style={{ color: C.muted }}>
          {rows.length} operaciones. Meta de línea a esta hora: <b style={{ color: C.ink }}>{fmtInt(rt)}</b> piezas
        </p>
        <label className="inline-flex items-center gap-2 text-sm cursor-pointer" style={{ color: C.ink }}>
          <input type="checkbox" checked={onlyAlerts} onChange={(e) => setOnlyAlerts(e.target.checked)} />
          Solo con alerta
        </label>
      </div>
      <div className="overflow-x-auto rounded-lg" style={{ border: `1px solid ${C.rule}` }}>
        <table className="min-w-full text-sm">
          <thead style={{ background: C.box }}>
            <tr className="text-left text-xs" style={{ color: C.muted }}>
              <th className="px-3 py-2 font-semibold">Operador</th>
              <th className="px-3 py-2 font-semibold">Operación</th>
              <th className="px-3 py-2 font-semibold text-right whitespace-nowrap">Meta RT</th>
              <th className="px-3 py-2 font-semibold text-right">Cosido</th>
              <th className="px-3 py-2 font-semibold text-right">Variación</th>
              <th className="px-3 py-2 font-semibold text-right">Cap/hora</th>
              <th className="px-3 py-2 font-semibold text-right">Eficiencia</th>
              <th className="px-3 py-2 font-semibold">Estado</th>
            </tr>
          </thead>
          <tbody>
            {shown.map((r) => {
              const v = r.totalSewed - rt;
              const sev = worstByOperator.get(r.operatorNo);
              return (
                <tr key={r.key} style={{ borderTop: `1px solid ${C.rule}`, background: sev === 'HIGH' ? '#FFF7F7' : undefined }}>
                  <td className="px-3 py-2 whitespace-nowrap">
                    <span className="sd-num" style={{ color: C.ink }}>{r.operatorNo}</span>
                    <span className="ml-2" style={{ color: C.muted }}>{r.operatorName}</span>
                  </td>
                  <td className="px-3 py-2" style={{ color: C.ink }}>{r.operationName}</td>
                  <td className="px-3 py-2 text-right" style={{ color: C.ink }}>{fmtInt(rt)}</td>
                  <td className="px-3 py-2 text-right sd-num" style={{ color: C.ink }}>{fmtInt(r.totalSewed)}</td>
                  <td className="px-3 py-2 text-right sd-num" style={{ color: v >= 0 ? '#15803D' : '#E0182D' }}>{fmtSigned(v)}</td>
                  <td className="px-3 py-2 text-right" style={{ color: C.ink }}>{fmtInt(r.capacityPerHour)}</td>
                  <td className="px-3 py-2 text-right sd-num" style={{ color: opEffColor(r.efficiency) }}>{r.efficiency.toFixed(2)}</td>
                  <td className="px-3 py-2 whitespace-nowrap">
                    {sev ? (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: SEVERITY[sev].tint, color: SEVERITY[sev].color }}>
                        Alerta {SEVERITY[sev].label.toLowerCase()}
                      </span>
                    ) : (
                      <span className="text-xs font-semibold px-2 py-0.5 rounded-full" style={{ background: '#ECFDF3', color: '#15803D' }}>
                        Correcto
                      </span>
                    )}
                  </td>
                </tr>
              );
            })}
            {shown.length === 0 && (
              <tr><td colSpan={8} className="px-3 py-6 text-center" style={{ color: C.muted }}>Ningún operador tiene alertas.</td></tr>
            )}
          </tbody>
        </table>
      </div>
    </>
  );
}

function AlertList({ alerts, operatorCount }) {
  const high = alerts.filter((a) => a.severity === 'HIGH').length;
  const medium = alerts.length - high;
  if (alerts.length === 0) {
    return (
      <div className="rounded-lg p-4 text-sm" style={{ background: '#ECFDF3', color: '#15803D' }}>
        Todos los operadores cumplen los objetivos en tiempo real.
      </div>
    );
  }
  return (
    <>
      <div className="grid grid-cols-3 gap-2 mb-3">
        <StatBox label="Alta prioridad" value={fmtInt(high)} color={SEVERITY.HIGH.color} />
        <StatBox label="Prioridad media" value={fmtInt(medium)} color={SEVERITY.MEDIUM.color} />
        <StatBox label="Operadores con problemas" value={`${fmtInt(new Set(alerts.map((a) => a.operatorNo)).size)} de ${fmtInt(operatorCount)}`} />
      </div>
      <ul className="space-y-2">
        {alerts.map((a) => {
          const sv = SEVERITY[a.severity];
          return (
            <li key={a.key} className="rounded-md px-3 py-2" style={{ background: sv.tint, borderLeft: `4px solid ${sv.color}` }}>
              <div className="flex items-start justify-between gap-3">
                <p className="text-sm font-medium" style={{ color: C.ink }}>{a.message}</p>
                <span className="text-xs font-semibold whitespace-nowrap" style={{ color: sv.color }}>{sv.label}</span>
              </div>
              <p className="mt-1 text-xs" style={{ color: C.muted }}>
                Operador {a.operatorNo}, {a.operationName}. Eficiencia {fmtPct(a.efficiency * 100)}, variación {fmtSigned(a.variance)}
              </p>
            </li>
          );
        })}
      </ul>
    </>
  );
}

function LineDetail({ line, ended, date, now, refreshKey, navigate }) {
  const runOptions = useMemo(
    () => line.crews.flatMap((c) => c.runs.map((r) => ({
      id: r.id,
      label: c.runs.length > 1 && r.color ? `${c.style} · ${r.color}` : c.label,
    }))),
    [line.crews]
  );
  const [tab, setTab] = useState('operadores');
  const [runId, setRunId] = useState(runOptions[0]?.id);
  const [detail, setDetail] = useState({ status: 'loading', data: null, error: '' });

  useEffect(() => {
    if (!runId) return undefined;
    const controller = new AbortController();
    setDetail((d) => (d.data && d.runId === runId ? { ...d, status: 'refreshing' } : { status: 'loading', data: null, error: '' }));
    axios.get(`/api/get-run-data/${runId}`, {
      headers: { Authorization: `Bearer ${localStorage.getItem('token')}` },
      signal: controller.signal,
    })
      .then((res) => {
        if (!res.data?.success) throw new Error(res.data?.error || 'invalid');
        setDetail({ status: 'ready', data: res.data, runId, error: '' });
      })
      .catch((err) => {
        if (err?.name === 'CanceledError') return;
        setDetail({ status: 'error', data: null, error: 'No se pudo cargar el detalle de operadores.' });
      });
    return () => controller.abort();
  }, [runId, refreshKey]);

  const rows = useMemo(() => buildOperatorRows(detail.data), [detail.data]);
  const rt = useMemo(() => (detail.data ? runRealtimeTarget(detail.data, date, now) : 0), [detail.data, date, now]);
  const alerts = useMemo(() => buildAlerts(rows, rt), [rows, rt]);
  const operatorCount = new Set(rows.map((r) => r.operatorNo)).size;

  const tabs = [
    { value: 'operadores', label: `Operadores${rows.length ? ` (${operatorCount})` : ''}` },
    { value: 'alertas', label: `Alertas${detail.data ? ` (${alerts.length})` : ''}` },
    { value: 'resumen', label: 'Resumen' },
  ];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-2 mb-4">
        <Segmented label="Sección" value={tab} onChange={setTab} options={tabs} />
        {tab !== 'resumen' && runOptions.length > 1 && (
          <Segmented
            label="Estilo"
            value={runId}
            onChange={setRunId}
            options={runOptions.map((o) => ({ value: o.id, label: o.label }))}
          />
        )}
      </div>

      {tab === 'resumen' && <LineSummary line={line} ended={ended} date={date} navigate={navigate} />}

      {tab !== 'resumen' && detail.status === 'loading' && (
        <div className="space-y-2">
          {Array.from({ length: 8 }).map((_, i) => (
            <div key={i} className="h-9 rounded animate-pulse" style={{ background: C.track }} />
          ))}
        </div>
      )}
      {tab !== 'resumen' && detail.status === 'error' && (
        <div role="alert" className="rounded-md px-4 py-3 text-sm" style={{ background: '#FFF1F2', color: STATUS.critico.color }}>
          {detail.error}
        </div>
      )}
      {tab === 'operadores' && detail.data && <OperatorTable rows={rows} rt={rt} alerts={alerts} />}
      {tab === 'alertas' && detail.data && <AlertList alerts={alerts} operatorCount={operatorCount} />}

    </>
  );
}

function ChartView({ lines, ended }) {
  const data = lines.map((l) => ({
    lineNo: l.lineNo,
    sewed: Math.round(l.sewed),
    rtTarget: Math.round(l.rtTarget),
    eff: Math.round(l.displayEff * 10) / 10,
  }));
  return (
    <div className="h-full rounded-lg p-3" style={{ background: C.panel, border: `1px solid ${C.rule}` }}>
      <ResponsiveContainer width="100%" height="100%">
        <ComposedChart data={data} margin={{ top: 10, right: 10, left: 0, bottom: 0 }}>
          <CartesianGrid strokeDasharray="3 3" stroke={C.rule} vertical={false} />
          <XAxis dataKey="lineNo" interval={0} tick={{ fontSize: 13, fill: C.muted }} tickFormatter={(v) => `L${v}`} />
          <YAxis yAxisId="left" tickFormatter={fmtInt} tick={{ fontSize: 12, fill: C.muted }} />
          <YAxis yAxisId="right" orientation="right" tickFormatter={(v) => `${v}%`} tick={{ fontSize: 12, fill: C.muted }} />
          <Tooltip
            formatter={(value, name) => (name.startsWith('Eficiencia') ? fmtPct(value) : fmtInt(value))}
            labelFormatter={(l) => `Línea ${l}`}
          />
          <Legend iconType="circle" wrapperStyle={{ fontSize: 13 }} />
          <Bar yAxisId="left" dataKey="sewed" name="Cosido" fill={STATUS.enRuta.color} radius={[3, 3, 0, 0]} maxBarSize={36} />
          <Line yAxisId="left" type="monotone" dataKey="rtTarget" name={ended ? 'Meta del día' : 'Esperado a esta hora'} stroke={C.ink} strokeWidth={2} dot={{ r: 3 }} />
          <Line yAxisId="right" type="monotone" dataKey="eff" name={ended ? 'Eficiencia del día' : 'Eficiencia ahora'} stroke={STATUS.atrasado.color} strokeWidth={2} dot={{ r: 3 }} />
        </ComposedChart>
      </ResponsiveContainer>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Page
// ---------------------------------------------------------------------------
export default function Dashboard() {
  const navigate = useNavigate();
  const [user, setUser] = useState(null);
  const [date, setDate] = useState(localYMD());
  const [runs, setRuns] = useState([]);
  const [assignments, setAssignments] = useState([]);
  const [phase, setPhase] = useState('loading'); // loading | ready | error
  const [refreshing, setRefreshing] = useState(false);
  const [error, setError] = useState('');
  const [updatedAt, setUpdatedAt] = useState(null);
  const [now, setNow] = useState(() => new Date());
  const [view, setView] = useState('board');
  const [sortBy, setSortBy] = useState('eff');
  const [statusFilter, setStatusFilter] = useState(null);
  const [panel, setPanel] = useState(null); // { type: 'line', lineNo } | { type: 'help' }

  const [gridEl, setGridEl] = useState(null);
  const lastLoadRef = useRef(0);
  const reloadRef = useRef(() => {});

  const logout = useCallback(() => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/', { replace: true });
  }, [navigate]);

  // Auth
  useEffect(() => {
    const token = localStorage.getItem('token');
    if (!token) { navigate('/', { replace: true }); return; }
    axios.get('/api/me', { headers: { Authorization: `Bearer ${token}` } })
      .then((res) => {
        const u = res.data.user;
        if (u.role !== 'supervisor') {
          navigate(u.role === 'line_leader' ? '/lineleader' : '/planner', { replace: true });
          return;
        }
        setUser(u);
      })
      .catch(logout);
  }, [navigate, logout]);

  // Data: ONE request. Polls once a minute for today only, and pauses while
  // the tab is hidden. Coming back to the tab refreshes if data is stale.
  useEffect(() => {
    if (!user) return undefined;
    let cancelled = false;
    let controller = null;
    const isToday = date === localYMD();

    const load = async (silent) => {
      controller?.abort();
      controller = new AbortController();
      if (silent) setRefreshing(true);
      else setPhase('loading');
      try {
        const token = localStorage.getItem('token');
        const res = await axios.get('/api/supervisor/dashboard', {
          params: { date },
          headers: { Authorization: `Bearer ${token}` },
          signal: controller.signal,
        });
        if (cancelled) return;
        if (!res.data?.success) throw new Error(res.data?.error || 'invalid');
        setRuns(res.data.runs || []);
        setAssignments(res.data.assignments || []);
        const stamp = new Date();
        setUpdatedAt(stamp);
        setNow(stamp);
        lastLoadRef.current = stamp.getTime();
        setError('');
        setPhase('ready');
      } catch (err) {
        if (cancelled || err?.name === 'CanceledError' || axios.isCancel?.(err)) return;
        const code = err?.response?.status;
        if (code === 401) { logout(); return; }
        setError(
          code === 404
            ? 'El servidor todavía no tiene la ruta /api/supervisor/dashboard. Publica primero el cambio del backend.'
            : code === 429
              ? 'El servidor está recibiendo demasiadas solicitudes. Se volverá a intentar en un minuto.'
              : 'No se pudieron cargar los datos. Revisa la conexión y vuelve a intentarlo.'
        );
        if (!silent) setPhase('error');
      } finally {
        if (!cancelled) setRefreshing(false);
      }
    };

    reloadRef.current = () => load(true);
    load(false);

    const timer = isToday ? setInterval(() => { if (!document.hidden) load(true); }, REFRESH_MS) : null;
    const onVisibility = () => {
      if (!document.hidden && isToday && Date.now() - lastLoadRef.current >= REFRESH_MS) load(true);
    };
    document.addEventListener('visibilitychange', onVisibility);

    return () => {
      cancelled = true;
      controller?.abort();
      if (timer) clearInterval(timer);
      document.removeEventListener('visibilitychange', onVisibility);
    };
  }, [user, date, logout]);

  // Keep "expected by now" moving between refreshes (no network).
  useEffect(() => {
    const t = setInterval(() => { if (!document.hidden) setNow(new Date()); }, 30_000);
    return () => clearInterval(t);
  }, []);

  const model = useMemo(() => buildModel(runs, assignments, date, now), [runs, assignments, date, now]);

  const visibleLines = useMemo(() => {
    let ls = model.lines;
    if (statusFilter) ls = ls.filter((l) => l.band === statusFilter);
    if (sortBy === 'eff') ls = [...ls].sort((a, b) => b.displayEff - a.displayEff);
    if (sortBy === 'low') ls = [...ls].sort((a, b) => a.displayEff - b.displayEff);
    return ls;
  }, [model.lines, statusFilter, sortBy]);

  const grid = useFitGrid(gridEl, visibleLines.length || 1);

  const openLine = useCallback((lineNo) => setPanel({ type: 'line', lineNo }), []);
  const closePanel = useCallback(() => setPanel(null), []);

  const panelLine = panel?.type === 'line' ? model.lines.find((l) => l.lineNo === panel.lineNo) : null;
  const isToday = date === localYMD();
  const { totals, ended } = model;

  if (!user) {
    return (
      <div className="flex h-screen items-center justify-center" style={{ background: C.floor }}>
        <p className="text-sm" style={{ color: C.muted }}>Cargando panel…</p>
      </div>
    );
  }

  return (
    <div
      className="sd-root min-h-screen lg:h-screen lg:overflow-hidden flex flex-col"
      style={{ background: C.floor, color: C.ink }}
    >
      <style>{`
        .sd-root { font-family: 'Segoe UI', system-ui, -apple-system, Roboto, 'Helvetica Neue', Arial, sans-serif; }
        .sd-num { font-weight: 700; font-variant-numeric: tabular-nums; }
        .sd-mono { font-family: ui-monospace, 'Cascadia Mono', Consolas, 'Roboto Mono', monospace; }
        .sd-root button:focus-visible, .sd-root input:focus-visible { outline: 3px solid #2B58A3; outline-offset: 2px; }
        .sd-tile-rows > * { flex-shrink: 0; }
        .sd-tile { transition: transform .12s ease, box-shadow .12s ease; }
        .sd-tile:hover { transform: translateY(-1px); box-shadow: 0 6px 16px rgba(17,24,39,.12) !important; }
        .sd-grow { transition: width .6s ease; }
        .sd-panel { animation: sd-slide .18s ease-out; }
        @keyframes sd-slide { from { transform: translateX(24px); opacity: .6 } to { transform: none; opacity: 1 } }
        @keyframes sd-spin { to { transform: rotate(360deg) } }
        @media (prefers-reduced-motion: reduce) {
          .sd-tile, .sd-grow { transition: none; } .sd-panel { animation: none; } .sd-tile:hover { transform: none; }
        }
      `}</style>

      <NavDashboard />

      <main className="flex-1 min-h-0 w-full mx-auto px-3 sm:px-4 py-2.5 flex flex-col gap-2.5">
        {/* Header: title, date, freshness, actions */}
        <header className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
          <div className="min-w-0">
            <h1 className="sd-num text-2xl leading-none">Panel de supervisor</h1>
            <p className="text-sm mt-0.5" style={{ color: C.muted }}>
              {user.full_name || user.username}, {fmtDateLong(date)}
            </p>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm" style={{ color: C.muted }} aria-live="polite">
              {refreshing
                ? 'Actualizando…'
                : updatedAt
                  ? isToday ? `Actualizado a las ${fmtTime(updatedAt)}` : 'Día cerrado, sin actualización automática'
                  : ''}
            </span>
            <button
              type="button"
              onClick={() => reloadRef.current()}
              disabled={refreshing}
              className="px-3 py-1.5 text-sm font-semibold rounded-md disabled:opacity-60"
              style={{ background: C.panel, border: `1px solid ${C.rule}` }}
            >
              Actualizar
            </button>
            <label className="sr-only" htmlFor="sd-date">Fecha</label>
            <input
              id="sd-date"
              type="date"
              value={date}
              max={localYMD()}
              onChange={(e) => { setDate(e.target.value); setPanel(null); setStatusFilter(null); }}
              className="px-2 py-1.5 text-sm rounded-md"
              style={{ background: C.panel, border: `1px solid ${C.rule}` }}
            />
            {assignments.length > 0 && (
              <button
                type="button"
                onClick={() => setPanel({ type: 'help' })}
                className="px-3 py-1.5 text-sm font-semibold rounded-md"
                style={{ background: C.panel, border: `1px solid ${C.rule}` }}
              >
                Ayudas ({assignments.length})
              </button>
            )}
            <button
              type="button"
              onClick={logout}
              className="px-3 py-1.5 text-sm font-semibold rounded-md"
              style={{ background: 'transparent', color: STATUS.critico.color, border: `1px solid ${STATUS.critico.color}55` }}
            >
              Cerrar sesión
            </button>
          </div>
        </header>

        {error && (
          <div role="alert" className="flex items-center justify-between gap-3 rounded-md px-4 py-2 text-sm"
            style={{ background: '#FFF1F2', color: STATUS.critico.color, border: `1px solid ${STATUS.critico.color}44` }}>
            <span>{error}</span>
            <button type="button" onClick={() => reloadRef.current()} className="font-semibold underline whitespace-nowrap">
              Reintentar
            </button>
          </div>
        )}

        {/* Plant totals */}
        {phase !== 'error' && (
          <section aria-label="Totales de planta" className="grid grid-cols-3 sm:grid-cols-6 gap-1.5 xl:gap-2.5">
            <Kpi label="META" value={fmtInt(totals.totalTarget)} />
            <Kpi
              label="META RT"
              value={fmtInt(totals.totalRtTarget)}
              sub={ended ? 'Día cerrado' : fmtPct(totals.dayProgress)}
            />
            <Kpi label="TOT PROD" value={fmtInt(totals.totalSewed)} />
            <Kpi
              label="EFF RT"
              value={ended ? '—' : fmtPct(totals.rtEff)}
              valueColor={ended ? C.muted : effColor(totals.rtEff)}
            />
            <Kpi label="DIARIO" value={fmtPct(totals.dailyEff)} valueColor={effColor(totals.dailyEff)} />
            <Kpi label="CUMP" value={`${Math.round(totals.achievement)}%`} />
          </section>
        )}

        {/* Controls */}
        {phase === 'ready' && model.lines.length > 0 && (
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div role="group" aria-label="Filtrar por eficiencia" className="flex flex-wrap gap-1.5">
              <button
                type="button"
                onClick={() => setStatusFilter(null)}
                aria-pressed={!statusFilter}
                className="px-3 py-1 text-sm rounded-full"
                style={{
                  background: !statusFilter ? C.ink : C.panel,
                  color: !statusFilter ? '#fff' : C.ink,
                  border: `1px solid ${!statusFilter ? C.ink : C.rule}`,
                }}
              >
                Todas <span className="sd-num">{model.lines.length}</span>
              </button>
              {EFF_BANDS.filter((b) => model.counts[b.key]).map((s) => {
                const k = s.key;
                const on = statusFilter === k;
                return (
                  <button
                    key={k}
                    type="button"
                    onClick={() => setStatusFilter(on ? null : k)}
                    aria-pressed={on}
                    className="px-3 py-1 text-sm rounded-full inline-flex items-center gap-1.5"
                    style={{ background: on ? s.color : C.panel, color: on ? '#fff' : C.ink, border: `1px solid ${on ? s.color : C.rule}` }}
                  >
                    <span aria-hidden className="inline-block w-2.5 h-2.5 rounded-full" style={{ background: on ? '#fff' : s.color }} />
                    {s.label} <span style={{ opacity: on ? 0.85 : 0.6 }}>{s.range}</span> <span className="sd-num">{model.counts[k]}</span>
                  </button>
                );
              })}
            </div>
            <div className="flex flex-wrap gap-2">
              {view === 'board' && (
                <Segmented
                  label="Ordenar"
                  value={sortBy}
                  onChange={setSortBy}
                  options={[{ value: 'eff', label: 'Mayor eficiencia' }, { value: 'low', label: 'Menor eficiencia' }, { value: 'line', label: 'Por línea' }]}
                />
              )}
              <Segmented
                label="Vista"
                value={view}
                onChange={setView}
                options={[{ value: 'board', label: 'Tablero' }, { value: 'chart', label: 'Gráfica' }]}
              />
            </div>
          </div>
        )}

        {/* Board */}
        <section aria-label="Líneas" className="flex-1 min-h-0 lg:min-h-[240px]">
          {phase === 'loading' && (
            <div className="grid gap-2.5 h-full" style={{ gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gridAutoRows: '120px' }}>
              {Array.from({ length: 12 }).map((_, i) => (
                <div key={i} className="rounded-lg animate-pulse" style={{ background: C.track }} />
              ))}
            </div>
          )}

          {phase === 'error' && (
            <div className="h-full flex flex-col items-center justify-center text-center gap-3 rounded-lg p-8"
              style={{ background: C.panel, border: `1px solid ${C.rule}` }}>
              <p className="font-semibold">No se pudieron mostrar las líneas</p>
              <button type="button" onClick={() => reloadRef.current()} className="px-4 py-2 text-sm font-semibold rounded-md"
                style={{ background: C.ink, color: '#fff' }}>
                Reintentar
              </button>
            </div>
          )}

          {phase === 'ready' && model.lines.length === 0 && (
            <div className="h-full flex flex-col items-center justify-center text-center gap-1 rounded-lg p-8"
              style={{ background: C.panel, border: `1px solid ${C.rule}` }}>
              <p className="font-semibold">No hay líneas con producción registrada este día</p>
              <p className="text-sm" style={{ color: C.muted }}>Elige otra fecha en el calendario.</p>
            </div>
          )}

          {phase === 'ready' && model.lines.length > 0 && view === 'chart' && (
            <div className="h-[420px] lg:h-full"><ChartView lines={model.lines} ended={ended} /></div>
          )}

          {phase === 'ready' && model.lines.length > 0 && view === 'board' && (
            <div
              ref={setGridEl}
              className={`h-full ${grid.fits ? 'overflow-hidden' : 'overflow-y-auto'}`}
            >
              <div
                className="grid gap-2.5 content-start"
                style={{
                  gridTemplateColumns: `repeat(${grid.cols}, minmax(0, 1fr))`,
                  gridAutoRows: `${grid.rowH}px`,
                }}
              >
                {visibleLines.map((line) => (
                  <LineTile
                    key={line.lineNo}
                    line={line}
                    ended={ended}
                    rowH={grid.rowH}
                    onOpen={openLine}
                    active={panel?.type === 'line' && panel.lineNo === line.lineNo}
                  />
                ))}
              </div>
            </div>
          )}
        </section>
      </main>

      {/* Line detail */}
      <SidePanel
        open={!!panelLine}
        title={panelLine ? `Línea ${panelLine.lineNo}` : ''}
        subtitle={panelLine ? `Eficiencia ${panelLine.effLabel} ${fmtPct(panelLine.displayEff)}, ${STATUS[panelLine.status].label.toLowerCase()}` : ''}
        accent={panelLine ? effColor(panelLine.displayEff) : undefined}
        onClose={closePanel}
        wide
      >
        {panelLine && (
          <LineDetail
            key={`${panelLine.lineNo}-${date}`}
            line={panelLine}
            ended={ended}
            date={date}
            now={now}
            refreshKey={updatedAt?.getTime()}
            navigate={navigate}
          />
        )}
      </SidePanel>

      {/* All helper assignments */}
      <SidePanel
        open={panel?.type === 'help'}
        title="Ayudas del día"
        subtitle={`${assignments.length} ${assignments.length === 1 ? 'ayuda registrada' : 'ayudas registradas'}`}
        onClose={closePanel}
      >
        <ul>{assignments.map((a, i) => <AssignmentRow key={i} a={a} showLine />)}</ul>
      </SidePanel>
    </div>
  );
}