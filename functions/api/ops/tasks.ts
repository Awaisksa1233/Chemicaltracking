import { TASK_STATUSES, PRIORITIES, type Priority, type Task, type TaskStatus } from "../../../src/domain/ops";
import { canOps } from "../../../src/domain/permissions";
import type { User } from "../../_lib/auth";
import type { D1Like, Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { commentCounts, nowIso, optDate, photosFor, posInt, removeAttached, siteDate, text } from "../../_lib/ops";

type Ctx = { request: Request; env: Env; params: { id: string } };

interface Row {
  id: number; title: string; notes: string; priority: Priority; status: TaskStatus; due_date: string | null;
  assignee_id: number | null; assignee_name: string | null; created_by: number | null; created_by_name: string | null;
  done_by_name: string | null; done_at: string | null; created_at: string; source_issue_id: number | null;
}

const SELECT = `SELECT t.id, t.title, t.notes, t.priority, t.status, t.due_date, t.assignee_id, a.name AS assignee_name,
  t.created_by, c.name AS created_by_name, d.name AS done_by_name, t.done_at, t.created_at, t.source_issue_id
  FROM tasks t LEFT JOIN users a ON a.id = t.assignee_id LEFT JOIN users c ON c.id = t.created_by LEFT JOIN users d ON d.id = t.done_by`;

/** Everything unfinished and what was finished in the last 30 days; or just task `only`. */
async function list(db: D1Like, only?: number): Promise<Task[]> {
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const rows = only === undefined
    ? await db.prepare(`${SELECT} WHERE t.status != 'done' OR t.done_at >= ? ORDER BY t.id`).bind(cutoff).all<Row>()
    : await db.prepare(`${SELECT} WHERE t.id = ?`).bind(only).all<Row>();
  const [photos, counts] = await Promise.all([photosFor(db, "task"), commentCounts(db, "task")]);
  return rows.results.map((r) => ({
    id: r.id, title: r.title, notes: r.notes, priority: r.priority, status: r.status, dueDate: r.due_date,
    assigneeId: r.assignee_id, assigneeName: r.assignee_name, createdById: r.created_by, createdByName: r.created_by_name,
    doneByName: r.done_by_name, doneAt: r.done_at, createdAt: r.created_at, sourceIssueId: r.source_issue_id,
    commentCount: counts.get(r.id) ?? 0, photos: photos.get(r.id) ?? [],
  }));
}

const userExists = async (db: D1Like, id: number) => !!(await db.prepare("SELECT id FROM users WHERE id = ?").bind(id).first());

/** Who may a task be assigned to? Managers: anyone. Everyone else: only themselves (or nobody). */
async function assigneeProblem(db: D1Like, user: User, assigneeId: number | null): Promise<string | null> {
  if (assigneeId === null) return null;
  if (assigneeId !== user.id && !canOps(user.role, "taskAssignOthers")) return "Only a supervisor or manager can assign tasks to others";
  return (await userExists(db, assigneeId)) ? null : "No such person";
}

export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  return ok({ today: siteDate(), tasks: await list(env.DB) });
};

/** POST { title, notes?, priority?, dueDate?, assigneeId?, sourceIssueId? } */
export const onRequestPost = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const b = await readJson(request);
  const title = text(b?.title, 120);
  const notes = text(b?.notes, 2000, true);
  const priority = (b?.priority ?? "normal") as Priority;
  const due = optDate(b?.dueDate);
  if (!b || !title || notes === null || !PRIORITIES.includes(priority) || (b.dueDate !== undefined && due === undefined)) {
    return fail("Give the task a title (up to 120 characters); check priority and due date", 400);
  }
  // Without an assignee, a manager's task is unassigned; anyone else's is their own.
  const assigneeId = b.assigneeId === undefined ? (canOps(auth.user.role, "taskAssignOthers") ? null : auth.user.id) : b.assigneeId === null ? null : posInt(b.assigneeId);
  if (b.assigneeId !== undefined && b.assigneeId !== null && assigneeId === null) return fail("No such person", 400);
  const problem = await assigneeProblem(env.DB, auth.user, assigneeId);
  if (problem) return fail(problem, problem.startsWith("Only") ? 403 : 400);
  const res = await env.DB.prepare(
    "INSERT INTO tasks (title, notes, priority, due_date, assignee_id, created_by, source_issue_id, created_at) VALUES (?, ?, ?, ?, ?, ?, ?, ?)",
  ).bind(title, notes, priority, due ?? null, assigneeId, auth.user.id, posInt(b.sourceIssueId), nowIso()).run();
  return ok({ task: (await list(env.DB, res.meta.last_row_id))[0] });
};

/** PATCH { status?, title?, notes?, priority?, dueDate?, assigneeId? } */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  const row = await env.DB.prepare("SELECT created_by, assignee_id, status FROM tasks WHERE id = ?")
    .bind(id).first<{ created_by: number | null; assignee_id: number | null; status: TaskStatus }>();
  if (!row) return fail("Not found", 404);
  const b = await readJson(request);
  if (!b) return fail("Body must be JSON", 400);

  const sets: string[] = [];
  const vals: unknown[] = [];
  const set = (col: string, v: unknown) => { sets.push(`${col} = ?`); vals.push(v); };

  // Anyone may move a task along. Changing what it says is for managers and the person who made it.
  const mayEdit = canOps(auth.user.role, "anyEdit") || row.created_by === auth.user.id;
  const editing = ["title", "notes", "priority", "dueDate"].some((k) => b[k] !== undefined);
  if (editing && !mayEdit) return fail("Not allowed", 403);

  if (b.title !== undefined) { const v = text(b.title, 120); if (!v) return fail("Title is required", 400); set("title", v); }
  if (b.notes !== undefined) { const v = text(b.notes, 2000, true); if (v === null) return fail("Notes are too long", 400); set("notes", v); }
  if (b.priority !== undefined) { if (!PRIORITIES.includes(b.priority as Priority)) return fail("Unknown priority", 400); set("priority", b.priority); }
  if (b.dueDate !== undefined) { const v = optDate(b.dueDate); if (v === undefined) return fail("Invalid due date", 400); set("due_date", v); }
  if (b.assigneeId !== undefined) {
    const v = b.assigneeId === null ? null : posInt(b.assigneeId);
    if (b.assigneeId !== null && v === null) return fail("No such person", 400);
    const problem = await assigneeProblem(env.DB, auth.user, v);
    if (problem) return fail(problem, problem.startsWith("Only") ? 403 : 400);
    set("assignee_id", v);
  }
  if (b.status !== undefined) {
    if (!TASK_STATUSES.includes(b.status as TaskStatus)) return fail("Unknown status", 400);
    if (b.status !== row.status) {
      set("status", b.status);
      set("done_by", b.status === "done" ? auth.user.id : null);
      set("done_at", b.status === "done" ? nowIso() : null);
    }
  }
  if (sets.length) await env.DB.prepare(`UPDATE tasks SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, id).run();
  return ok({ task: (await list(env.DB, id))[0] });
};

export const onRequestDelete = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "taskDelete"));
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  if (!(await env.DB.prepare("SELECT id FROM tasks WHERE id = ?").bind(id).first())) return fail("Not found", 404);
  await removeAttached(env, "task", id);
  await env.DB.prepare("DELETE FROM tasks WHERE id = ?").bind(id).run();
  return ok({ ok: true });
};
