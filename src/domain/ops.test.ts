import { describe, expect, it } from "vitest";
import { compareTasks, isDate, isOverdue, type Task } from "./ops";
import { canDo, canManageRole, canOps } from "./permissions";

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
    expect(canOps("team_leader", "taskDelete")).toBe(false);
    expect(canOps("team_leader", "taskAssignOthers")).toBe(false);
    expect(canOps("operations_manager", "taskDelete")).toBe(true);
  });
});

describe("six-role permissions", () => {
  const full = ["owner", "business_manager", "operations_manager"] as const;
  it("gives the three full roles identical access", () => {
    for (const r of full) {
      expect(canOps(r, "taskDelete")).toBe(true);
      expect(canDo(r, "resolveAlert")).toBe(true);
      expect(canDo(r, "updateTank")).toBe(true);
    }
  });
  it("lets supervisors assign tasks but not delete or resolve", () => {
    expect(canOps("supervisor", "taskAssignOthers")).toBe(true);
    expect(canOps("supervisor", "taskDelete")).toBe(false);
    expect(canDo("supervisor", "resolveAlert")).toBe(false);
    expect(canDo("supervisor", "refill")).toBe(true);
  });
  it("blocks crew from refills, acknowledging alerts and ordering, but not readings or car counts", () => {
    expect(canDo("crew", "refill")).toBe(false);
    expect(canDo("crew", "ackAlert")).toBe(false);
    expect(canOps("crew", "orderRequest")).toBe(false);
    expect(canDo("crew", "saveReadings")).toBe(true);
    expect(canDo("crew", "saveCarDay")).toBe(true);
    expect(canOps("team_leader", "orderRequest")).toBe(true);
  });
  it("limits who can manage which accounts", () => {
    expect(canManageRole("owner", "owner")).toBe(true);
    expect(canManageRole("operations_manager", "owner")).toBe(false);
    expect(canManageRole("operations_manager", "business_manager")).toBe(true);
    expect(canManageRole("business_manager", "operations_manager")).toBe(false);
    expect(canManageRole("business_manager", "crew")).toBe(true);
    expect(canManageRole("supervisor", "crew")).toBe(false);
  });
});
