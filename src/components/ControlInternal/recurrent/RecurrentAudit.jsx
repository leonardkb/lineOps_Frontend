// components/ControlInternal/recurrent/RecurrentAudit.jsx
// Auditoría recurrente. One audit per day with its own name (AR-00001, AR-00002…), shown
// as a row: name · date · containers · progress · status · «Iniciar» / «Escanear».
//   Iniciar    starts the clock (35 min); the containers are hidden until then.
//   Escanear   opens the scanner. The user ONLY scans rolls: a roll of any container of
//              the list opens that container, then every roll in it, «Terminar», and the
//              result shows Presentes / No presentes / Sobrantes; a roll of the next
//              container starts the next one (../audit/AuditScanner.jsx).
//   A container chip opens that container directly (or its result once audited).
// The rows below are the audits of the previous days with their results.
import { useState, useEffect, useCallback } from "react";
import { CalendarCheck, Play, ScanLine, MoveLeft } from "lucide-react";
import { api, num, cx, Card, Button, Banner, Pill, useConfirm } from "../../FabricWH/fabricShared";
import { TASK_STATUS, ITEM_STATE, accTone, accText, ACC_TEXT_CLS, hhmm, fmtDay } from "../ciUtils";
import TaskTimer from "./TaskTimer";
import AuditScanner from "../audit/AuditScanner";
import AuditDetailDrawer from "../audit/AuditDetailDrawer";

export default function RecurrentAudit({ today }) {
  const confirm = useConfirm();
  const [mode, setMode] = useState(null);         // null = list · { scan: true } · { boxId }
  const [past, setPast] = useState(null);
  const [detailId, setDetailId] = useState(null);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState(null);
  const d = today.data;
  const t = d?.task;

  const loadPast = useCallback(async () => {
    try { setPast((await api("/control-internal/history?days=30")).tasks || []); } catch { setPast([]); }
  }, []);
  useEffect(() => { loadPast(); }, [loadPast, t?.status]);

  // Time over while scanning: back to the list. When the task is completed the scanner
  // stays open so the result of the last container can still be read.
  useEffect(() => { if (t && t.status !== "in_progress" && t.status !== "completed") setMode(null); }, [t?.status]); // eslint-disable-line react-hooks/exhaustive-deps

  if (!d) return <Card className="p-5 text-sm text-slate-400">Cargando…</Card>;

  const start = async () => {
    const ok = await confirm({
      title: `¿Iniciar la auditoría ${t.code || "de hoy"}?`,
      text: `Se mostrarán ${num(t.total)} contenedores y tendrá ${num(t.minutes)} minutos para auditarlos. El reloj no se puede pausar.`,
      confirmLabel: "Iniciar",
    });
    if (!ok) return;
    setBusy(true); setErr(null);
    try { await today.start(); setMode({ scan: true }); } catch (e) { setErr(e.message); } finally { setBusy(false); }
  };

  const timer = t.status === "in_progress" && <TaskTimer left={today.left} done={t.done} total={t.total} />;
  const chips = (onPick) => (
    <div className="flex flex-wrap gap-1.5">
      {d.items.map((i) => <ItemChip key={i.id} item={i} onClick={() => onPick(i)} />)}
    </div>
  );
  const pick = (i) => {
    if (i.state === "done" && i.audit_id) setDetailId(i.audit_id);
    else if (t.status === "in_progress" && (i.state === "pending" || i.state === "in_progress")) setMode({ boxId: i.box_id });
  };

  // ---- Scanning today's audit -------------------------------------------------
  if (mode && (t.status === "in_progress" || t.status === "completed")) {
    const back = () => { setMode(null); today.load(); };
    return (
      <div className="space-y-4">
        {timer}
        <Card className="p-4 space-y-3">
          <div className="flex flex-wrap items-center gap-3">
            <button onClick={back} className="inline-flex items-center gap-1 text-sm text-slate-500 hover:text-slate-800">
              <MoveLeft className="w-4 h-4" /> Auditorías
            </button>
            <span className="font-mono font-semibold text-indigo-700">{t.code}</span>
            <span className="text-sm text-slate-500">Contenedores de esta auditoría</span>
          </div>
          {chips(pick)}
        </Card>
        <AuditScanner
          startPath="/control-internal/today/audit"
          boxId={mode.boxId || null}
          onStarted={() => setMode({ scan: true })}
          onChanged={today.load}
          allowNext={t.status === "in_progress"}
          title={`Auditoría ${t.code || ""}`}
          hint="Vaya a cualquier contenedor de la lista y escanee uno de sus rollos: la auditoría se abre en ese contenedor. Después escanee cada rollo que esté dentro y toque «Terminar»."
          placeholder="Escanee un rollo de un contenedor de la lista…" />
        <AuditDetailDrawer id={detailId} onClose={() => setDetailId(null)} />
      </div>
    );
  }

  // ---- List of audits: today on top, then the previous days ------------------
  const rows = (past || []).filter((x) => x.task_date !== d.date);
  return (
    <div className="space-y-4">
      {timer}
      {err && <Banner kind="err">{err}</Banner>}
      <Card className="overflow-hidden">
        <div className="px-5 py-4 border-b border-slate-100 flex flex-wrap items-center gap-2">
          <CalendarCheck className="w-5 h-5 text-indigo-600" />
          <span className="font-semibold text-slate-900">Auditorías recurrentes</span>
          <span className="text-xs text-slate-500">Una por día · {num(t.box_target || t.total)} contenedores al azar en {num(t.minutes)} min</span>
        </div>

        <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-2 bg-slate-50 text-xs font-medium text-slate-500">
          <span className="col-span-2">Auditoría</span>
          <span className="col-span-4">Contenedores</span>
          <span className="col-span-2">Avance</span>
          <span className="col-span-2">Estado</span>
          <span className="col-span-2 text-right" />
        </div>

        <ul className="divide-y divide-slate-100">
          {/* Today */}
          <TaskRow
            code={t.code} date="Hoy" status={t.status} done={t.done} total={t.total} accuracy={t.accuracy} highlight
            containers={t.status === "pending"
              ? <span className="text-sm text-slate-500">{num(t.total)} contenedores · se muestran al iniciar</span>
              : chips(pick)}
            sub={t.status === "in_progress" ? `Termina ${hhmm(t.deadline_at)}`
              : t.status === "completed" ? `Terminada ${hhmm(t.finished_at)}`
              : t.status === "expired" ? `Tiempo terminado ${hhmm(t.deadline_at)}` : `${num(t.minutes)} min`}
            action={t.total === 0 ? null
              : t.status === "pending" ? <Button icon={Play} loading={busy} onClick={start}>Iniciar</Button>
              : t.status === "in_progress" ? <Button icon={ScanLine} onClick={() => setMode({ scan: true })}>Escanear</Button>
              : null}
          />
          {/* Previous days */}
          {rows.map((x) => (
            <TaskRow key={x.id}
              code={x.code} date={fmtDay(x.task_date)} status={x.status} done={x.done} total={x.total} accuracy={x.accuracy}
              containers={x.status === "pending"
                ? <span className="text-sm text-slate-400">No se inició</span>
                : (
                  <div className="flex flex-wrap gap-1.5">
                    {(x.items || []).map((i, k) => (
                      <ItemChip key={k}
                        item={{ ...i, state: i.audit_status === "closed" ? "done" : "missed" }}
                        onClick={() => i.audit_id && i.audit_status === "closed" && setDetailId(i.audit_id)} />
                    ))}
                  </div>
                )}
            />
          ))}
          {past && rows.length === 0 && <li className="px-5 py-4 text-sm text-slate-400">Las auditorías de los días anteriores aparecerán aquí.</li>}
        </ul>
        {t.total === 0 && <div className="px-5 pb-4"><Banner kind="warn">No hay contenedores colocados en el almacén para auditar hoy.</Banner></div>}
      </Card>
      <AuditDetailDrawer id={detailId} onClose={() => setDetailId(null)} />
    </div>
  );
}

