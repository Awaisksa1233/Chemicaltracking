/**
 * Server-side storage and action handling. The client sends the same actions it
 * uses locally; the server applies them with the shared reducer, so the rules
 * live in one place (src/domain).
 */
import { createMockData } from "../../src/data/mock";
import { siteDate } from "../../src/domain/ops";
import { reducer, rollDay, type Action } from "../../src/domain/reducer";
import type { Data } from "../../src/types";
import type { User } from "./auth";
import type { D1Like } from "./db";

export type { D1Like, Env } from "./db";

export interface Snapshot {
  version: number;
  data: Data;
}

const MAX_RETRIES = 4;

const ACTION_TYPES = [
  "saveReadings", "refill", "saveCarDay", "updateChemical", "toggleProgram",
  "updateTank", "setCounterStart", "addPumpLog", "ackAlert", "resolveAlert", "replace",
] as const;

export function isAction(value: unknown): value is Action {
  const type = (value as { type?: unknown } | null)?.type;
  return typeof type === "string" && (ACTION_TYPES as readonly string[]).includes(type);
}

export async function readSnapshot(db: D1Like): Promise<Snapshot> {
  const row = await db.prepare("SELECT version, json FROM site_data WHERE id = ?").bind(1)
    .first<{ version: number; json: string }>();
  // The stored copy keeps the date it was last saved on; move it to the site's today. The next saved action persists it.
  if (row) return { version: row.version, data: rollDay(JSON.parse(row.json) as Data, siteDate()) };
  // First request ever: seed with the demo data. INSERT OR IGNORE keeps this safe if two race.
  const data = createMockData();
  await db.prepare("INSERT OR IGNORE INTO site_data (id, version, json, updated_at) VALUES (1, 1, ?, ?)")
    .bind(JSON.stringify(data), new Date().toISOString()).run();
  const again = await db.prepare("SELECT version, json FROM site_data WHERE id = ?").bind(1)
    .first<{ version: number; json: string }>();
  return { version: again!.version, data: rollDay(JSON.parse(again!.json) as Data, siteDate()) };
}

/** Applies one action and saves it. Retries if someone else saved in between. */
export async function applyAction(db: D1Like, action: Action, user?: User): Promise<Snapshot> {
  // A client may not supply data: "replace" always means "reset to the demo data".
  let safe: Action = action.type === "replace" ? { type: "replace", data: createMockData() } : action;
  // The record shows who really did the refill, not whatever name the client typed.
  if (safe.type === "refill" && user) safe = { ...safe, by: user.name };
  for (let attempt = 0; attempt < MAX_RETRIES; attempt++) {
    const current = await readSnapshot(db);
    const next = reducer(current.data, safe);
    const result = await db
      .prepare("UPDATE site_data SET version = ?, json = ?, updated_at = ? WHERE id = 1 AND version = ?")
      .bind(current.version + 1, JSON.stringify(next), new Date().toISOString(), current.version).run();
    if (result.meta.changes === 1) return { version: current.version + 1, data: next };
  }
  throw new Error("conflict");
}
