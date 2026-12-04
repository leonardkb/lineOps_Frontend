import { Navigate, useLocation } from "react-router-dom";
import { RESTRICTED_PATHS, normalizeRole } from "../utils/roleHome";

// Pages that work without logging in
const PUBLIC_PATHS = ["/"];

// Keeps visitors on the pages they are allowed to see.
// UX only: the server still enforces real access on every request.
export default function RouteGuard({ children }) {
  const { pathname } = useLocation();

  // The login token lives in an httpOnly cookie that JavaScript can't see, so
  // "logged in" here means "we have the user saved from the login response".
  // If the cookie has expired, the API answers 401 and the axios interceptor
  // (see setupAxios.js) sends the user back to the login page.
  let user = null;
  try {
    user = JSON.parse(localStorage.getItem("user") || "null");
  } catch {
    user = null;
  }

  // Not logged in: only the public pages (the login page)
  if (!user) {
    return PUBLIC_PATHS.includes(pathname) ? children : <Navigate to="/" replace />;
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