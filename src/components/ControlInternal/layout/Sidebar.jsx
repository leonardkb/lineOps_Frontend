// components/ControlInternal/layout/Sidebar.jsx
// Left menu, same look as Almacén de Tela: dark full-height column with the app badge,
// grouped entries (active one with a yellow bar), «Contraer menú» and the user at the bottom.
//   collapsed  icons only (desktop)            open / onClose  slide-in panel (PDA)
//   badges     { [key]: number }  small yellow counter next to an entry
import { ShieldCheck, PanelLeftClose, PanelLeftOpen, LogOut } from "lucide-react";
import { cx } from "../../FabricWH/fabricShared";
import { MENU, initials, SIDEBAR_BG } from "../ciUtils";

export default function Sidebar({
  section, onSelect, badges = {}, collapsed = false, onToggleCollapse,
  open = false, onClose, user, onLogout,
}) {
  const name = user?.full_name || user?.username || "Control interno";
  // inPanel: the PDA panel has no «Contraer menú»
  const nav = (narrow, inPanel = false) => (
    <div className="h-full flex flex-col text-slate-200" style={{ background: SIDEBAR_BG }}>
      {/* App badge */}
      <div className={cx("h-16 flex items-center gap-3 shrink-0", narrow ? "justify-center px-2" : "px-5")}>
        <span className="w-10 h-10 rounded-xl bg-amber-400 grid place-items-center shrink-0 shadow-sm" style={{ color: SIDEBAR_BG }}>
          <ShieldCheck className="w-5 h-5" />
        </span>
        {!narrow && (
          <span className="min-w-0">
            <span className="block font-semibold text-white leading-tight truncate">Control interno</span>
            <span className="block text-xs text-slate-400 truncate">Auditoría · Almacenes</span>
          </span>
        )}
      </div>

      {/* Entries */}
      <nav className="flex-1 overflow-y-auto px-3 pb-4">
        {MENU.map((g) => (
          <div key={g.group} className="mt-3">
            {!narrow
              ? <div className="px-3 pb-1.5 text-[11px] text-slate-400">{g.group}</div>
              : <div className="mx-3 mb-2 border-t border-white/10" />}
            <div className="space-y-1">
              {g.items.map((m) => {
                const active = section === m.key;
                const badge = badges[m.key];
                return (
                  <button key={m.key} onClick={() => onSelect(m.key)} title={narrow ? m.label : undefined}
                    className={cx("relative w-full flex items-center gap-3 rounded-xl py-2.5 text-sm text-left transition-colors",
                      narrow ? "justify-center px-0" : "px-3",
                      active ? "bg-white/10 text-white font-semibold" : "text-slate-200 hover:bg-white/5")}>
                    {active && <span className="absolute left-0 top-2 bottom-2 w-1 rounded-r bg-amber-400" />}
                    <m.icon className={cx("w-[18px] h-[18px] shrink-0", active ? "text-amber-300" : "text-slate-300")} />
                    {!narrow && <span className="flex-1 truncate">{m.label}</span>}
                    {badge > 0 && (narrow
                      ? <span className="absolute top-1.5 right-2 w-2 h-2 rounded-full bg-amber-400" />
                      : <span className="px-1.5 rounded-full bg-amber-400 text-xs font-bold text-center" style={{ color: SIDEBAR_BG, minWidth: 22 }}>{badge}</span>)}
                  </button>
                );
              })}
            </div>
          </div>
        ))}
      </nav>

      {/* Collapse + user */}
      <div className="border-t border-white/10 px-3 py-3 space-y-2 shrink-0">
        {onToggleCollapse && !inPanel && (
          <button onClick={onToggleCollapse}
            className={cx("w-full flex items-center gap-3 rounded-xl py-2 text-sm text-slate-300 hover:bg-white/5", narrow ? "justify-center" : "px-3")}>
            {narrow ? <PanelLeftOpen className="w-[18px] h-[18px]" /> : <PanelLeftClose className="w-[18px] h-[18px]" />}
            {!narrow && <span className="flex-1 text-left">Contraer menú</span>}
          </button>
        )}
        <div className={cx("flex items-center gap-3 py-1", narrow ? "justify-center" : "px-2")}>
          <span className="w-9 h-9 rounded-full bg-white/10 text-white grid place-items-center text-xs font-semibold shrink-0">{initials(name)}</span>
          {!narrow && (
            <span className="min-w-0 flex-1">
              <span className="block text-sm text-white truncate">{name}</span>
              <span className="block text-xs text-slate-400 truncate">{user?.role || "control_internal"}</span>
            </span>
          )}
          {!narrow && (
            <button onClick={onLogout} title="Salir" className="p-1.5 rounded-md text-slate-300 hover:text-white hover:bg-white/10">
              <LogOut className="w-[18px] h-[18px]" />
            </button>
          )}
        </div>
      </div>
    </div>
  );

  return (
    <>
      {/* Desktop: fixed column (w-64, or w-20 when collapsed) */}
      <aside className={cx("hidden lg:block fixed inset-y-0 left-0 z-30 transition-all", collapsed ? "w-20" : "w-64")}>
        {nav(collapsed)}
      </aside>
      {/* PDA / phone: slides in over the page */}
      {open && (
        <div className="lg:hidden fixed inset-0 z-40">
          <div className="absolute inset-0 bg-slate-900/50" onClick={onClose} />
          <aside className="absolute inset-y-0 left-0 w-72 shadow-xl">{nav(false, true)}</aside>
        </div>
      )}
    </>
  );
}