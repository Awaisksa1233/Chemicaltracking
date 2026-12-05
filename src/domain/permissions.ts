import type { Role } from "../types";
import type { Action } from "./reducer";

/** Everything else any signed-in user may do. Setup and resolving alerts are manager work. */
const MANAGER_ONLY: Action["type"][] = [
  "updateChemical", "toggleProgram", "updateTank", "addPumpLog", "resolveAlert", "replace",
];

export function canDo(role: Role, action: Action["type"]): boolean {
  return role === "manager" || !MANAGER_ONLY.includes(action);
}
