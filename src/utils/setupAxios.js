// setupAxios.js
// Import this ONCE, at the top of src/index.js (or main.jsx), before the app renders:
//   import "./utils/setupAxios";
//
// The login token now lives in an httpOnly cookie that the browser sends by
// itself. This file makes axios work with that, and sends the user back to the
// login page when the session has expired.
import axios from "axios";

// Send the cookie on every request (needed if the API is ever on another
// subdomain; harmless when it is on the same domain, as it is now).
axios.defaults.withCredentials = true;

// Old code may still add "Authorization: Bearer <localStorage token>".
// That token no longer exists, so remove the header; the cookie is used instead.
axios.interceptors.request.use((config) => {
  if (config.headers) {
    const auth = config.headers.Authorization || config.headers.authorization;
    if (!auth || /Bearer\s+(null|undefined)?\s*$/.test(String(auth))) {
      delete config.headers.Authorization;
      delete config.headers.authorization;
    }
  }
  return config;
});

// Session expired or invalid → forget the saved user and go to the login page.
// (A 403 for "wrong role" is NOT a logout: only the token errors are.)
axios.interceptors.response.use(
  (res) => res,
  (err) => {
    const status = err.response?.status;
    const msg = err.response?.data?.error || "";
    const isLoginCall = err.config?.url?.includes("/api/login");
    const sessionGone =
      status === 401 || (status === 403 && /Invalid or expired token/i.test(msg));

    if (sessionGone && !isLoginCall) {
      localStorage.removeItem("user");
      localStorage.removeItem("token");
      if (window.location.pathname !== "/") window.location.replace("/");
    }
    return Promise.reject(err);
  }
);

// Use this for every "Cerrar sesión" button.
export async function logout() {
  try {
    await axios.post("/api/logout"); // the server deletes the cookie
  } catch {
    /* even if the call fails, log out locally */
  }
  localStorage.removeItem("user");
  localStorage.removeItem("token");
  window.location.replace("/");
}