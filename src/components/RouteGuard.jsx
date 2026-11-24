import { Navigate, useLocation } from "react-router-dom";
import { RESTRICTED_PATHS, normalizeRole } from "../utils/roleHome";

// Pages that work without logging in
const PUBLIC_PATHS = ["/"];

// Keeps visitors on the pages they are allowed to see.
// UX only: the server still enforces real access on every request.
export default function RouteGuard({ children }) {
  const { pathname } = useLocation();
  const token = localStorage.getItem("token");

  // Not logged in: only the public pages (the login page)
  if (!token) {
    return PUBLIC_PATHS.includes(pathname) ? children : <Navigate to="/" replace />;
  }

  let user = null;
  try {
    user = JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    user = null;
  }

  // Single-screen roles (soporte_it, skyrina): only their own page or the login page
  const allowed = RESTRICTED_PATHS[normalizeRole(user?.role)];
  const onLogin = pathname === "/";
  const onAllowedPage = allowed?.some((p) => pathname === p || pathname.startsWith(p + "/"));

  if (allowed && !onLogin && !onAllowedPage) {
    return <Navigate to={allowed[0]} replace />;
  }
  return children;
}