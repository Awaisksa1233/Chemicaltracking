import { describe, expect, it } from "vitest";
import { team } from "../../_lib/testkit";
import * as attachments from "./attachments";
import * as comments from "./comments";
import * as tasks from "./tasks";

const PHOTO = "/api/photo/11111111-2222-3333-4444-555555555555";

describe("tasks", () => {
  it("needs a signed-in user", async () => {
    const t = await team();
    expect((await t.call(tasks.onRequestGet, "GET", "/api/ops/tasks", "")).status).toBe(401);
  });

  it("a manager creates and assigns; a shift lead completes it", async () => {
    const t = await team();
    const made = await t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.manager, { title: "Clean foam arch", priority: "high", dueDate: "2026-12-10", assigneeId: t.khalid.id });
    expect(made.status).toBe(200);
    expect(made.body.task).toMatchObject({ title: "Clean foam arch", assigneeName: "khalid", status: "open" });
    const id = made.body.task.id;
    const done = await t.call(tasks.onRequestPatch, "PATCH", `/api/ops/tasks/${id}`, t.sara.cookie, { status: "done" });
    expect(done.body.task).toMatchObject({ status: "done", doneByName: "sara" });
    const reopened = await t.call(tasks.onRequestPatch, "PATCH", `/api/ops/tasks/${id}`, t.manager, { status: "open" });
    expect(reopened.body.task).toMatchObject({ status: "open", doneByName: null, doneAt: null });
  });

  it("shift leads add their own tasks but cannot assign others, edit others' tasks, or delete", async () => {
    const t = await team();
    const own = await t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.khalid.cookie, { title: "Restock towels" });
    expect(own.body.task.assigneeId).toBe(t.khalid.id);
    expect((await t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.khalid.cookie, { title: "x", assigneeId: t.sara.id })).status).toBe(403);
    const byManager = await t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.manager, { title: "Manager's task" });
    expect(byManager.body.task.assigneeId).toBeNull();
    const id = byManager.body.task.id;
    expect((await t.call(tasks.onRequestPatch, "PATCH", `/api/ops/tasks/${id}`, t.khalid.cookie, { title: "changed" })).status).toBe(403);
    expect((await t.call(tasks.onRequestPatch, "PATCH", `/api/ops/tasks/${id}`, t.khalid.cookie, { assigneeId: t.khalid.id })).status).toBe(200);
    expect((await t.call(tasks.onRequestPatch, "PATCH", `/api/ops/tasks/${id}`, t.khalid.cookie, { assigneeId: t.sara.id })).status).toBe(403);
    expect((await t.call(tasks.onRequestDelete, "DELETE", `/api/ops/tasks/${id}`, t.khalid.cookie)).status).toBe(403);
  });

  it("validates input", async () => {
    const t = await team();
    const post = (b: unknown) => t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.manager, b);
    expect((await post({ title: "  " })).status).toBe(400);
    expect((await post({ title: "a", priority: "urgent" })).status).toBe(400);
    expect((await post({ title: "a", dueDate: "tomorrow" })).status).toBe(400);
    expect((await post({ title: "a", assigneeId: 999 })).status).toBe(400);
    expect((await t.call(tasks.onRequestPatch, "PATCH", "/api/ops/tasks/999", t.manager, { status: "done" })).status).toBe(404);
  });

  it("keeps photos and comments with a task, and removes them (and the files) when the task is deleted", async () => {
    const t = await team();
    const { body } = await t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.manager, { title: "Fix door" });
    const id = body.task.id;
    await t.env.PHOTOS.put(`photos/${PHOTO.split("/").pop()}`, "bytes");
    const added = await t.call(attachments.onRequestPost, "POST", "/api/ops/attachments", t.khalid.cookie, { entityType: "task", entityId: id, url: PHOTO, caption: "before" });
    expect(added.body.photo).toMatchObject({ url: PHOTO, caption: "before", by: "khalid" });
    expect((await t.call(attachments.onRequestPost, "POST", "/api/ops/attachments", t.khalid.cookie, { entityType: "task", entityId: id, url: "https://evil.test/x.png" })).status).toBe(400);
    expect((await t.call(attachments.onRequestPost, "POST", "/api/ops/attachments", t.khalid.cookie, { entityType: "task", entityId: 999, url: PHOTO })).status).toBe(404);
    await t.call(comments.onRequestPost, "POST", "/api/ops/comments", t.sara.cookie, { entityType: "task", entityId: id, body: "On it" });
    const listed = await t.call(tasks.onRequestGet, "GET", "/api/ops/tasks", t.sara.cookie);
    expect(listed.body.tasks[0]).toMatchObject({ commentCount: 1 });
    expect(listed.body.tasks[0].photos).toHaveLength(1);
    const thread = await t.call(comments.onRequestGet, "GET", `/api/ops/comments?type=task&id=${id}`, t.sara.cookie);
    expect(thread.body.comments[0]).toMatchObject({ body: "On it", by: "sara" });

    await t.call(tasks.onRequestDelete, "DELETE", `/api/ops/tasks/${id}`, t.manager);
    expect(await t.env.PHOTOS.get(`photos/${PHOTO.split("/").pop()}`)).toBeNull();
    expect((await t.call(tasks.onRequestGet, "GET", "/api/ops/tasks", t.manager)).body.tasks).toHaveLength(0);
  });

  it("only the uploader or a manager removes a photo; only the author or a manager removes a comment", async () => {
    const t = await team();
    const id = (await t.call(tasks.onRequestPost, "POST", "/api/ops/tasks", t.manager, { title: "T" })).body.task.id;
    const photo = (await t.call(attachments.onRequestPost, "POST", "/api/ops/attachments", t.khalid.cookie, { entityType: "task", entityId: id, url: PHOTO })).body.photo.id;
    expect((await t.call(attachments.onRequestDelete, "DELETE", `/api/ops/attachments/${photo}`, t.sara.cookie)).status).toBe(403);
    expect((await t.call(attachments.onRequestDelete, "DELETE", `/api/ops/attachments/${photo}`, t.khalid.cookie)).status).toBe(200);
    const c = (await t.call(comments.onRequestPost, "POST", "/api/ops/comments", t.khalid.cookie, { entityType: "task", entityId: id, body: "hi" })).body.comments[0].id;
    expect((await t.call(comments.onRequestDelete, "DELETE", `/api/ops/comments/${c}`, t.sara.cookie)).status).toBe(403);
    expect((await t.call(comments.onRequestDelete, "DELETE", `/api/ops/comments/${c}`, t.manager)).status).toBe(200);
  });
});
