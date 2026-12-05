import { ISSUE_AREAS, ISSUE_SEVERITIES, ISSUE_STATUSES, type Issue, type IssueArea, type IssueSeverity, type IssueStatus } from "../../../src/domain/ops";
import { canOps } from "../../../src/domain/permissions";
import type { D1Like, Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { commentCounts, nowIso, photosFor, posInt, removeAttached, text } from "../../_lib/ops";

type Ctx = { request: Request; env: Env; params: { id: string } };

interface Row {
  id: number; title: string; description: string; area: IssueArea; severity: IssueSeverity; status: IssueStatus;
  reported_by: number | null; reported_by_name: string | null; assigned_to: number | null; assigned_to_name: string | null;
  resolution_note: string; created_at: string; resolved_at: string | null;
}

const SELECT = `SELECT i.id, i.title, i.description, i.area, i.severity, i.status, i.reported_by, r.name AS reported_by_name,
  i.assigned_to, a.name AS assigned_to_name, i.resolution_note, i.created_at, i.resolved_at
  FROM issues i LEFT JOIN users r ON r.id = i.reported_by LEFT JOIN users a ON a.id = i.assigned_to`;

/** Unresolved issues and those resolved in the last 30 days; or just issue `only`. */
async function list(db: D1Like, only?: number): Promise<Issue[]> {
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const rows = only === undefined
    ? await db.prepare(`${SELECT} WHERE i.status != 'resolved' OR i.resolved_at >= ? ORDER BY i.id`).bind(cutoff).all<Row>()
    : await db.prepare(`${SELECT} WHERE i.id = ?`).bind(only).all<Row>();
  const [photos, counts] = await Promise.all([photosFor(db, "issue"), commentCounts(db, "issue")]);
  return rows.results.map((r) => ({
    id: r.id, title: r.title, description: r.description, area: r.area, severity: r.severity, status: r.status,
    reportedById: r.reported_by, reportedByName: r.reported_by_name, assignedToId: r.assigned_to, assignedToName: r.assigned_to_name,
    resolutionNote: r.resolution_note, createdAt: r.created_at, resolvedAt: r.resolved_at,
    commentCount: counts.get(r.id) ?? 0, photos: photos.get(r.id) ?? [],
  }));
}

export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  return "response" in auth ? auth.response : ok({ issues: await list(env.DB) });
};

/** POST { title, description?, area?, severity? } — anyone can report a problem. */
export const onRequestPost = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const b = await readJson(request);
  const title = text(b?.title, 120);
  const description = text(b?.description, 2000, true);
  const area = (b?.area ?? "other") as IssueArea;
  const severity = (b?.severity ?? "medium") as IssueSeverity;
  if (!b || !title || description === null || !ISSUE_AREAS.includes(area) || !ISSUE_SEVERITIES.includes(severity)) {
    return fail("Describe the problem (title up to 120 characters); check area and severity", 400);
  }
  const res = await env.DB.prepare(
    "INSERT INTO issues (title, description, area, severity, reported_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(title, description, area, severity, auth.user.id, nowIso()).run();
  return ok({ issue: (await list(env.DB, res.meta.last_row_id))[0] });
};

/** PATCH { status?, severity?, assignedTo?, resolutionNote? } — anyone can take it on; only a manager resolves or reopens. */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  const row = await env.DB.prepare("SELECT status FROM issues WHERE id = ?").bind(id).first<{ status: IssueStatus }>();
  if (!row) return fail("Not found", 404);
  const b = await readJson(request);
  if (!b) return fail("Body must be JSON", 400);

  const sets: string[] = [];
  const vals: unknown[] = [];
  const set = (col: string, v: unknown) => { sets.push(`${col} = ?`); vals.push(v); };
  const manager = canOps(auth.user.role, "issueResolve");

  if (b.severity !== undefined) {
    if (!ISSUE_SEVERITIES.includes(b.severity as IssueSeverity)) return fail("Unknown severity", 400);
    set("severity", b.severity);
  }
  if (b.assignedTo !== undefined) {
    const v = b.assignedTo === null ? null : posInt(b.assignedTo);
    if (b.assignedTo !== null && v === null) return fail("No such person", 400);
    if (v !== null && v !== auth.user.id && !manager) return fail("Only a manager can assign an issue to someone else", 403);
    if (v !== null && !(await env.DB.prepare("SELECT id FROM users WHERE id = ?").bind(v).first())) return fail("No such person", 400);
    set("assigned_to", v);
  }
  if (b.resolutionNote !== undefined) {
    const v = text(b.resolutionNote, 1000, true);
    if (v === null) return fail("Note is too long", 400);
    if (!manager) return fail("Not allowed", 403);
    set("resolution_note", v);
  }
  if (b.status !== undefined) {
    if (!ISSUE_STATUSES.includes(b.status as IssueStatus)) return fail("Unknown status", 400);
    const touchesResolved = b.status === "resolved" || row.status === "resolved";
    if (touchesResolved && b.status !== row.status && !manager) return fail("Only a manager can resolve or reopen an issue", 403);
    if (b.status !== row.status) {
      set("status", b.status);
      set("resolved_at", b.status === "resolved" ? nowIso() : null);
    }
  }
  if (sets.length) await env.DB.prepare(`UPDATE issues SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, id).run();
  return ok({ issue: (await list(env.DB, id))[0] });
};

export const onRequestDelete = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "issueDelete"));
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  if (!(await env.DB.prepare("SELECT id FROM issues WHERE id = ?").bind(id).first())) return fail("Not found", 404);
  await removeAttached(env, "issue", id);
  await env.DB.prepare("UPDATE tasks SET source_issue_id = NULL WHERE source_issue_id = ?").bind(id).run();
  await env.DB.prepare("DELETE FROM issues WHERE id = ?").bind(id).run();
  return ok({ ok: true });
};
