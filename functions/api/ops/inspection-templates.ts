import type { InspectionTemplate } from "../../../src/domain/ops";
import { canOps } from "../../../src/domain/permissions";
import type { D1Like, Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { nowIso, text } from "../../_lib/ops";

type Ctx = { request: Request; env: Env; params: { id: string } };

async function list(db: D1Like, only?: number): Promise<InspectionTemplate[]> {
  const rows = await db.prepare(`SELECT id, name, active FROM inspection_templates ${only === undefined ? "" : "WHERE id = ?"} ORDER BY id`)
    .bind(...(only === undefined ? [] : [only])).all<{ id: number; name: string; active: number }>();
  const items = await db.prepare("SELECT template_id, text FROM inspection_template_items ORDER BY position, id")
    .bind().all<{ template_id: number; text: string }>();
  return rows.results.map((t) => ({
    id: t.id, name: t.name, active: !!t.active, items: items.results.filter((i) => i.template_id === t.id).map((i) => i.text),
  }));
}

/** 1 to 60 non-empty lines, or null. */
function parseItems(v: unknown): string[] | null {
  if (!Array.isArray(v) || !v.length || v.length > 60) return null;
  const out = v.map((raw) => text(raw, 200));
  return out.every((t): t is string => !!t) ? out : null;
}

async function setItems(db: D1Like, templateId: number, items: string[]) {
  await db.prepare("DELETE FROM inspection_template_items WHERE template_id = ?").bind(templateId).run();
  for (const [position, item] of items.entries()) {
    await db.prepare("INSERT INTO inspection_template_items (template_id, text, position) VALUES (?, ?, ?)")
      .bind(templateId, item, position).run();
  }
}

export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "templateEdit"));
  return "response" in auth ? auth.response : ok({ templates: await list(env.DB) });
};

/** POST { name, items: string[] } */
export const onRequestPost = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "templateEdit"));
  if ("response" in auth) return auth.response;
  const b = await readJson(request);
  const name = text(b?.name, 80);
  const items = parseItems(b?.items);
  if (!name || !items) return fail("Give the inspection a name and 1 to 60 items (each up to 200 characters)", 400);
  const res = await env.DB.prepare("INSERT INTO inspection_templates (name, created_at) VALUES (?, ?)").bind(name, nowIso()).run();
  await setItems(env.DB, res.meta.last_row_id, items);
  return ok({ template: (await list(env.DB, res.meta.last_row_id))[0] });
};

/** PATCH { name?, active?, items? } — items replace the old list. Past inspections keep their own wording. */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "templateEdit"));
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  if (!(await env.DB.prepare("SELECT id FROM inspection_templates WHERE id = ?").bind(id).first())) return fail("Not found", 404);
  const b = await readJson(request);
  if (!b) return fail("Body must be JSON", 400);
  const name = b.name === undefined ? undefined : text(b.name, 80);
  const items = b.items === undefined ? undefined : parseItems(b.items);
  if (name === null) return fail("Name is required", 400);
  if (items === null) return fail("An inspection needs 1 to 60 items", 400);
  if (b.active !== undefined && typeof b.active !== "boolean") return fail("active must be true or false", 400);
  if (name !== undefined) await env.DB.prepare("UPDATE inspection_templates SET name = ? WHERE id = ?").bind(name, id).run();
  if (b.active !== undefined) await env.DB.prepare("UPDATE inspection_templates SET active = ? WHERE id = ?").bind(b.active ? 1 : 0, id).run();
  if (items) await setItems(env.DB, id, items);
  return ok({ template: (await list(env.DB, id))[0] });
};
