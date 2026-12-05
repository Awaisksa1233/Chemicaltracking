/**
 * The only place that knows where data lives. The server (functions/api) is the
 * source of truth; localStorage is a cache and the fallback when no server answers
 * (for example plain `npm run dev`).
 */
import type { Action } from "../domain/reducer";
import type { Data } from "../types";
import { createMockData } from "./mock";

const KEY = "rw-chem-data-v4";

export function loadData(): Data {
  try {
    const raw = localStorage.getItem(KEY);
    if (raw) return JSON.parse(raw) as Data;
  } catch {
    // Unreadable or blocked storage: start from the mock data.
  }
  return createMockData();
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

export const freshData = createMockData;

/** Why a server call failed: no server at all (stay local) or the server said no. */
export type RemoteResult = { ok: true; data: Data } | { ok: false; reachable: boolean };

async function call(path: string, init?: RequestInit): Promise<RemoteResult> {
  try {
    const res = await fetch(path, init);
    // No Functions behind this address (Vite dev server answers with HTML or 404).
    if (!res.headers.get("content-type")?.includes("application/json")) return { ok: false, reachable: false };
    if (!res.ok) return { ok: false, reachable: true };
    const body = (await res.json()) as { data: Data };
    return { ok: true, data: body.data };
  } catch {
    return { ok: false, reachable: false };
  }
}

export const fetchRemote = () => call("/api/data");

export const sendAction = (action: Action) =>
  call("/api/action", {
    method: "POST",
    headers: { "content-type": "application/json" },
    body: JSON.stringify(action),
  });
