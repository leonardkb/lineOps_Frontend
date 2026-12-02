// NavCeo.jsx - CEO specific navigation bar
import { useState, useEffect, useCallback, useRef } from "react";
import { ChevronDown, Layers, PackageCheck, ShieldCheck } from "lucide-react";
import { Link, NavLink, useNavigate, useLocation } from "react-router-dom";
import { API_URL } from "../lib/masterCodeCatalog";
import NavFactoryDirector from "./NavFactoryDirector";
// Avisos del Verificador (correcciones de producción y descargas de reportes).
import CeoActivityBell, {
  useVerificadorActivity,
  CeoActivityBanner,
  CeoActivityToasts,
} from "./CeoActivityBell";

// Real role of the logged-in user. The backend reports the Factory Director as
// role "master" (same permissions as the CEO) and keeps the real one in
// actual_role, so we check both.
const getActualRole = () => {
  try {
    const u = JSON.parse(localStorage.getItem("user") || "{}");
    return u.actual_role || u.role || "";
  } catch {
    return "";
  }
};

// Every CEO screen renders <NavCeo />. The Factory Director sees the same
// screens with the Factory Director nav instead — no page needs changing.
export default function NavCeo() {
  if (getActualRole() === "factory_director") return <NavFactoryDirector />;
  return <NavCeoPanel />;
}

