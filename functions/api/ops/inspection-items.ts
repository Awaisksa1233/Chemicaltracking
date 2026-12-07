import { INSPECTION_RESULTS, type InspectionResult } from "../../../src/domain/ops";
import type { Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { inspectionItemOpen, nowIso, text } from "../../_lib/ops";
import { loadInspection } from "./inspections";

type Ctx = { request: Request; env: Env; params: { id: string } };

/** PATCH /api/ops/inspection-items/:id { result?, note? } — rate an item of a draft. */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  const item = await env.DB.prepare("SELECT inspection_id FROM inspection_items WHERE id = ?").bind(id).first<{ inspection_id: number }>();
  if (!item) return fail("Not found", 404);
  if (!(await inspectionItemOpen(env.DB, id, auth.user))) return fail("Not allowed", 403);
  const b = await readJson(request);
  if (!b) return fail("Body must be JSON", 400);
  const note = b.note === undefined ? undefined : text(b.note, 300, true);
  if (note === null) return fail("Note is too long", 400);
  if (b.result !== undefined && b.result !== null && !INSPECTION_RESULTS.includes(b.result as InspectionResult)) {
    return fail("Unknown result", 400);
  }
  if (note !== undefined) await env.DB.prepare("UPDATE inspection_items SET note = ? WHERE id = ?").bind(note, id).run();
  if (b.result !== undefined) await env.DB.prepare("UPDATE inspection_items SET result = ? WHERE id = ?").bind(b.result, id).run();
  return ok({ inspection: await loadInspection(env.DB, item.inspection_id) });
};

/** POST /api/ops/inspection-items/:id — report a failed item as an issue. Once per item; works after submitting too. */
export const onRequestPost = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  const item = await env.DB.prepare(
    `SELECT i.inspection_id, i.text, i.note, i.result, i.issue_id, n.name
     FROM inspection_items i JOIN inspections n ON n.id = i.inspection_id WHERE i.id = ?`,
  ).bind(id).first<{ inspection_id: number; text: string; note: string; result: string | null; issue_id: number | null; name: string }>();
  if (!item) return fail("Not found", 404);
  if (item.result !== "fail") return fail("Only a failed item can be reported", 400);
  if (!item.issue_id) {
    const made = await env.DB.prepare("INSERT INTO issues (title, description, reported_by, created_at) VALUES (?, ?, ?, ?)")
      .bind(item.text.slice(0, 120), [item.note, item.name].filter(Boolean).join("\n"), auth.user.id, nowIso()).run();
    const claimed = await env.DB.prepare("UPDATE inspection_items SET issue_id = ? WHERE id = ? AND issue_id IS NULL")
      .bind(made.meta.last_row_id, id).run();
    // Two people tapping at once: the second issue is a duplicate, so take it back.
    if (!claimed.meta.changes) await env.DB.prepare("DELETE FROM issues WHERE id = ?").bind(made.meta.last_row_id).run();
  }
  return ok({ inspection: await loadInspection(env.DB, item.inspection_id) });
};
