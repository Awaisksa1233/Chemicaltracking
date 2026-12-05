import { canOps } from "../../../src/domain/permissions";
import type { EntityType } from "../../../src/domain/ops";
import type { Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { commentsFor, ENTITY_TYPES, exists, nowIso, posInt, text } from "../../_lib/ops";

type Ctx = { request: Request; env: Env; params: { id: string } };

/** GET /api/ops/comments?type=task&id=5 */
export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const q = new URL(request.url).searchParams;
  const type = q.get("type") as EntityType;
  const id = Number(q.get("id"));
  if (!ENTITY_TYPES.includes(type) || !Number.isInteger(id) || id < 1) return fail("Invalid request", 400);
  return ok({ comments: await commentsFor(env.DB, type, id) });
};

/** POST { entityType, entityId, body } */
export const onRequestPost = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const b = await readJson(request);
  const type = b?.entityType as EntityType;
  const entityId = posInt(b?.entityId);
  const body = text(b?.body, 1000);
  if (!b || !ENTITY_TYPES.includes(type) || !entityId || !body) return fail("Write a comment (up to 1000 characters)", 400);
  if (!(await exists(env.DB, type, entityId))) return fail("Not found", 404);
  await env.DB.prepare("INSERT INTO comments (entity_type, entity_id, user_id, body, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(type, entityId, auth.user.id, body, nowIso()).run();
  return ok({ comments: await commentsFor(env.DB, type, entityId) });
};

/** DELETE /api/ops/comments/:id — the author or a manager. */
export const onRequestDelete = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const row = await env.DB.prepare("SELECT user_id FROM comments WHERE id = ?").bind(Number(params.id)).first<{ user_id: number | null }>();
  if (!row) return fail("Not found", 404);
  if (row.user_id !== auth.user.id && !canOps(auth.user.role, "anyEdit")) return fail("Not allowed", 403);
  await env.DB.prepare("DELETE FROM comments WHERE id = ?").bind(Number(params.id)).run();
  return ok({ ok: true });
};
