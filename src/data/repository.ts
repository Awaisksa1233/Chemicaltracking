/**
 * The only place that knows where data lives. The server (functions/api) is the
 * source of truth; localStorage is a cache and the fallback when no server answers
 * (for example plain `npm run dev`).
 */
import { siteDate } from "../domain/ops";
import { rollDay, type Action } from "../domain/reducer";
import type { Data, Role } from "../types";
import { createMockData } from "./mock";

const KEY = "rw-chem-data-v4";

export function loadData(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return rollDay(JSON.parse(raw) as Data, siteDate());
  } catch {
    // Unreadable or blocked storage: start from the mock data.
  }
  return rollDay(createMockData(), siteDate());
}

/** Returns false if the data could not be kept. */
export function saveData(data: Data): boolean {
  try {
    localStorage.setItem(KEY, JSON.stringify(data));
    return true;
  } catch {
    // Storage full or blocked: the session still works, it just is not kept.
    return false;
  }
}

export const freshData = () => rollDay(createMockData(), siteDate());

export interface Account {
  id: number;
  username: string;
  name: string;
  role: Role;
}

/** `none`: no server behind this address (stay local). Otherwise the server answered. */
export type ApiResult<T> = { kind: "none" } | { kind: "reply"; ok: boolean; status: number; body: T & { error?: string } };

export async function api<T = unknown>(path: string, method = "GET", payload?: unknown): Promise<ApiResult<T>> {
  try {
    const res = await fetch(path, {
      method,
      headers: payload === undefined ? undefined : { "content-type": "application/json" },
      body: payload === undefined ? undefined : JSON.stringify(payload),
    });
    // Vite's dev server answers unknown paths with HTML; that means there is no API.
    if (!res.headers.get("content-type")?.includes("application/json")) return { kind: "none" };
    return { kind: "reply", ok: res.ok, status: res.status, body: await res.json() };
  } catch {
    return { kind: "none" };
  }
}

export type RemoteResult = { ok: true; data: Data } | { ok: false; status: number };

async function snapshot(path: string, method?: string, payload?: unknown): Promise<RemoteResult> {
  const r = await api<{ data: Data }>(path, method, payload);
  if (r.kind === "none") return { ok: false, status: 0 };
  return r.ok ? { ok: true, data: r.body.data } : { ok: false, status: r.status };
}

export const fetchRemote = () => snapshot("/api/data");
export const sendAction = (action: Action) => snapshot("/api/action", "POST", action);

/** Browser copy of the data is only for local mode; drop it once a server is in charge. */
export const clearCache = () => {
  try { localStorage.removeItem(KEY); } catch { /* storage blocked */ }
};
