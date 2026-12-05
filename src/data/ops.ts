/** Client side of the team-operations API (/api/ops/*). These screens need the server. */
import { useCallback, useEffect, useState } from "react";
import { api } from "./repository";

export type Sent<T> = { ok: true; body: T } | { ok: false; error: string };

/** Send a change. The server's message is returned as is so the reason is not lost. */
export async function send<T = unknown>(path: string, method: "POST" | "PATCH" | "DELETE", payload?: unknown): Promise<Sent<T>> {
  const r = await api<T>(path, method, method === "DELETE" ? undefined : payload ?? {});
  if (r.kind === "none") return { ok: false, error: "" };
  if (r.ok) return { ok: true, body: r.body };
  if (r.status === 401) window.location.reload(); // session ended: the sign-in screen takes over
  return { ok: false, error: r.body.error ?? "" };
}

/** Loads `path`, then refreshes every 30 s while the tab is visible and whenever it comes back into view. */
export function useOps<T>(path: string) {
  const [data, setData] = useState<T | null>(null);
  const [error, setError] = useState(false);

  const load = useCallback(async () => {
    const r = await api<T>(path);
    if (r.kind === "reply" && r.ok) { setData(r.body); setError(false); }
    else if (r.kind === "reply" && r.status === 401) window.location.reload();
    else setError(true);
  }, [path]);

  useEffect(() => {
    void load();
    const tick = () => document.visibilityState === "visible" && void load();
    const timer = setInterval(tick, 30_000);
    document.addEventListener("visibilitychange", tick);
    return () => { clearInterval(timer); document.removeEventListener("visibilitychange", tick); };
  }, [load]);

  return { data, error, reload: load };
}

export interface Person { id: number; name: string }

/** Everyone who can sign in, for assignee pickers. */
export function usePeople(): Person[] {
  const { data } = useOps<{ users: Person[] }>("/api/users?basic=1");
  return data?.users ?? [];
}
