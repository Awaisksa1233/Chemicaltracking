import type { ChecklistShift, MissedRun, Run } from "../../../src/domain/ops";
import { isDate } from "../../../src/domain/ops";
import type { D1Like, Env } from "../../_lib/db";
import { fail, ok, requireUser } from "../../_lib/http";
import { photosFor, siteDate } from "../../_lib/ops";

type Ctx = { request: Request; env: Env; params: { id: string } };

/** Makes today's run for every active template that has none yet. Safe to call at any time. */
export async function ensureRuns(db: D1Like, date: string): Promise<void> {
  const missing = await db.prepare(
    `SELECT t.id, t.name, t.shift FROM checklist_templates t WHERE t.active = 1
     AND NOT EXISTS (SELECT 1 FROM checklist_runs r WHERE r.template_id = t.id AND r.run_date = ?)`,
  ).bind(date).all<{ id: number; name: string; shift: ChecklistShift }>();
  for (const t of missing.results) {
    // The unique (template, date) pair means only one of two racing requests gets to add the items.
    const made = await db.prepare("INSERT OR IGNORE INTO checklist_runs (template_id, run_date, name, shift) VALUES (?, ?, ?, ?)")
      .bind(t.id, date, t.name, t.shift).run();
    if (made.meta.changes !== 1) continue;
    await db.prepare(
      `INSERT INTO run_items (run_id, text, requires_photo, position)
       SELECT ?, text, requires_photo, position FROM template_items WHERE template_id = ? ORDER BY position`,
    ).bind(made.meta.last_row_id, t.id).run();
  }
}

interface RunRow { id: number; name: string; shift: ChecklistShift; run_date: string; completed_at: string | null; completed_by_name: string | null }
interface ItemRow {
  id: number; run_id: number; text: string; requires_photo: number; done: number; done_by_name: string | null;
  done_at: string | null; note: string;
}

export async function loadRuns(db: D1Like, where: string, ...args: unknown[]): Promise<Run[]> {
  const runs = await db.prepare(
    `SELECT r.id, r.name, r.shift, r.run_date, r.completed_at, u.name AS completed_by_name
     FROM checklist_runs r LEFT JOIN users u ON u.id = r.completed_by WHERE ${where} ORDER BY r.id`,
  ).bind(...args).all<RunRow>();
  if (!runs.results.length) return [];
  const ids = runs.results.map((r) => r.id);
  const items = await db.prepare(
    `SELECT i.id, i.run_id, i.text, i.requires_photo, i.done, u.name AS done_by_name, i.done_at, i.note
     FROM run_items i LEFT JOIN users u ON u.id = i.done_by WHERE i.run_id IN (${ids.map(() => "?").join(",")}) ORDER BY i.position, i.id`,
  ).bind(...ids).all<ItemRow>();
  const photos = await photosFor(db, "run_item", items.results.map((i) => i.id));
  return runs.results.map((r) => ({
    id: r.id, name: r.name, shift: r.shift, date: r.run_date, completedAt: r.completed_at, completedByName: r.completed_by_name,
    items: items.results.filter((i) => i.run_id === r.id).map((i) => ({
      id: i.id, text: i.text, requiresPhoto: !!i.requires_photo, done: !!i.done, doneByName: i.done_by_name,
      doneAt: i.done_at, note: i.note, photos: photos.get(i.id) ?? [],
    })),
  }));
}

/** GET /api/ops/checklists[?date=YYYY-MM-DD] — a day's runs (today's are created on the way) and unfinished ones from the last week. */
export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const today = siteDate();
  const asked = new URL(request.url).searchParams.get("date");
  if (asked !== null && !isDate(asked)) return fail("Invalid date", 400);
  const date = asked ?? today;
  if (date === today) await ensureRuns(env.DB, today);
  const weekAgo = siteDate(new Date(Date.now() - 7 * 86_400_000));
  const missed = await env.DB.prepare(
    `SELECT r.id, r.name, r.run_date AS date,
       (SELECT COUNT(*) FROM run_items i WHERE i.run_id = r.id AND i.done = 1) AS done,
       (SELECT COUNT(*) FROM run_items i WHERE i.run_id = r.id) AS total
     FROM checklist_runs r WHERE r.run_date < ? AND r.run_date >= ? AND r.completed_at IS NULL ORDER BY r.run_date DESC, r.id`,
  ).bind(today, weekAgo).all<MissedRun>();
  return ok({ today, date, runs: await loadRuns(env.DB, "r.run_date = ?", date), missed: missed.results });
};
