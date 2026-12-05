import type { Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { nowIso, text } from "../../_lib/ops";
import { loadRuns } from "./checklists";

type Ctx = { request: Request; env: Env; params: { id: string } };

/** PATCH /api/ops/checklist-items/:id { done?, note? } — tick an item (needs a photo if it asks for one). */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  const item = await env.DB.prepare("SELECT run_id, requires_photo, done FROM run_items WHERE id = ?")
    .bind(id).first<{ run_id: number; requires_photo: number; done: number }>();
  if (!item) return fail("Not found", 404);
  const b = await readJson(request);
  if (!b) return fail("Body must be JSON", 400);

  if (b.note !== undefined) {
    const note = text(b.note, 300, true);
    if (note === null) return fail("Note is too long", 400);
    await env.DB.prepare("UPDATE run_items SET note = ? WHERE id = ?").bind(note, id).run();
  }
  if (b.done !== undefined) {
    if (typeof b.done !== "boolean") return fail("done must be true or false", 400);
    if (b.done && !item.done) {
      const photos = Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM attachments WHERE entity_type = 'run_item' AND entity_id = ?")
        .bind(id).first<{ n: number }>())?.n ?? 0);
      if (item.requires_photo && photos === 0) return fail("Add a photo first", 400);
    }
    await env.DB.prepare("UPDATE run_items SET done = ?, done_by = ?, done_at = ? WHERE id = ?")
      .bind(b.done ? 1 : 0, b.done ? auth.user.id : null, b.done ? nowIso() : null, id).run();
    // The checklist is finished when its last item is ticked, and open again if one is unticked.
    const left = Number((await env.DB.prepare("SELECT COUNT(*) AS n FROM run_items WHERE run_id = ? AND done = 0").bind(item.run_id).first<{ n: number }>())?.n ?? 0);
    await env.DB.prepare("UPDATE checklist_runs SET completed_by = ?, completed_at = ? WHERE id = ?")
      .bind(left === 0 ? auth.user.id : null, left === 0 ? nowIso() : null, item.run_id).run();
  }
  return ok({ run: (await loadRuns(env.DB, "r.id = ?", item.run_id))[0] });
};
