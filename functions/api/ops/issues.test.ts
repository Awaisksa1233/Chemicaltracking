import { describe, expect, it } from "vitest";
import { team } from "../../_lib/testkit";
import * as issues from "./issues";
import * as tasks from "./tasks";

describe("issues", () => {
  it("anyone reports; the report records who and starts open", async () => {
    const t = await team();
    const r = await t.call(issues.onRequestPost, "POST", "/api/ops/issues", t.khalid.cookie, { title: "Dryer 2 vibrating", area: "dryers", severity: "high" });
    expect(r.body.issue).toMatchObject({ status: "open", severity: "high", area: "dryers", reportedByName: "khalid", assignedToId: null });
    expect((await t.call(issues.onRequestPost, "POST", "/api/ops/issues", t.khalid.cookie, { title: "x", area: "roof" })).status).toBe(400);
    expect((await t.call(issues.onRequestPost, "POST", "/api/ops/issues", t.khalid.cookie, { title: "" })).status).toBe(400);
  });

  it("anyone takes it on; only a manager resolves, reopens, or assigns it to someone else", async () => {
    const t = await team();
    const id = (await t.call(issues.onRequestPost, "POST", "/api/ops/issues", t.khalid.cookie, { title: "Leak" })).body.issue.id;
    const patch = (cookie: string, b: unknown) => t.call(issues.onRequestPatch, "PATCH", `/api/ops/issues/${id}`, cookie, b);
    expect((await patch(t.sara.cookie, { status: "in_progress", assignedTo: t.sara.id })).body.issue).toMatchObject({ status: "in_progress", assignedToName: "sara" });
    expect((await patch(t.sara.cookie, { assignedTo: t.khalid.id })).status).toBe(403);
    expect((await patch(t.sara.cookie, { status: "resolved" })).status).toBe(403);
    const fixed = await patch(t.manager, { status: "resolved", resolutionNote: "Replaced the hose" });
    expect(fixed.body.issue).toMatchObject({ status: "resolved", resolutionNote: "Replaced the hose" });
    expect(fixed.body.issue.resolvedAt).toBeTruthy();
    expect((await patch(t.sara.cookie, { status: "open" })).status).toBe(403);
    expect((await patch(t.manager, { status: "open" })).body.issue.resolvedAt).toBeNull();
  });

  it("deleting an issue keeps tasks made from it", async () => {
    const t = await team();
    const id = (await t.call(issues.onRequestPost, "POST", "/api/ops/issues", t.khalid.cookie, { title: "Leak" })).body.issue.id;
    const task = (await t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.manager, { title: "Fix leak", sourceIssueId: id })).body.task;
    expect(task.sourceIssueId).toBe(id);
    expect((await t.call(issues.onRequestDelete, "DELETE", `/api/ops/issues/${id}`, t.khalid.cookie)).status).toBe(403);
    await t.call(issues.onRequestDelete, "DELETE", `/api/ops/issues/${id}`, t.manager);
    const left = await t.call(tasks.onRequestGet, "GET", "/api/ops/tasks", t.manager);
    expect(left.body.tasks[0]).toMatchObject({ title: "Fix leak", sourceIssueId: null });
  });
});

describe("ops summary", () => {
  it("lists what needs attention and needs sign-in", async () => {
    const summary = await import("./summary");
    const sup = await import("./supplies");
    const t = await team();
    expect((await t.call(summary.onRequestGet, "GET", "/api/ops/summary", "")).status).toBe(401);
    await t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.manager, { title: "Late job", dueDate: "2020-01-01" });
    await t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.manager, { title: "Future job", dueDate: "2999-01-01" });
    await t.call(issues.onRequestPost, "POST", "/api/ops/issues", t.khalid.cookie, { title: "Pump fire", severity: "high" });
    await t.call(issues.onRequestPost, "POST", "/api/ops/issues", t.khalid.cookie, { title: "Scuffed wall", severity: "low" });
    await t.call(sup.onRequestPost, "POST", "/api/ops/supplies", t.manager, { name: "Filters", qty: 2, minQty: 5 });
    const { summary: s } = (await t.call(summary.onRequestGet, "GET", "/api/ops/summary", t.sara.cookie)).body;
    expect(s.overdueTasks.map((x: { title: string }) => x.title)).toEqual(["Late job"]);
    expect(s.openIssues.map((x: { title: string }) => x.title)).toEqual(["Pump fire"]);
    expect(s.lowSupplies.map((x: { name: string }) => x.name)).toEqual(["Filters"]);
  });
});
