import { useState } from "react";
import { useNavigate } from "react-router-dom";
import axios from "axios";
import SplashScreen from "./SplashScreen";
// Role home pages, shared with RouteGuard. Adjust the path to where roleHome.js is.
import { ROLE_HOME, normalizeRole } from "../utils/roleHome";

export default function LoginPage() {
  const navigate = useNavigate();
  const [showSplash, setShowSplash] = useState(true);

  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  const handleLogin = async (e) => {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const response = await axios.post("/api/login", {
        username,
        password
      });

      const user = response.data.user;

      const roleNorm = normalizeRole(user?.role);

      // The token is now in an httpOnly cookie set by the server; JavaScript
      // can't read it. Only the user's name/role is kept here, for the screens.
            // Placeholder only: the real token is in the httpOnly cookie.
      // Old pages check that "token" exists; this keeps them working.
      // The server ignores this value and uses the cookie instead.
      localStorage.setItem("token", "cookie");
      localStorage.setItem("user", JSON.stringify(user));

      navigate(ROLE_HOME[roleNorm] || "/", { replace: true });
    } catch (err) {
      if (err.response && err.response.data) {
        setError(err.response.data.error || "Error al iniciar sesión");
      } else if (err.code === "ERR_NETWORK") {
        setError(
          "No se puede conectar al servidor. Intente nuevamente."
        );
      } else {
        setError("Error de red. Intente nuevamente.");
      }
      // No registrar `err`: err.config.data contiene usuario y contraseña en texto plano.
    } finally {
      setLoading(false);
    }
  };

  // If splash screen is showing, render it
  if (showSplash) {
    return <SplashScreen onFinish={() => setShowSplash(false)} />;
  }

  return (
    <div className="min-h-screen flex items-center justify-center bg-gray-100 px-4">
      <div className="w-full max-w-md rounded-2xl bg-white shadow-lg p-6 sm:p-8">
        
        {/* Title */}
        <h1 className="text-2xl font-semibold text-gray-900 text-center">
          Sistema de Producción de Líneas
        </h1>

        {/* Subtitle */}
        <p className="text-sm text-gray-600 text-center mt-1">
          Ingrese sus credenciales para continuar
        </p>

        <form onSubmit={handleLogin} className="mt-6 space-y-4">
          
          {/* Username */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Usuario
            </label>
            <input
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="Ingrese usuario"
              className="w-full rounded-xl border border-gray-300 px-4 py-2
                         focus:outline-none focus:ring-2 focus:ring-gray-900/20"
              required
            />
          </div>

          {/* Password */}
          <div>
            <label className="block text-sm font-medium text-gray-700 mb-1">
              Contraseña
            </label>
            <input
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="Ingrese contraseña"
              className="w-full rounded-xl border border-gray-300 px-4 py-2
                         focus:outline-none focus:ring-2 focus:ring-gray-900/20"
              required
            />
          </div>

          {/* Error */}
          {error && (
            <div className="text-sm text-red-600 bg-red-50 border border-red-200 rounded-xl px-3 py-2">
              {error}
            </div>
          )}

          {/* Login Button */}
          <button
            type="submit"
            disabled={loading}
            className="w-full rounded-xl bg-gray-900 text-white py-2.5
                       font-medium hover:bg-gray-800 active:bg-gray-900
                       disabled:opacity-50 disabled:cursor-not-allowed"
          >
            {loading ? "Iniciando sesión..." : "Iniciar sesión"}
          </button>
        </form>

        {/* Footer Note */}
        <div className="mt-6 text-xs text-gray-500 text-center">
          Solo usuarios autorizados. Contacte al administrador del sistema para obtener acceso.
        </div>

        {/* Server Status */}
        <div className="mt-4 text-xs text-center">
          <p className="block mt-1 text-gray-400">developed by LK</p>
        </div>
      </div>
    </div>
  );
}