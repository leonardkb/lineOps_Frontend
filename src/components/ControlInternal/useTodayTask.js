// components/ControlInternal/useTodayTask.js
// Today's recurring task, shared by the dashboard and the recurring audit.
// The countdown runs locally from the seconds the server reports;
// refreshed when the time is over and every 30 s while running.
import { useState, useEffect, useCallback, useRef } from "react";
import { api, post } from "../FabricWH/fabricShared";

export default function useTodayTask() {
  const [data, setData] = useState(null);
  const [error, setError] = useState(null);
  const [left, setLeft] = useState(null);
  const loadedAt = useRef(0);

  const apply = (d) => {
    setData(d); setError(null);
    loadedAt.current = Date.now();
    setLeft(d?.task?.status === "in_progress" ? d.task.seconds_left : null);
  };
  const load = useCallback(async () => {
    try { apply(await api("/control-internal/today")); } catch (e) { setError(e.message); }
  }, []);
  const start = async () => apply(await post("/control-internal/today/start", {}));

  useEffect(() => { load(); }, [load]);

  // Tick every second; refresh when the time is over and every 30 s while running.
  const running = data?.task?.status === "in_progress";
  useEffect(() => {
    if (!running) return undefined;
    const base = data.task.seconds_left;
    const id = setInterval(() => {
      const s = base - Math.floor((Date.now() - loadedAt.current) / 1000);
      setLeft(Math.max(0, s));
      if (s <= 0) { clearInterval(id); load(); }
    }, 1000);
    const poll = setInterval(load, 30000);
    return () => { clearInterval(id); clearInterval(poll); };
  }, [running, data, load]);

  return { data, error, left, load, start };
}