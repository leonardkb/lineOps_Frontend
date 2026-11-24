/* global __APP_VERSION__ */
import { useEffect, useRef, useState } from "react";
import { useLocation } from "react-router-dom";

// How often to look for a new deployment
const CHECK_MS = 5 * 60 * 1000;

// Version of the frontend build running in this tab (set by vite.config.js)
const FRONT_VERSION = typeof __APP_VERSION__ !== "undefined" ? __APP_VERSION__ : null;

// Unattended screens reload by themselves instead of waiting for a click
const AUTO_RELOAD_PATHS = ["/line-tv"];
const AUTO_RELOAD_DELAY_MS = 10 * 1000;

// Remembers which versions this tab already reloaded for, so the bar never loops
const RELOADED_KEY = "updateBanner:reloadedFor";

const fetchVersion = async (url) => {
  try {
    const res = await fetch(url, { cache: "no-store" });
    if (!res.ok) return null;
    const data = await res.json(); // throws if CloudFront returned index.html
    return data?.version || null;
  } catch {
    return null;
  }
};

// Shows a bar asking the user to refresh when the frontend or the backend was redeployed.
export default function UpdateBanner() {
  const { pathname } = useLocation();
  const [updateReady, setUpdateReady] = useState(false);
  const backendVersionRef = useRef(null);
  const seenRef = useRef("");

  const reloadNow = () => {
    try {
      sessionStorage.setItem(RELOADED_KEY, seenRef.current);
    } catch {
      /* storage unavailable: reload anyway */
    }
    setUpdateReady(false); // hide the bar right away
    window.location.reload();
  };

  useEffect(() => {
    if (updateReady) return;

    const check = async () => {
      let changed = false;

      // Frontend: compare the deployed build with the one running in this tab
      const front = await fetchVersion(`/version.json?t=${Date.now()}`);
      if (FRONT_VERSION && front && front !== FRONT_VERSION) changed = true;

      // Backend: compare with the version seen when this tab first checked
      const back = await fetchVersion("/api/version");
      if (back) {
        if (backendVersionRef.current === null) backendVersionRef.current = back;
        else if (back !== backendVersionRef.current) changed = true;
      }

      if (!changed) return;

      const seen = `${front}|${back}`;
      seenRef.current = seen;

      // Already reloaded for exactly these versions: the server is serving a stale file.
      let alreadyReloaded = false;
      try {
        alreadyReloaded = sessionStorage.getItem(RELOADED_KEY) === seen;
      } catch {
        alreadyReloaded = false;
      }
      if (alreadyReloaded) {
        console.warn("UpdateBanner: versions still differ after reloading; version.json is probably cached", {
          app: FRONT_VERSION,
          versionJson: front,
          backend: back,
        });
        return;
      }

      setUpdateReady(true);
    };

    check();
    const timer = setInterval(check, CHECK_MS);
    const onVisible = () => {
      if (document.visibilityState === "visible") check();
    };
    document.addEventListener("visibilitychange", onVisible);

    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisible);
    };
  }, [updateReady]);

  const autoReload =
    updateReady && AUTO_RELOAD_PATHS.some((p) => pathname === p || pathname.startsWith(p + "/"));

  useEffect(() => {
    if (!autoReload) return;
    const t = setTimeout(reloadNow, AUTO_RELOAD_DELAY_MS);
    return () => clearTimeout(t);
  }, [autoReload]);

  if (!updateReady) return null;

  return (
    <div
      role="status"
      className="fixed inset-x-0 bottom-0 z-50 flex justify-center px-4 pb-4 pointer-events-none"
    >
      <div className="pointer-events-auto flex flex-wrap items-center gap-3 rounded-xl bg-gray-900 text-white px-5 py-3 shadow-lg">
        <span className="text-sm">
          {autoReload
            ? "Hay una nueva versión del sistema. Actualizando en unos segundos…"
            : "Hay una nueva versión del sistema. Actualice para seguir trabajando con la última versión."}
        </span>
        <button
          type="button"
          onClick={reloadNow}
          className="rounded-lg bg-white text-gray-900 px-4 py-1.5 text-sm font-medium
                     hover:bg-gray-100 focus:outline-none focus-visible:ring-2 focus-visible:ring-white/60"
        >
          Actualizar
        </button>
      </div>
    </div>
  );
}