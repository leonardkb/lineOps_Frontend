// components/ControlInternal/audit/AuditDetailDrawer.jsx
// Side panel with one audit's result, loaded by id.
import { useState, useEffect } from "react";
import { api, Banner, Drawer } from "../../FabricWH/fabricShared";
import AuditResult from "./AuditResult";

export default function AuditDetailDrawer({ id, onClose }) {
  const [d, setD] = useState(null);
  const [error, setError] = useState(null);
  useEffect(() => {
    if (!id) return;
    setD(null); setError(null);
    api(`/audits/${id}`).then(setD).catch((e) => setError(e.message));
  }, [id]);
  return (
    <Drawer open={!!id} onClose={onClose} title="Auditoría" subtitle="Resultado del conteo">
      {id && (
        <div className="p-5">
          {error ? <Banner kind="err">{error}</Banner>
            : !d ? <div className="text-sm text-slate-400">Cargando…</div>
            : (
              <>
                {d.audit.status === "open" && <Banner kind="warn">Auditoría en curso: solo se muestran los rollos escaneados hasta ahora.</Banner>}
                <AuditResult key={d.audit.id} audit={d.audit} items={d.items || []} boxNow={d.box_now || null} />
              </>
            )}
        </div>
      )}
    </Drawer>
  );
}