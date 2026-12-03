// components/ControlInternal/relabel/Relabel.jsx
// Re-etiquetar — after the daily audit (outside its 35-minute clock) the auditor relabels
// the containers he has just audited that have no end labels yet:
//   1. prints the container's sticker sheet (only containers he audited in the last 3 days;
//      the sheet lists the rolls, so it never comes before his count)
//   2. sticks each label on the end of its roll
//   3. «Verificar etiquetas»: scans every sticker placed (relabeling audit RE-00001). When
//      he finishes it, the container is marked as labeled, and the result stays in the
//      audit log next to his earlier count: a leftover sticker = a roll that is not there,
//      a roll without sticker = an extra one.
import { useState } from "react";
import RollEndLabels from "../../FabricWH/RollEndLabels";
import AuditScanner from "../audit/AuditScanner";

export default function Relabel() {
  const [box, setBox] = useState(null);       // container being verified
  const [version, setVersion] = useState(0);   // reload the list after a verification

  if (box) {
    return (
      <AuditScanner
        key={box.id}
        boxId={box.id}
        startPath={`/roll-labels/box/${box.id}/verify`}
        relabel
        onChanged={() => setVersion((v) => v + 1)}
        onDone={() => { setBox(null); setVersion((v) => v + 1); }}
      />
    );
  }
  return <RollEndLabels key={version} forAuditor onVerify={setBox} />;
}