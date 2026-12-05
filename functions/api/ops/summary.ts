import type { MissedRun, OpsSummary } from "../../../src/domain/ops";
import type { Env } from "../../_lib/db";
import { ok, requireUser } from "../../_lib/http";
import { siteDate } from "../../_lib/ops";

/** GET — what needs attention across the team-operations modules. Read-only; no records are changed. */
export const onRequestGet = async ({ request, env }: { request: Request; env: Env }): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const today = siteDate();
  const weekAgo = siteDate(new Date(Date.now() - 7 * 86_400_000));
  const q = <T>(sql: string, ...args: unknown[]) => env.DB.prepare(sql).bind(...args).all<T>().then((r) => r.results);
  const [overdueTasks, missedRuns, openIssues, lowSupplies] = await Promise.all([
    q<OpsSummary["overdueTasks"][number]>(
      `SELECT t.id, t.title, t.due_date AS dueDate, u.name AS assigneeName FROM tasks t LEFT JOIN users u ON u.id = t.assignee_id
       WHERE t.status != 'done' AND t.due_date < ? ORDER BY t.due_date LIMIT 50`, today),
    q<MissedRun>(
      `SELECT r.id, r.name, r.run_date AS date,
         (SELECT COUNT(*) FROM run_items i WHERE i.run_id = r.id AND i.done = 1) AS done,
         (SELECT COUNT(*) FROM run_items i WHERE i.run_id = r.id) AS total
       FROM checklist_runs r WHERE r.run_date < ? AND r.run_date >= ? AND r.completed_at IS NULL ORDER BY r.run_date DESC`, today, weekAgo),
    q<OpsSummary["openIssues"][number]>(
      "SELECT id, title, area, status FROM issues WHERE severity = 'high' AND status != 'resolved' ORDER BY id LIMIT 50"),
    q<OpsSummary["lowSupplies"][number]>(
      "SELECT id, name, unit, qty, min_qty AS minQty FROM supplies WHERE active = 1 AND min_qty > 0 AND qty <= min_qty ORDER BY name LIMIT 50"),
  ]);
  return ok({ summary: { overdueTasks, missedRuns, openIssues, lowSupplies } satisfies OpsSummary });
};
