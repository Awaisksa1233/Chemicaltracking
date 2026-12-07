import { canOps } from "../../../src/domain/permissions";
import type { EntityType } from "../../../src/domain/ops";
import type { D1Like, Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { ENTITY_TYPES, exists, inspectionItemOpen, nowIso, photoKeyFromUrl, posInt, text, toAttachment } from "../../_lib/ops";

type Ctx = { request: Request; env: Env; params: { id: string } };

/** POST { entityType, entityId, url, caption? } — attach an uploaded photo (see /api/photo) to a record. */
export const onRequestPost = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const b = await readJson(request);
  const type = b?.entityType as EntityType;
  const entityId = posInt(b?.entityId);
  const key = photoKeyFromUrl(b?.url);
  const caption = text(b?.caption, 200, true);
  if (!b || !ENTITY_TYPES.includes(type) || !entityId || !key || caption === null) return fail("Invalid photo", 400);
  if (!(await exists(env.DB, type, entityId))) return fail("Not found", 404);
  if (type === "inspection_item" && !(await inspectionItemOpen(env.DB, entityId, auth.user))) return fail("Not allowed", 403);
  const res = await env.DB.prepare(
    "INSERT INTO attachments (entity_type, entity_id, photo_key, caption, uploaded_by, created_at) VALUES (?, ?, ?, ?, ?, ?)",
  ).bind(type, entityId, key, caption, auth.user.id, nowIso()).run();
  const created = await env.DB.prepare(
    `SELECT a.id, a.entity_id, a.photo_key, a.caption, a.uploaded_by, a.created_at, u.name AS by_name
     FROM attachments a LEFT JOIN users u ON u.id = a.uploaded_by WHERE a.id = ?`,
  ).bind(res.meta.last_row_id).first<Parameters<typeof toAttachment>[0]>();
  return ok({ photo: toAttachment(created!) });
};

/** A checklist item that needs a photo cannot stay ticked without one; its checklist is then unfinished again. */
async function untickWithoutProof(db: D1Like, itemId: number): Promise<void> {
  const undone = await db.prepare(
    `UPDATE run_items SET done = 0, done_by = NULL, done_at = NULL WHERE id = ? AND requires_photo = 1 AND done = 1
     AND NOT EXISTS (SELECT 1 FROM attachments WHERE entity_type = 'run_item' AND entity_id = ?)`,
  ).bind(itemId, itemId).run();
  if (!undone.meta.changes) return;
  await db.prepare("UPDATE checklist_runs SET completed_by = NULL, completed_at = NULL WHERE id = (SELECT run_id FROM run_items WHERE id = ?)")
    .bind(itemId).run();
}

/** DELETE /api/ops/attachments/:id — whoever added the photo, or a manager. */
export const onRequestDelete = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const row = await env.DB.prepare("SELECT entity_type, entity_id, photo_key, uploaded_by FROM attachments WHERE id = ?")
    .bind(Number(params.id)).first<{ entity_type: EntityType; entity_id: number; photo_key: string; uploaded_by: number | null }>();
  if (!row) return fail("Not found", 404);
  // A submitted inspection keeps its evidence, whoever asks.
  const allowed = row.entity_type === "inspection_item"
    ? await inspectionItemOpen(env.DB, row.entity_id, auth.user)
    : row.uploaded_by === auth.user.id || canOps(auth.user.role, "anyEdit");
  if (!allowed) return fail("Not allowed", 403);
  await env.DB.prepare("DELETE FROM attachments WHERE id = ?").bind(Number(params.id)).run();
  await env.PHOTOS.delete(row.photo_key).catch(() => undefined);
  if (row.entity_type === "run_item") await untickWithoutProof(env.DB, row.entity_id);
  return ok({ ok: true });
};
