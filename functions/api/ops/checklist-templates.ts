import { CHECKLIST_SHIFTS, type ChecklistShift, type Template, type TemplateItem } from "../../../src/domain/ops";
import { canOps } from "../../../src/domain/permissions";
import type { D1Like, Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { nowIso, text } from "../../_lib/ops";

type Ctx = { request: Request; env: Env; params: { id: string } };

async function list(db: D1Like, only?: number): Promise<Template[]> {
  const rows = await db.prepare(`SELECT id, name, shift, active FROM checklist_templates ${only === undefined ? "" : "WHERE id = ?"} ORDER BY id`)
    .bind(...(only === undefined ? [] : [only])).all<{ id: number; name: string; shift: ChecklistShift; active: number }>();
  const items = await db.prepare("SELECT id, template_id, text, requires_photo FROM template_items ORDER BY position, id")
    .bind().all<{ id: number; template_id: number; text: string; requires_photo: number }>();
  return rows.results.map((t) => ({
    id: t.id, name: t.name, shift: t.shift, active: !!t.active,
    items: items.results.filter((i) => i.template_id === t.id).map((i) => ({ id: i.id, text: i.text, requiresPhoto: !!i.requires_photo })),
  }));
}

function parseItems(v: unknown): TemplateItem[] | null {
  if (!Array.isArray(v) || v.length > 60) return null;
  const out: TemplateItem[] = [];
  for (const raw of v) {
    const t = text((raw as { text?: unknown })?.text, 200);
    if (!t) return null;
    out.push({ text: t, requiresPhoto: (raw as { requiresPhoto?: unknown }).requiresPhoto === true });
  }
  return out;
}

async function setItems(db: D1Like, templateId: number, items: TemplateItem[]) {
  await db.prepare("DELETE FROM template_items WHERE template_id = ?").bind(templateId).run();
  for (const [position, i] of items.entries()) {
    await db.prepare("INSERT INTO template_items (template_id, text, requires_photo, position) VALUES (?, ?, ?, ?)")
      .bind(templateId, i.text, i.requiresPhoto ? 1 : 0, position).run();
  }
}

export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "templateEdit"));
  return "response" in auth ? auth.response : ok({ templates: await list(env.DB) });
};

/** POST { name, shift, items: [{ text, requiresPhoto }] } */
export const onRequestPost = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "templateEdit"));
  if ("response" in auth) return auth.response;
  const b = await readJson(request);
  const name = text(b?.name, 80);
  const items = parseItems(b?.items);
  if (!b || !name || !items?.length || !CHECKLIST_SHIFTS.includes(b.shift as ChecklistShift)) {
    return fail("Give the checklist a name, a shift, and at least one item (each up to 200 characters)", 400);
  }
  const res = await env.DB.prepare("INSERT INTO checklist_templates (name, shift, created_at) VALUES (?, ?, ?)").bind(name, b.shift, nowIso()).run();
  await setItems(env.DB, res.meta.last_row_id, items);
  return ok({ template: (await list(env.DB, res.meta.last_row_id))[0] });
};

/** PATCH { name?, shift?, active?, items? } — items replace the old list. Past days keep their own wording. */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "templateEdit"));
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  if (!(await env.DB.prepare("SELECT id FROM checklist_templates WHERE id = ?").bind(id).first())) return fail("Not found", 404);
  const b = await readJson(request);
  if (!b) return fail("Body must be JSON", 400);
  if (b.name !== undefined) { const n = text(b.name, 80); if (!n) return fail("Name is required", 400); await env.DB.prepare("UPDATE checklist_templates SET name = ? WHERE id = ?").bind(n, id).run(); }
  if (b.shift !== undefined) { if (!CHECKLIST_SHIFTS.includes(b.shift as ChecklistShift)) return fail("Unknown shift", 400); await env.DB.prepare("UPDATE checklist_templates SET shift = ? WHERE id = ?").bind(b.shift, id).run(); }
  if (b.active !== undefined) { if (typeof b.active !== "boolean") return fail("active must be true or false", 400); await env.DB.prepare("UPDATE checklist_templates SET active = ? WHERE id = ?").bind(b.active ? 1 : 0, id).run(); }
  if (b.items !== undefined) { const items = parseItems(b.items); if (!items?.length) return fail("A checklist needs at least one item", 400); await setItems(env.DB, id, items); }
  return ok({ template: (await list(env.DB, id))[0] });
};
