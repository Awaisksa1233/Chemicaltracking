import type { Inspection, InspectionResult, InspectionSummary } from "../../../src/domain/ops";
import { canOps } from "../../../src/domain/permissions";
import type { D1Like, Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { nowIso, photosFor, posInt, removeAttached } from "../../_lib/ops";

type Ctx = { request: Request; env: Env; params: { id: string } };

const SELECT = `SELECT n.id, n.name, n.started_by AS startedById, u.name AS startedByName, n.started_at AS startedAt,
  n.submitted_at AS submittedAt,
  (SELECT COUNT(*) FROM inspection_items i WHERE i.inspection_id = n.id) AS total,
  (SELECT COUNT(*) FROM inspection_items i WHERE i.inspection_id = n.id AND i.result IS NOT NULL) AS rated,
  (SELECT COUNT(*) FROM inspection_items i WHERE i.inspection_id = n.id AND i.result = 'pass') AS passed,
  (SELECT COUNT(*) FROM inspection_items i WHERE i.inspection_id = n.id AND i.result = 'fail') AS failed
  FROM inspections n LEFT JOIN users u ON u.id = n.started_by`;

export async function loadInspection(db: D1Like, id: number): Promise<Inspection | null> {
  const head = await db.prepare(`${SELECT} WHERE n.id = ?`).bind(id).first<InspectionSummary>();
  if (!head) return null;
  const items = await db.prepare(
    "SELECT id, text, result, note, issue_id AS issueId FROM inspection_items WHERE inspection_id = ? ORDER BY position, id",
  ).bind(id).all<{ id: number; text: string; result: InspectionResult | null; note: string; issueId: number | null }>();
  const photos = await photosFor(db, "inspection_item", items.results.map((i) => i.id));
  return { ...head, items: items.results.map((i) => ({ ...i, photos: photos.get(i.id) ?? [] })) };
}

/**
 * GET /api/ops/inspections — drafts and those submitted in the last 30 days, plus the templates one can start.
 * GET /api/ops/inspections/:id — one inspection with its items.
 */
export const onRequestGet = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  if (params.id) {
    const inspection = await loadInspection(env.DB, Number(params.id));
    return inspection ? ok({ inspection }) : fail("Not found", 404);
  }
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const [inspections, templates] = await Promise.all([
    env.DB.prepare(
      `${SELECT} WHERE n.submitted_at IS NULL OR n.submitted_at >= ?
       ORDER BY n.submitted_at IS NOT NULL, COALESCE(n.submitted_at, n.started_at) DESC, n.id DESC LIMIT 100`,
    ).bind(cutoff).all<InspectionSummary>(),
    env.DB.prepare("SELECT id, name FROM inspection_templates WHERE active = 1 ORDER BY name").bind().all<{ id: number; name: string }>(),
  ]);
  return ok({ inspections: inspections.results, templates: templates.results });
};

/** POST { templateId } — start an inspection. */
export const onRequestPost = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "inspect"));
  if ("response" in auth) return auth.response;
  const templateId = posInt((await readJson(request))?.templateId);
  const template = templateId
    ? await env.DB.prepare("SELECT name FROM inspection_templates WHERE id = ? AND active = 1").bind(templateId).first<{ name: string }>()
    : null;
  if (!template) return fail("Choose an inspection to start", 400);
  const res = await env.DB.prepare("INSERT INTO inspections (template_id, name, started_by, started_at) VALUES (?, ?, ?, ?)")
    .bind(templateId, template.name, auth.user.id, nowIso()).run();
  await env.DB.prepare(
    `INSERT INTO inspection_items (inspection_id, text, position)
     SELECT ?, text, position FROM inspection_template_items WHERE template_id = ? ORDER BY position`,
  ).bind(res.meta.last_row_id, templateId).run();
  return ok({ inspection: await loadInspection(env.DB, res.meta.last_row_id) });
};

/** PATCH /api/ops/inspections/:id { submitted: true } — finish it. Every item needs a rating; there is no way back. */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "inspect"));
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  const row = await env.DB.prepare("SELECT started_by, submitted_at FROM inspections WHERE id = ?")
    .bind(id).first<{ started_by: number | null; submitted_at: string | null }>();
  if (!row) return fail("Not found", 404);
  if (row.started_by !== auth.user.id && !canOps(auth.user.role, "anyEdit")) return fail("Not allowed", 403);
  if ((await readJson(request))?.submitted !== true) return fail("Nothing to change", 400);
  if (!row.submitted_at) {
    const done = await env.DB.prepare(
      `UPDATE inspections SET submitted_at = ? WHERE id = ? AND submitted_at IS NULL
       AND NOT EXISTS (SELECT 1 FROM inspection_items WHERE inspection_id = ? AND result IS NULL)`,
    ).bind(nowIso(), id, id).run();
    if (!done.meta.changes) return fail("Rate every item first", 400);
  }
  return ok({ inspection: await loadInspection(env.DB, id) });
};

/** DELETE — a manager can remove any; the person who started a draft can discard it. */
export const onRequestDelete = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  const row = await env.DB.prepare("SELECT started_by, submitted_at FROM inspections WHERE id = ?")
    .bind(id).first<{ started_by: number | null; submitted_at: string | null }>();
  if (!row) return fail("Not found", 404);
  const ownDraft = !row.submitted_at && row.started_by === auth.user.id && canOps(auth.user.role, "inspect");
  if (!ownDraft && !canOps(auth.user.role, "anyEdit")) return fail("Not allowed", 403);
  const items = await env.DB.prepare("SELECT id FROM inspection_items WHERE inspection_id = ?").bind(id).all<{ id: number }>();
  for (const item of items.results) await removeAttached(env, "inspection_item", item.id);
  await env.DB.prepare("DELETE FROM inspections WHERE id = ?").bind(id).run();
  return ok({ ok: true });
};
