import type { Role } from "../types";
import type { Action } from "./reducer";

/** Everything else any signed-in user may do. Setup and resolving alerts are manager work. */
const MANAGER_ONLY: Action["type"][] = [
  "updateChemical", "toggleProgram", "updateTank", "resolveAlert", "replace",
];

export function canDo(role: Role, action: Action["type"]): boolean {
  return role === "manager" || !MANAGER_ONLY.includes(action);
}

/**
 * Team-operations rules. Anyone signed in may add their own tasks, complete any task, comment, attach
 * photos, tick checklists, report issues, adjust stock and request supplies. These are manager work.
 */
export type OpsOp =
  | "taskAssignOthers" | "taskDelete" | "templateEdit" | "issueResolve" | "issueDelete"
  | "supplyEdit" | "orderManage" | "anyEdit";

const MANAGER_OPS: OpsOp[] = [
  "taskAssignOthers", "taskDelete", "templateEdit", "issueResolve", "issueDelete",
  "supplyEdit", "orderManage", "anyEdit",
];

export const canOps = (role: Role, op: OpsOp): boolean => role === "manager" || !MANAGER_OPS.includes(op);
