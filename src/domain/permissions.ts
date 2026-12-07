import type { Role } from "../types";
import type { Action } from "./reducer";

export const ROLES: Role[] = ["owner", "business_manager", "operations_manager", "supervisor", "team_leader", "crew"];

/** Owner, Business Manager and Operations Manager have the same full access to chemicals and operations. */
const FULL: Role[] = ["owner", "business_manager", "operations_manager"];
export const isFull = (role: Role): boolean => FULL.includes(role);

/** The legacy two-value `users.role` column: kept coarse for old rows and the SQLite CHECK on it. */
export const legacyRole = (role: Role): "manager" | "shift" => (isFull(role) ? "manager" : "shift");

/** Setup and resolving alerts are for the full-access roles. Crew do not refill or acknowledge alerts. */
const FULL_ONLY: Action["type"][] = ["updateChemical", "toggleProgram", "updateTank", "resolveAlert", "replace"];
const NOT_CREW: Action["type"][] = ["refill", "ackAlert"];

export function canDo(role: Role, action: Action["type"]): boolean {
  if (FULL_ONLY.includes(action)) return isFull(role);
  return role !== "crew" || !NOT_CREW.includes(action);
}

/**
 * Team-operations rules. Anyone signed in may add their own tasks, complete any task, comment, attach
 * photos, tick checklists, report issues and adjust stock. Crew cannot request supply orders or carry
 * out inspections.
 * Supervisors may also assign tasks to others. The rest is full-access work.
 */
export type OpsOp =
  | "taskAssignOthers" | "taskDelete" | "templateEdit" | "issueResolve" | "issueDelete"
  | "supplyEdit" | "orderManage" | "orderRequest" | "anyEdit" | "inspect";

const FULL_OPS: OpsOp[] = ["taskDelete", "templateEdit", "issueResolve", "issueDelete", "supplyEdit", "orderManage", "anyEdit"];

export function canOps(role: Role, op: OpsOp): boolean {
  if (isFull(role)) return true;
  if (op === "taskAssignOthers") return role === "supervisor";
  if (op === "orderRequest" || op === "inspect") return role !== "crew";
  return !FULL_OPS.includes(op);
}

/** Who may create, reset or remove an account of a given role. Owner: anyone. Operations Manager: anyone but an Owner. Business Manager: Supervisors, Team Leaders and Crew. */
export function canManageRole(actor: Role, target: Role): boolean {
  if (actor === "owner") return true;
  if (actor === "operations_manager") return target !== "owner";
  if (actor === "business_manager") return target === "supervisor" || target === "team_leader" || target === "crew";
  return false;
}
export const canManageUsers = (role: Role): boolean => isFull(role);
export const assignableRoles = (actor: Role): Role[] => ROLES.filter((r) => canManageRole(actor, r));
