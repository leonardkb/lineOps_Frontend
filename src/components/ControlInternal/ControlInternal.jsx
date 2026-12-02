// components/ControlInternal/ControlInternal.jsx
// Control interno — page shell, same layout as Almacén de Tela: dark sidebar on the left,
// white top bar, the section on the right.
// Only screen of the role control_internal (/control-internal).
//
//   Dashboard              today's recurring task, pending work, today's audits, past days
//   Auditoría recurrente   every day: 7 random containers to audit within 35 minutes
//   Auditoría espontánea   any extra container, whenever control interno decides
//   Almacenes › Almacén de Tela   container view (by division, last audit)
//
// Server: /api/fabric-warehouse/control-internal/* and /api/fabric-warehouse/audits*.
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { cx, Banner } from "../FabricWH/fabricShared";
import { SECTION_TITLES } from "./ciUtils";
import useTodayTask from "./useTodayTask";
import Navbar from "./layout/Navbar";
import Sidebar from "./layout/Sidebar";
import Dashboard from "./dashboard/Dashboard";
import RecurrentAudit from "./recurrent/RecurrentAudit";
import SpontaneousAudit from "./spontaneous/SpontaneousAudit";
import ContainersView from "./containers/ContainersView";

export default function ControlInternal() {
  const navigate = useNavigate();
  const [section, setSection] = useState("dashboard");
  const [menuOpen, setMenuOpen] = useState(false);          // sidebar on the PDA / phone
  const [collapsed, setCollapsed] = useState(false);        // icons-only sidebar (desktop)
  const [spontBox, setSpontBox] = useState(null);           // container sent from the container view
  const [boxQuery, setBoxQuery] = useState("");             // search from the top bar
  const today = useTodayTask();
  const user = (() => { try { return JSON.parse(localStorage.getItem("user") || "null"); } catch { return null; } })();

  // Same as the other single-screen roles: clear the session and go to the login page.
  const logout = () => {
    localStorage.removeItem("token");
    localStorage.removeItem("user");
    navigate("/", { replace: true });
  };
  const go = (key) => { setSection(key); setMenuOpen(false); };
  const auditBox = (boxId) => { setSpontBox(boxId); go("spontaneous"); };
  const search = (q) => { setBoxQuery(q); go("fabric"); };

  // Yellow counter on «Auditoría recurrente»: containers of today still to audit.
  const t = today.data?.task;
  const toAudit = t && ["pending", "in_progress"].includes(t.status) ? Math.max(0, (t.total || 0) - (t.done || 0)) : 0;
  const [title, subtitle] = SECTION_TITLES[section];

  return (
    <div className="min-h-screen bg-slate-50">
      <Sidebar
        section={section}
        onSelect={go}
        badges={{ recurrent: toAudit }}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        open={menuOpen}
        onClose={() => setMenuOpen(false)}
        user={user}
        onLogout={logout}
      />
      <Navbar
        title={title}
        collapsed={collapsed}
        onToggleCollapse={() => setCollapsed((v) => !v)}
        onOpenMenu={() => setMenuOpen(true)}
        timerLeft={section === "dashboard" || section === "fabric" ? today.left : null}   // no daily task in espontánea
        onTimerClick={() => go("recurrent")}
        onSearch={search}
        onAction={() => go("spontaneous")}
      />

      {/* pt-16 = top bar; lg:pl-64 / lg:pl-20 = sidebar (open / collapsed) on desktop */}
      <main className={cx("pt-16 transition-all", collapsed ? "lg:pl-20" : "lg:pl-64")}>
        {/* Full width: uses the left and right space on big screens */}
        <div className="w-full px-4 sm:px-6 xl:px-10 py-7 space-y-6">
          {section !== "dashboard" && (
            <div>
              <h1 className="text-2xl font-semibold text-slate-900">{title}</h1>
              {subtitle && <p className="text-sm text-slate-500 mt-0.5">{subtitle}</p>}
            </div>
          )}
          {today.error && <Banner kind="err">{today.error}</Banner>}
          {section === "dashboard" && <Dashboard today={today} user={user} onGo={go} />}
          {section === "recurrent" && <RecurrentAudit today={today} />}
          {section === "spontaneous" && <SpontaneousAudit startBoxId={spontBox} onStarted={() => setSpontBox(null)} />}
          {section === "fabric" && <ContainersView onAudit={auditBox} query={boxQuery} />}
        </div>
      </main>
    </div>
  );
}