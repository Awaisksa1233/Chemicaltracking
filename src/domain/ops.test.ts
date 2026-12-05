import { describe, expect, it } from "vitest";
import { compareTasks, isDate, isOverdue, type Task } from "./ops";
import { canOps } from "./permissions";

const task = (p: Partial<Task>): Task => ({
  id: 1, title: "t", notes: "", priority: "normal", status: "open", dueDate: null, assigneeId: null, assigneeName: null,
  createdById: null, createdByName: null, doneByName: null, doneAt: null, createdAt: "", sourceIssueId: null, commentCount: 0, photos: [], ...p,
});

describe("task rules", () => {
  it("overdue means unfinished and due before today", () => {
    expect(isOverdue(task({ dueDate: "2026-12-04" }), "2026-12-05")).toBe(true);
    expect(isOverdue(task({ dueDate: "2026-12-05" }), "2026-12-05")).toBe(false);
    expect(isOverdue(task({ dueDate: "2026-12-04", status: "done" }), "2026-12-05")).toBe(false);
    expect(isOverdue(task({}), "2026-12-05")).toBe(false);
  });
  it("sorts overdue, then priority, then due date; finished last", () => {
    const today = "2026-12-05";
    const list = [
      task({ id: 1, status: "done", doneAt: "2026-12-04T10:00:00Z" }),
      task({ id: 2, priority: "low", dueDate: "2026-12-01" }),
      task({ id: 3, priority: "high", dueDate: "2026-12-09" }),
      task({ id: 4, priority: "normal", dueDate: "2026-12-02" }),
      task({ id: 5, priority: "high", dueDate: "2026-12-03" }),
    ];
    expect(list.sort((a, b) => compareTasks(a, b, today)).map((t) => t.id)).toEqual([5, 4, 2, 3, 1]);
  });
  it("validates dates", () => {
    expect(isDate("2026-12-05")).toBe(true);
    expect(isDate("2026-13-45")).toBe(false);
    expect(isDate("5/12/2026")).toBe(false);
  });
  it("manager-only operations are refused for shift leads", () => {
    expect(canOps("shift", "taskDelete")).toBe(false);
    expect(canOps("shift", "taskAssignOthers")).toBe(false);
    expect(canOps("manager", "taskDelete")).toBe(true);
  });
});