function NavCeoPanel() {
  const [open, setOpen] = useState(false);
  const navigate = useNavigate();
  // Avisos del Verificador: un solo estado para campana, banner y tarjetas.
  const activity = useVerificadorActivity();
  const location = useLocation();

  // Pending efficiency-change requests waiting for CEO approval → badge on
  // "Plan Analytics". Counts BOTH sources:
  //   • /api/efficiency-change-requests    (older efficiency permissions)
  //   • /api/planner/style-eff-requests    (Plan Board style standards, general or per line)
  // Refreshed on mount, on window focus, every 60s, and whenever the efficiency
  // screens dispatch "efficiency-permissions-updated".
  const [pendingEff, setPendingEff] = useState(0);

  // Mensajes de baja eficiencia enviados por los jefes de línea (modal 4:45 pm)
  // → badge en "Actual Efficiency". Se cuentan los NO vistos de CUALQUIER día:
  // los que tienen updated_at posterior a la última vez que el CEO abrió esa
  // pantalla (guardado en localStorage como "actualEff_lastSeen").
  const [pendingReasons, setPendingReasons] = useState(0);

  const loadPending = useCallback(async () => {
    const token = localStorage.getItem("token");
    if (!token) return;
    const headers = { Authorization: `Bearer ${token}` };
    // Each source is counted on its own: if one fails, the other still shows.
    const count = async (url, pick) => {
      try {
        const res = await fetch(`${API_URL}${url}`, { headers });
        const data = await res.json().catch(() => null);
        return data?.success ? Number(pick(data)) || 0 : null;
      } catch {
        return null;
      }
    };
    const [legacy, styleStd] = await Promise.all([
      count("/api/efficiency-change-requests?status=pending", (d) => d.pendingCount ?? (d.requests?.length || 0)),
      count("/api/planner/style-eff-requests?status=pending", (d) => d.requests?.length || 0),
    ]);
    if (legacy == null && styleStd == null) return; // both failed — keep the last value
    setPendingEff((legacy || 0) + (styleStd || 0));
  }, []);

  const loadReasons = useCallback(async () => {
    try {
      const token = localStorage.getItem("token");
      if (!token) return;
      // Sin filtro de fecha: incluye también mensajes NO vistos de días previos.
      const res = await fetch(`${API_URL}/api/efficiency-reasons`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      const data = await res.json().catch(() => null);
      if (data?.success) {
        const rows = Array.isArray(data.reasons) ? data.reasons : [];
        // Mientras el CEO está en la pantalla, todo cuenta como visto.
        if (location.pathname === "/actual-efficiency") {
          localStorage.setItem("actualEff_lastSeen", String(Date.now()));
          setPendingReasons(0);
          return;
        }
        const lastSeen = Number(localStorage.getItem("actualEff_lastSeen") || 0);
        const unseen = rows.filter((r) => {
          const t = new Date(r.updated_at).getTime();
          return Number.isFinite(t) ? t > lastSeen : true;
        }).length;
        setPendingReasons(unseen);
      }
    } catch {
      /* ignore — badge just won't update */
    }
  }, [location.pathname]);

  useEffect(() => {
    loadPending();
    loadReasons();
    const id = setInterval(() => {
      loadPending();
      loadReasons();
    }, 60000);
    const onFocus = () => {
      loadPending();
      loadReasons();
    };
    window.addEventListener("focus", onFocus);
    window.addEventListener("efficiency-permissions-updated", loadPending);
    window.addEventListener("efficiency-reasons-updated", loadReasons);
    return () => {
      clearInterval(id);
      window.removeEventListener("focus", onFocus);
      window.removeEventListener("efficiency-permissions-updated", loadPending);
      window.removeEventListener("efficiency-reasons-updated", loadReasons);
    };
  }, [loadPending, loadReasons]);

  // Al entrar a "Actual Efficiency", marca los mensajes como vistos y apaga el badge.
  useEffect(() => {
    if (location.pathname === "/actual-efficiency") {
      localStorage.setItem("actualEff_lastSeen", String(Date.now()));
      setPendingReasons(0);
    }
  }, [location.pathname]);

  const menu = [
    { name: "Production Monitor", path: "/overview" },
    
    { name: "Plan Analytics", path: "/planner-analytics", badge: "eff" },
    { name: "Quality Monitor", path: "/quality-monitor" },
    { name: "Mechanics", path: "/mecanics" },
    { name: "Merchant Analytics", path: "/merchant-analytics" },
    { name: "Cut-Analytics", path: "/cut-order-analytics" },
    // One "Warehouse" entry; its pages open from a dropdown.
    {
      name: "Warehouse",
      key: "warehouse",
      children: [
        { name: "Fabric Warehouse", path: "/fabric-wh-analytics", icon: Layers, hint: "Rollos recibidos, salidas e inventario" },
        { name: "Finished Warehouse", path: "/fwh-analytics", icon: PackageCheck, hint: "Recepción de producto terminado" },
        { name: "Control Interno", path: "/control-internal-analytics", icon: ShieldCheck, hint: "Calendario de tareas, bitácora y racks" },
      ],
    },
  ];

  // Warehouse dropdown (desktop) — closes on outside click, Escape and route change.
  const [whOpen, setWhOpen] = useState(false);
  const whRef = useRef(null);
  useEffect(() => { setWhOpen(false); }, [location.pathname]);
  useEffect(() => {
    if (!whOpen) return undefined;
    const onDown = (e) => { if (whRef.current && !whRef.current.contains(e.target)) setWhOpen(false); };
    const onKey = (e) => { if (e.key === "Escape") setWhOpen(false); };
    document.addEventListener("mousedown", onDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [whOpen]);
  const groupActive = (item) => (item.children || []).some((c) => location.pathname.startsWith(c.path));

  const handleLogout = () => {
    localStorage.removeItem('token');
    localStorage.removeItem('user');
    navigate('/');
  };

  // Cuenta y tooltip por tipo de badge del item de menú.
  const badgeFor = (item) => {
    if (item.badge === "eff") {
      return {
        count: pendingEff,
        title: `${pendingEff} solicitud(es) de eficiencia pendiente(s)`,
      };
    }
    if (item.badge === "reasons") {
      return {
        count: pendingReasons,
        title: `${pendingReasons} mensaje(s) de líneas por baja eficiencia`,
      };
    }
    return null;
  };

  const Badge = ({ count = 0, title = "", className = "" }) =>
    count > 0 ? (
      <span
        title={title}
        className={`inline-flex items-center justify-center min-w-[18px] h-[18px] px-1 rounded-full bg-red-500 text-white text-[11px] font-bold leading-none ${className}`}
      >
        {count > 99 ? "99+" : count}
      </span>
    ) : null;

  const anyPending = pendingEff > 0 || pendingReasons > 0;

  return (
    <nav className="bg-gradient-to-r from-gray-900 to-gray-800 text-white sticky top-0 z-50 shadow-lg">
      <div className="max-w-7xl mx-auto px-4 sm:px-6 lg:px-8 py-3 sm:py-4 flex items-center justify-between">
        
        {/* Title / Brand */}
        <Link to="/overview" className="text-xl sm:text-2xl font-bold bg-gradient-to-r from-blue-400 to-purple-400 bg-clip-text text-transparent">
          Skyrina CEO Panel
        </Link>

        <div className="flex items-center gap-4 lg:gap-6">
        {/* Desktop Menu */}
        <ul className="hidden md:flex gap-6 lg:gap-8 font-medium">
          {menu.map((item) => item.children ? (
            <li key={item.key} className="relative" ref={whRef}>
              <button
                type="button"
                onClick={() => setWhOpen((v) => !v)}
                aria-haspopup="menu"
                aria-expanded={whOpen}
                className={`inline-flex items-center gap-1 cursor-pointer transition duration-200 pb-1 ${
                  groupActive(item)
                    ? "text-blue-400 border-b-2 border-blue-400"
                    : "hover:text-blue-400 hover:border-b-2 hover:border-blue-400"
                }`}
              >
                {item.name}
                <ChevronDown className={`w-4 h-4 transition-transform ${whOpen ? "rotate-180" : ""}`} />
              </button>
              {whOpen && (
                <div role="menu" className="absolute right-0 top-full mt-3 w-64 rounded-xl bg-white text-gray-800 shadow-xl ring-1 ring-black/5 py-1.5 z-50">
                  {item.children.map((c) => (
                    <NavLink
                      key={c.path}
                      to={c.path}
                      role="menuitem"
                      onClick={() => setWhOpen(false)}
                      className={({ isActive }) =>
                        `flex items-start gap-3 px-3 py-2.5 mx-1.5 rounded-lg transition ${
                          isActive ? "bg-blue-50 text-blue-700" : "hover:bg-gray-50"
                        }`
                      }
                    >
                      <c.icon className="w-4 h-4 mt-0.5 shrink-0 text-gray-500" />
                      <span className="min-w-0">
                        <span className="block text-sm font-semibold">{c.name}</span>
                        <span className="block text-xs font-normal text-gray-500">{c.hint}</span>
                      </span>
                    </NavLink>
                  ))}
                </div>
              )}
            </li>
          ) : (
            <li key={item.path}>
              <NavLink
                to={item.path}
                className={({ isActive }) =>
                  `cursor-pointer transition duration-200 ${
                    isActive
                      ? "text-blue-400 border-b-2 border-blue-400 pb-1"
                      : "hover:text-blue-400 hover:border-b-2 hover:border-blue-400 pb-1"
                  }`
                }
              >
                <span className="inline-flex items-center gap-1.5">
                  {item.name}
                  {item.badge && <Badge {...badgeFor(item)} />}
                </span>
              </NavLink>
            </li>
          ))}
          <li>
            <button
              onClick={handleLogout}
              className="cursor-pointer transition duration-200 hover:text-red-400"
            >
              Cerrar sesión
            </button>
          </li>
        </ul>

        {/* Campana del Verificador: visible en escritorio y en móvil */}
        <CeoActivityBell activity={activity} />

        {/* Hamburger Menu Button */}
        <button
          onClick={() => setOpen(!open)}
          className="md:hidden text-2xl cursor-pointer focus:outline-none relative"
          aria-label="Toggle menu"
        >
          {open ? "✕" : "☰"}
          {/* Dot on the hamburger so pending items are visible while collapsed */}
          {!open && anyPending && (
            <span className="absolute -top-1 -right-1 w-2.5 h-2.5 rounded-full bg-red-500" />
          )}
        </button>
        </div>
      </div>

      {/* Banner fijo mientras haya avisos sin ver (todas las pantallas del CEO) */}
      <CeoActivityBanner activity={activity} />
      {/* Tarjetas emergentes cuando llega un aviso nuevo */}
      <CeoActivityToasts activity={activity} />

      {/* Mobile Menu */}
      {open && (
        <div className="bg-gray-800 md:hidden border-t border-gray-700">
          <ul className="flex flex-col gap-3 px-6 py-4 font-medium">
            {menu.map((item) => item.children ? (
              <li key={item.key}>
                <span className={`block py-2 ${groupActive(item) ? "text-blue-400" : "text-gray-300"}`}>{item.name}</span>
                <ul className="ml-3 border-l border-gray-700 flex flex-col">
                  {item.children.map((c) => (
                    <li key={c.path}>
                      <NavLink
                        to={c.path}
                        onClick={() => setOpen(false)}
                        className={({ isActive }) =>
                          `flex items-center gap-2 py-2 pl-3 cursor-pointer transition duration-200 ${
                            isActive ? "text-blue-400" : "hover:text-blue-400"
                          }`
                        }
                      >
                        <c.icon className="w-4 h-4 shrink-0" />
                        {c.name}
                      </NavLink>
                    </li>
                  ))}
                </ul>
              </li>
            ) : (
              <li key={item.path}>
                <NavLink
                  to={item.path}
                  onClick={() => setOpen(false)}
                  className={({ isActive }) =>
                    `block py-2 cursor-pointer transition duration-200 ${
                      isActive
                        ? "text-blue-400 border-l-4 border-blue-400 pl-3"
                        : "hover:text-blue-400 hover:border-l-4 hover:border-blue-400 hover:pl-3"
                    }`
                  }
                >
                  <span className="inline-flex items-center gap-2">
                    {item.name}
                    {item.badge && <Badge {...badgeFor(item)} />}
                  </span>
                </NavLink>
              </li>
            ))}
            <li className="pt-2 border-t border-gray-700">
              <button
                onClick={() => {
                  setOpen(false);
                  handleLogout();
                }}
                className="block w-full text-left py-2 cursor-pointer transition duration-200 hover:text-red-400"
              >
                Cerrar sesión
              </button>
            </li>
          </ul>
        </div>
      )}
    </nav>
  );
}