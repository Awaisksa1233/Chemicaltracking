import { describe, expect, it } from "vitest";
import { inspectionScore } from "../../../src/domain/ops";
import { team } from "../../_lib/testkit";
import * as attachments from "./attachments";
import * as items from "./inspection-items";
import * as templates from "./inspection-templates";
import * as inspections from "./inspections";
import * as issues from "./issues";

const PHOTO = "/api/photo/00000000-0000-0000-0000-000000000000";

async function setup() {
  const t = await team();
  const made = await t.call(templates.onRequestPost, "POST", "/api/ops/inspection-templates", t.manager, {
    name: "Tunnel walk", items: ["Brushes clean", "Floor clear", "Signage"],
  });
  const start = async (cookie = t.khalid.cookie) =>
    (await t.call(inspections.onRequestPost, "POST", "/api/ops/inspections", cookie, { templateId: made.body.template.id })).body.inspection;
  const rate = (id: number, result: string | null, cookie = t.khalid.cookie) =>
    t.call(items.onRequestPatch, "PATCH", `/api/ops/inspection-items/${id}`, cookie, { result });
  const submit = (id: number, cookie = t.khalid.cookie) =>
    t.call(inspections.onRequestPatch, "PATCH", `/api/ops/inspections/${id}`, cookie, { submitted: true });
  const attach = (entityId: number, cookie = t.khalid.cookie) =>
    t.call(attachments.onRequestPost, "POST", "/api/ops/attachments", cookie, { entityType: "inspection_item", entityId, url: PHOTO });
  return { ...t, template: made.body.template, start, rate, submit, attach };
}

describe("inspections", () => {
  it("keeps templates to managers and inspecting to team leaders and up", async () => {
    const t = await setup();
    expect((await t.call(templates.onRequestPost, "POST", "/api/ops/inspection-templates", t.khalid.cookie, { name: "x", items: ["y"] })).status).toBe(403);
    expect((await t.call(templates.onRequestPost, "POST", "/api/ops/inspection-templates", t.manager, { name: "x", items: [] })).status).toBe(400);
    await t.env.DB.prepare("UPDATE users SET tier = 'crew' WHERE id = ?").bind(t.sara.id).run();
    expect((await t.call(inspections.onRequestPost, "POST", "/api/ops/inspections", t.sara.cookie, { templateId: t.template.id })).status).toBe(403);
    expect((await t.call(inspections.onRequestGet, "GET", "/api/ops/inspections", t.sara.cookie)).status).toBe(200);
  });

  it("submits only when every item is rated, scores it, and then locks it", async () => {
    const t = await setup();
    const n = await t.start();
    const [a, b, c] = n.items;
    await t.rate(a.id, "pass");
    await t.rate(b.id, "fail");
    expect((await t.submit(n.id)).status).toBe(400);
    expect((await t.rate(c.id, "maybe")).status).toBe(400);
    await t.rate(c.id, "na");
    const photo = (await t.attach(b.id)).body.photo;
    const done = (await t.submit(n.id)).body.inspection;
    expect(done.submittedAt).toBeTruthy();
    expect(inspectionScore(done.passed, done.failed)).toBe(50);

    expect((await t.rate(b.id, "pass", t.manager)).status).toBe(403);
    expect((await t.attach(a.id, t.manager)).status).toBe(403);
    expect((await t.call(attachments.onRequestDelete, "DELETE", `/api/ops/attachments/${photo.id}`, t.manager)).status).toBe(403);
    expect((await t.call(inspections.onRequestDelete, "DELETE", `/api/ops/inspections/${n.id}`, t.khalid.cookie)).status).toBe(403);
    expect((await t.call(inspections.onRequestDelete, "DELETE", `/api/ops/inspections/${n.id}`, t.manager)).status).toBe(200);
  });

  it("lets only the starter or a manager change a draft", async () => {
    const t = await setup();
    const n = await t.start();
    expect((await t.rate(n.items[0].id, "pass", t.sara.cookie)).status).toBe(403);
    expect((await t.attach(n.items[0].id, t.sara.cookie)).status).toBe(403);
    expect((await t.submit(n.id, t.sara.cookie)).status).toBe(403);
    expect((await t.rate(n.items[0].id, "pass", t.manager)).status).toBe(200);
    expect((await t.call(inspections.onRequestDelete, "DELETE", `/api/ops/inspections/${n.id}`, t.sara.cookie)).status).toBe(403);
    expect((await t.call(inspections.onRequestDelete, "DELETE", `/api/ops/inspections/${n.id}`, t.khalid.cookie)).status).toBe(200);
  });

  it("reports a failed item as one issue", async () => {
    const t = await setup();
    const n = await t.start();
    const id = n.items[0].id;
    const report = () => t.call(items.onRequestPost, "POST", `/api/ops/inspection-items/${id}`, t.khalid.cookie);
    expect((await report()).status).toBe(400);
    await t.rate(id, "fail");
    const first = (await report()).body.inspection.items[0].issueId;
    expect((await report()).body.inspection.items[0].issueId).toBe(first);
    const list = (await t.call(issues.onRequestGet, "GET", "/api/ops/issues", t.khalid.cookie)).body.issues;
    expect(list).toHaveLength(1);
    expect(list[0].title).toBe("Brushes clean");
    expect((await t.call(issues.onRequestDelete, "DELETE", `/api/ops/issues/${first}`, t.manager)).status).toBe(200);
    expect((await t.call(inspections.onRequestGet, "GET", `/api/ops/inspections/${n.id}`, t.khalid.cookie)).body.inspection.items[0].issueId).toBeNull();
  });

  it("keeps the old wording when the template changes", async () => {
    const t = await setup();
    const n = await t.start();
    await t.call(templates.onRequestPatch, "PATCH", `/api/ops/inspection-templates/${t.template.id}`, t.manager, { items: ["New"], active: false });
    const again = (await t.call(inspections.onRequestGet, "GET", `/api/ops/inspections/${n.id}`, t.khalid.cookie)).body.inspection;
    expect(again.items.map((i: { text: string }) => i.text)).toEqual(["Brushes clean", "Floor clear", "Signage"]);
    expect((await t.call(inspections.onRequestPost, "POST", "/api/ops/inspections", t.khalid.cookie, { templateId: t.template.id })).status).toBe(400);
  });
});
