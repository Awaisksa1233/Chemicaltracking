/**
 * The only place that knows where data lives. It is mock data kept in localStorage
 * for now; replace these functions with API calls when a backend exists.
 */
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
