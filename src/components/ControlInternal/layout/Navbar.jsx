// components/ControlInternal/layout/Navbar.jsx
// White top bar, same look as Almacén de Tela: menu toggle, section name, container search,
// countdown of today's task and the main action («Auditar contenedor»).
import { useState } from "react";
import { PanelLeft, Menu, Search, Timer, ScanLine } from "lucide-react";
import { cx } from "../../FabricWH/fabricShared";
import { mmss } from "../ciUtils";

export default function Navbar({
  title, collapsed = false, onToggleCollapse, onOpenMenu,
  timerLeft = null, onTimerClick, onSearch, onAction,
}) {
  const [q, setQ] = useState("");
  const submit = (e) => { e.preventDefault(); if (q.trim()) onSearch?.(q.trim()); };
  const low = timerLeft != null && timerLeft < 300;
  return (
    <header className={cx("fixed top-0 right-0 left-0 z-20 h-16 bg-white border-b border-slate-200 transition-all",
      collapsed ? "lg:left-20" : "lg:left-64")}>
      <div className="h-full px-4 flex items-center gap-3">
        {/* PDA: open the menu · desktop: collapse / expand it */}
        <button onClick={onOpenMenu} className="lg:hidden p-2 -ml-2 rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Menú">
          <Menu className="w-5 h-5" />
        </button>
        <button onClick={onToggleCollapse} className="hidden lg:inline-flex p-2 -ml-2 rounded-lg text-slate-500 hover:bg-slate-100" aria-label="Contraer menú">
          <PanelLeft className="w-5 h-5" />
        </button>
        <span className="text-sm text-slate-600 truncate">{title}</span>

        <span className="ml-auto" />
        <form onSubmit={submit} className="hidden sm:flex items-center gap-2 w-56 lg:w-72 rounded-xl bg-slate-100 px-3 py-2 focus-within:ring-2 focus-within:ring-indigo-200">
          <Search className="w-4 h-4 text-slate-400" />
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Buscar contenedor, lugar…"
            className="flex-1 min-w-0 bg-transparent text-sm text-slate-700 placeholder:text-slate-400 focus:outline-none" />
        </form>
        {timerLeft != null && (
          <button onClick={onTimerClick}
            className={cx("inline-flex items-center gap-1.5 rounded-xl px-3 py-2 text-sm font-semibold fab-tnum ring-1",
              low ? "bg-red-50 text-red-700 ring-red-200" : "bg-indigo-50 text-indigo-700 ring-indigo-200")}>
            <Timer className="w-4 h-4" />{mmss(timerLeft)}
          </button>
        )}
        <button onClick={onAction}
          className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm hover:bg-indigo-700">
          <ScanLine className="w-4 h-4" /><span className="hidden sm:inline">Auditar contenedor</span>
        </button>
      </div>
    </header>
  );
}