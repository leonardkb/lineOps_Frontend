// Home screen per role. Only decides where to navigate; the server validates real permissions.
// Keys can be written either way ("control_internal" or "controlinternal"): they are
// normalized below the same way as the user's role (lowercase, no spaces, "_" or "-").

export const normalizeRole = (role) =>
  String(role || "").toLowerCase().trim().replace(/[\s_-]/g, "");

const byRole = (map) =>
  Object.fromEntries(Object.entries(map).map(([k, v]) => [normalizeRole(k), v]));

export const ROLE_HOME = byRole({
  line_leader: "/lineleader",
  supervisor: "/admin",
  soporte_it: "/line-tv",
  engineer: "/planner",
  skyrina: "/skyrina",
  planner: "/advanced-planning",
  master: "/overview",
  quality_inspector: "/quality-inspector",
  merchant: "/merchant-dashboard",
  admin: "/it-control",
  corte: "/cutting",
  finished_warehouse: "/fws",
  quality_head: "/quality-head",
  supermarcado: "/supermarket-plan",
  verificador: "/verificador",
  fabric_warehouse: "/fabric-warehouse",
  control_internal: "/control-internal",
});

// Roles locked to a single screen (keep in sync with RESTRICTED_ROLES in server1.js)
export const RESTRICTED_PATHS = byRole({
  soporte_it: ["/line-tv"],
  skyrina: ["/skyrina"],
  control_internal: ["/control-internal"],
});