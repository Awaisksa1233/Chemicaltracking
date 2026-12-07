import { describe, expect, it } from "vitest";
import { team } from "../../_lib/testkit";
import * as attachments from "./attachments";
import * as items from "./checklist-items";
import * as templates from "./checklist-templates";
import * as checklists from "./checklists";

const PHOTO = "/api/photo/11111111-2222-3333-4444-555555555555";

async function withTemplate() {
  const t = await team();
  const made = await t.call(templates.onRequestPost, "POST", "/api/ops/checklist-templates", t.manager, {
    name: "Opening checks", shift: "opening",
    items: [{ text: "Unlock gate" }, { text: "Photo of foam arch", requiresPhoto: true }],
  });
  return { t, template: made.body.template };
}

describe("checklists", () => {
  it("only managers manage templates", async () => {
    const t = await team();
    const body = { name: "x", shift: "any", items: [{ text: "a" }] };
    expect((await t.call(templates.onRequestPost, "POST", "/api/ops/checklist-templates", t.khalid.cookie, body)).status).toBe(403);
    expect((await t.call(templates.onRequestGet, "GET", "/api/ops/checklist-templates", t.khalid.cookie)).status).toBe(403);
    expect((await t.call(templates.onRequestPost, "POST", "/api/ops/checklist-templates", t.manager, { ...body, items: [] })).status).toBe(400);
  });

  it("creates today's run from each active template, once", async () => {
    const { t } = await withTemplate();
    const first = await t.call(checklists.onRequestGet, "GET", "/api/ops/checklists", t.khalid.cookie);
    expect(first.body.runs).toHaveLength(1);
    expect(first.body.runs[0].items.map((i: { text: string }) => i.text)).toEqual(["Unlock gate", "Photo of foam arch"]);
    const again = await t.call(checklists.onRequestGet, "GET", "/api/ops/checklists", t.sara.cookie);
    expect(again.body.runs).toHaveLength(1);
    expect(again.body.runs[0].id).toBe(first.body.runs[0].id);
  });

  it("a photo item cannot be ticked until it has a photo; finishing the last item completes the run", async () => {
    const { t } = await withTemplate();
    const run = (await t.call(checklists.onRequestGet, "GET", "/api/ops/checklists", t.khalid.cookie)).body.runs[0];
    const [plain, proof] = run.items;
    const tick = (id: number, cookie = t.khalid.cookie) => t.call(items.onRequestPatch, "PATCH", `/api/ops/checklist-items/${id}`, cookie, { done: true });
    expect((await tick(proof.id)).status).toBe(400);
    await tick(plain.id);
    await t.env.PHOTOS.put(`photos/${PHOTO.split("/").pop()}`, "x");
    await t.call(attachments.onRequestPost, "POST", "/api/ops/attachments", t.khalid.cookie, { entityType: "run_item", entityId: proof.id, url: PHOTO });
    const finished = await tick(proof.id, t.sara.cookie);
    expect(finished.status).toBe(200);
    expect(finished.body.run).toMatchObject({ completedByName: "sara" });
    expect(finished.body.run.completedAt).toBeTruthy();
    const undone = await t.call(items.onRequestPatch, "PATCH", `/api/ops/checklist-items/${plain.id}`, t.khalid.cookie, { done: false });
    expect(undone.body.run.completedAt).toBeNull();
  });

  it("removing the last photo of a ticked photo item unticks it and reopens the run", async () => {
    const { t } = await withTemplate();
    const load = async () => (await t.call(checklists.onRequestGet, "GET", "/api/ops/checklists", t.khalid.cookie)).body.runs[0];
    const [plain, proof] = (await load()).items;
    const tick = (id: number) => t.call(items.onRequestPatch, "PATCH", `/api/ops/checklist-items/${id}`, t.khalid.cookie, { done: true });
    const add = async () => (await t.call(attachments.onRequestPost, "POST", "/api/ops/attachments", t.khalid.cookie, { entityType: "run_item", entityId: proof.id, url: PHOTO })).body.photo.id;
    const remove = (id: number) => t.call(attachments.onRequestDelete, "DELETE", `/api/ops/attachments/${id}`, t.khalid.cookie);
    const first = await add();
    const second = await add();
    await tick(plain.id);
    await tick(proof.id);

    await remove(first);
    expect((await load()).items[1].done).toBe(true); // one photo is still there
    await remove(second);
    const after = await load();
    expect(after.items[1]).toMatchObject({ done: false, doneAt: null, doneByName: null });
    expect(after.items[0].done).toBe(true);
    expect(after.completedAt).toBeNull();
    expect((await tick(proof.id)).status).toBe(400);
  });

  it("editing a template changes later days but not the wording already copied into a run", async () => {
    const { t, template } = await withTemplate();
    await t.call(checklists.onRequestGet, "GET", "/api/ops/checklists", t.khalid.cookie);
    await t.call(templates.onRequestPatch, "PATCH", `/api/ops/checklist-templates/${template.id}`, t.manager, { items: [{ text: "New wording" }] });
    const today = await t.call(checklists.onRequestGet, "GET", "/api/ops/checklists", t.khalid.cookie);
    expect(today.body.runs[0].items[0].text).toBe("Unlock gate");
  });

  it("an archived template makes no new runs", async () => {
    const { t, template } = await withTemplate();
    await t.call(templates.onRequestPatch, "PATCH", `/api/ops/checklist-templates/${template.id}`, t.manager, { active: false });
    expect((await t.call(checklists.onRequestGet, "GET", "/api/ops/checklists", t.khalid.cookie)).body.runs).toHaveLength(0);
  });

  it("lists unfinished runs from earlier days as missed", async () => {
    const { t, template } = await withTemplate();
    const yesterday = new Date(Date.now() - 86_400_000).toISOString().slice(0, 10);
    await t.env.DB.prepare("INSERT INTO checklist_runs (template_id, run_date, name, shift) VALUES (?, ?, 'Opening checks', 'opening')").bind(template.id, yesterday).run();
    const res = await t.call(checklists.onRequestGet, "GET", "/api/ops/checklists", t.khalid.cookie);
    expect(res.body.missed).toHaveLength(1);
    expect((await t.call(checklists.onRequestGet, "GET", "/api/ops/checklists?date=nope", t.khalid.cookie)).status).toBe(400);
  });
});
