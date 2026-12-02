// components/ControlInternal/containers/ContainersView.jsx
// Almacén de Tela — container view of control interno: the same rack view as the CEO
// (CeoControlInternal/ContainerRackView): racks with Arriba / Abajo, colors by last audit,
// neighbours, and per-rack analytics. From a container, «Auditoría espontánea» opens
// its audit in Auditoría espontánea.
import ContainerRackView from "../../CeoControlInternal/ContainerRackView";

export default function ContainersView({ onAudit, query = "" }) {
  return <ContainerRackView onAudit={onAudit} query={query} />;
}