// One audit (one day) in the list.
function TaskRow({ code, date, status, done, total, accuracy, containers, sub = null, action = null, highlight = false }) {
  const S = TASK_STATUS[status] || TASK_STATUS.pending;
  const pct = total ? Math.round((done / total) * 100) : 0;
  return (
    <li className={cx("px-5 py-4 grid grid-cols-1 md:grid-cols-12 gap-3 md:items-center", highlight && "bg-indigo-50/40")}>
      <div className="md:col-span-2">
        <div className="font-mono font-bold text-slate-900">{code || "—"}</div>
        <div className="text-xs text-slate-500 capitalize">{date}{sub ? ` · ${sub}` : ""}</div>
      </div>
      <div className="md:col-span-4">{containers}</div>
      <div className="md:col-span-2">
        <div className="flex items-baseline justify-between text-xs">
          <span className="text-slate-600 fab-tnum"><b className="text-slate-900">{num(done)}</b> / {num(total)}</span>
          {accuracy != null && <span className={cx("font-semibold fab-tnum", ACC_TEXT_CLS[accTone(accuracy)])}>{accText(accuracy)}</span>}
        </div>
        <div className="mt-1 h-1.5 rounded-full bg-slate-100 overflow-hidden">
          <div className={cx("h-full rounded-full", status === "expired" ? "bg-red-400" : "bg-emerald-500")} style={{ width: `${pct}%` }} />
        </div>
      </div>
      <div className="md:col-span-2"><Pill tone={status === "pending" && !highlight ? "slate" : S.tone}>{status === "pending" && !highlight ? "No iniciada" : S.label}</Pill></div>
      <div className="md:col-span-2 md:text-right">{action}</div>
    </li>
  );
}

// One container of an audit: code + state (+ accuracy once audited).
function ItemChip({ item: i, onClick }) {
  const S = ITEM_STATE[i.state] || ITEM_STATE.pending;
  const cls = {
    done: "bg-emerald-50 text-emerald-800 ring-emerald-200",
    in_progress: "bg-indigo-50 text-indigo-800 ring-indigo-200",
    missed: "bg-red-50 text-red-700 ring-red-200",
    pending: "bg-white text-slate-700 ring-slate-200",
  }[i.state] || "bg-white text-slate-700 ring-slate-200";
  return (
    <button onClick={onClick} title={`${i.box_code} · ${i.location_code || ""} · ${S.label}`}
      className={cx("inline-flex items-center gap-1 rounded-lg px-2 py-1 text-xs ring-1 hover:ring-indigo-400", cls)}>
      <S.icon className={cx("w-3.5 h-3.5", i.state === "in_progress" && "animate-spin")} />
      <span className="font-mono font-semibold">{i.box_code}</span>
      {i.state === "done" && i.accuracy != null && <span className="opacity-80">{accText(Number(i.accuracy))}</span>}
    </button>
  );
}