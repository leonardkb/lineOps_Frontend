// Home screen per role (normalized role: lowercase, no spaces, "_" or "-").
// Only decides where to navigate; the server validates real permissions.
export const ROLE_HOME = {
  lineleader: "/lineleader",
  supervisor: "/admin",
  soporteit: "/line-tv",
  engineer: "/planner",
  skyrina: "/skyrina",
  planner: "/advanced-planning",
  master: "/overview",
  qualityinspector: "/quality-inspector",
  merchant: "/merchant-dashboard",
  admin: "/it-control",
  corte: "/cutting",
  finishedwarehouse: "/fws",
  qualityhead: "/quality-head",
  supermarcado: "/supermarket-plan",
  verificador: "/verificador",
  fabricwarehouse: "/fabric-warehouse",
};

// Roles locked to a single screen (keep in sync with RESTRICTED_ROLES in server1.js)
export const RESTRICTED_PATHS = {
  soporteit: ["/line-tv"],
  skyrina: ["/skyrina"],
};

export const normalizeRole = (role) =>
  String(role || "").toLowerCase().trim().replace(/[\s_-]/g, "");