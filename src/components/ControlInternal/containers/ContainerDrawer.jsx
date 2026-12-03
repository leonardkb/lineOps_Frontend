// components/ControlInternal/containers/ContainerDrawer.jsx
// Side panel of one container: rolls, last audit, start a spontaneous audit.
// The rolls inside are not listed, so the audit count stays blind.
import { ScanLine, History } from "lucide-react";
import { num, Button, Drawer } from "../../FabricWH/fabricShared";
import { accText, fmtDay, localDay } from "../ciUtils";

export default function ContainerDrawer({ box: sel, onClose, onAudit, onOpenAudit }) {
  return (
    <Drawer open={!!sel} onClose={onClose} title={sel ? `Contenedor ${sel.code}` : ""}
      subtitle={sel ? `${sel.location_code}${sel.container_code ? ` · División ${sel.container_code}` : ""}` : ""}>
      {sel && (
        <div className="p-5 space-y-4">
          <div className="grid grid-cols-3 gap-2 text-center">
            {[["Rollos", sel.stored != null ? num(sel.stored) : "—"], ["Última exactitud", sel.finished_at ? accText(Number(sel.accuracy)) : "—"], ["Última auditoría", sel.finished_at ? fmtDay(localDay(sel.finished_at)) : "Nunca"]].map(([l, v]) => (
              <div key={l} className="rounded-xl bg-slate-50 px-2 py-2.5">
                <div className="text-lg font-semibold text-slate-900 fab-tnum">{v}</div>
                <div className="text-[11px] text-slate-500">{l}</div>
              </div>
            ))}
          </div>
          {sel.finished_at && (
            <div className="text-sm text-slate-600">
              No presentes <b className="text-red-700">{num(sel.missing || 0)}</b> · Sobrantes <b className="text-amber-700">{num((sel.extra || 0) + (sel.unknown || 0))}</b>
            </div>
          )}
          <p className="text-xs text-slate-500">Los rollos del contenedor no se muestran aquí para que el conteo de la auditoría sea real.</p>
          <div className="flex flex-wrap gap-2">
            <Button icon={ScanLine} onClick={() => onAudit(sel.id)}>Auditoría espontánea</Button>
            {sel.audit_id && <Button variant="secondary" icon={History} onClick={() => onOpenAudit(sel.audit_id)}>Ver última auditoría</Button>}
          </div>
        </div>
      )}
    </Drawer>
  );
}