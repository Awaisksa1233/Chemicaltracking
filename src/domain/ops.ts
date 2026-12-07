/** Types and rules for the team-operations modules. Shared by the server and the screens; no UI here. */

/** The site's timezone. "Today" and every time shown on screen are in this zone, not UTC. */
export const SITE_TZONE = "Asia/Riyadh";

/** YYYY-MM-DD in the site's timezone. */
export const siteDate = (at: Date = new Date()): string =>
  new Intl.DateTimeFormat("en-CA", { timeZone: SITE_TZONE, year: "numeric", month: "2-digit", day: "2-digit" }).format(at);

/** A stored UTC ISO time as "YYYY-MM-DD HH:mm" (or just the date / just the time) in the site's timezone. */
export function siteTime(iso: string, part: "both" | "date" | "time" = "both"): string {
  const at = new Date(iso);
  if (Number.isNaN(at.getTime())) return iso;
  const time = new Intl.DateTimeFormat("en-GB", { timeZone: SITE_TZONE, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(at);
  return part === "date" ? siteDate(at) : part === "time" ? time : `${siteDate(at)} ${time}`;
}

export type EntityType = "task" | "issue" | "run_item" | "inspection_item";

export interface Attachment {
  id: number;
  /** Path to read the picture, e.g. /api/photo/<uuid>. */
  url: string;
  caption: string;
  by: string;
  byId: number | null;
  at: string;
}

export interface Comment {
  id: number;
  body: string;
  by: string;
  byId: number | null;
  at: string;
}

export type TaskStatus = "open" | "doing" | "done";
export type Priority = "low" | "normal" | "high";

export interface Task {
  id: number;
  title: string;
  notes: string;
  priority: Priority;
  status: TaskStatus;
  dueDate: string | null;
  assigneeId: number | null;
  assigneeName: string | null;
  createdById: number | null;
  createdByName: string | null;
  doneByName: string | null;
  doneAt: string | null;
  createdAt: string;
  sourceIssueId: number | null;
  commentCount: number;
  photos: Attachment[];
}

export const PRIORITIES: Priority[] = ["high", "normal", "low"];
export const TASK_STATUSES: TaskStatus[] = ["open", "doing", "done"];

/** A task is overdue when it is not done and its due date is before today. Dates are YYYY-MM-DD. */
export function isOverdue(task: Pick<Task, "status" | "dueDate">, today: string): boolean {
  return task.status !== "done" && task.dueDate !== null && task.dueDate < today;
}

/** Open work first, then overdue, high priority, earliest due; finished tasks last, newest first. */
export function compareTasks(a: Task, b: Task, today: string): number {
  if ((a.status === "done") !== (b.status === "done")) return a.status === "done" ? 1 : -1;
  if (a.status === "done") return (b.doneAt ?? "").localeCompare(a.doneAt ?? "");
  const over = Number(isOverdue(b, today)) - Number(isOverdue(a, today));
  if (over) return over;
  const pri = PRIORITIES.indexOf(a.priority) - PRIORITIES.indexOf(b.priority);
  if (pri) return pri;
  return (a.dueDate ?? "9999").localeCompare(b.dueDate ?? "9999") || a.id - b.id;
}

export const isDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && !Number.isNaN(Date.parse(v + "T00:00:00Z"));

// ---- Checklists ----

export type ChecklistShift = "opening" | "closing" | "any";
export const CHECKLIST_SHIFTS: ChecklistShift[] = ["opening", "closing", "any"];

export interface RunItem {
  id: number;
  text: string;
  requiresPhoto: boolean;
  done: boolean;
  doneByName: string | null;
  doneAt: string | null;
  note: string;
  photos: Attachment[];
}

/** One day's copy of a template. */
export interface Run {
  id: number;
  name: string;
  shift: ChecklistShift;
  date: string;
  completedAt: string | null;
  completedByName: string | null;
  items: RunItem[];
}

export interface TemplateItem { id?: number; text: string; requiresPhoto: boolean }
export interface Template { id: number; name: string; shift: ChecklistShift; active: boolean; items: TemplateItem[] }

export const runProgress = (run: Pick<Run, "items">) => ({ done: run.items.filter((i) => i.done).length, total: run.items.length });

/** An item that needs proof can only be ticked once it has a photo. */
export const canTick = (item: Pick<RunItem, "requiresPhoto" | "photos">): boolean => !item.requiresPhoto || item.photos.length > 0;

/** A run from an earlier day that was never finished. */
export interface MissedRun { id: number; name: string; date: string; done: number; total: number }

// ---- Issues ----

export type IssueStatus = "open" | "in_progress" | "resolved";
export type IssueSeverity = "low" | "medium" | "high";
export const ISSUE_STATUSES: IssueStatus[] = ["open", "in_progress", "resolved"];
export const ISSUE_SEVERITIES: IssueSeverity[] = ["high", "medium", "low"];
export const ISSUE_AREAS = ["tunnel", "pumps", "foam", "dryers", "water", "electrical", "building", "other"] as const;
export type IssueArea = (typeof ISSUE_AREAS)[number];

export interface Issue {
  id: number;
  title: string;
  description: string;
  area: IssueArea;
  severity: IssueSeverity;
  status: IssueStatus;
  reportedById: number | null;
  reportedByName: string | null;
  assignedToId: number | null;
  assignedToName: string | null;
  resolutionNote: string;
  createdAt: string;
  resolvedAt: string | null;
  commentCount: number;
  photos: Attachment[];
}

/** High severity first, then oldest; resolved issues last, newest first. */
export function compareIssues(a: Issue, b: Issue): number {
  if ((a.status === "resolved") !== (b.status === "resolved")) return a.status === "resolved" ? 1 : -1;
  if (a.status === "resolved") return (b.resolvedAt ?? "").localeCompare(a.resolvedAt ?? "");
  return ISSUE_SEVERITIES.indexOf(a.severity) - ISSUE_SEVERITIES.indexOf(b.severity) || a.id - b.id;
}

// ---- Inspections ----

export type InspectionResult = "pass" | "fail" | "na";
export const INSPECTION_RESULTS: InspectionResult[] = ["pass", "fail", "na"];

export interface InspectionTemplate { id: number; name: string; active: boolean; items: string[] }

export interface InspectionSummary {
  id: number;
  name: string;
  startedById: number | null;
  startedByName: string | null;
  startedAt: string;
  submittedAt: string | null;
  total: number;
  rated: number;
  passed: number;
  failed: number;
}

export interface InspectionItem {
  id: number;
  text: string;
  result: InspectionResult | null;
  note: string;
  issueId: number | null;
  photos: Attachment[];
}

export interface Inspection extends InspectionSummary { items: InspectionItem[] }

/** Percent of rated items that passed. "Not applicable" does not count; null when nothing counts. */
export const inspectionScore = (passed: number, failed: number): number | null =>
  passed + failed ? Math.round((passed / (passed + failed)) * 100) : null;

// ---- Supplies ----

export type OrderStatus = "requested" | "ordered" | "received";
export const ORDER_FLOW: OrderStatus[] = ["requested", "ordered", "received"];

export interface Supply { id: number; name: string; unit: string; qty: number; minQty: number; active: boolean; onOrder: number }
export interface SupplyOrder {
  id: number; supplyId: number; supplyName: string; unit: string; qty: number; status: OrderStatus;
  requestedById: number | null; requestedByName: string | null; createdAt: string; updatedAt: string;
}
export interface SupplyMove { id: number; supplyName: string; unit: string; delta: number; reason: string; byName: string | null; at: string }

/** Running low: at or under the minimum (a minimum of 0 means "not tracked"). */
export const isLow = (s: Pick<Supply, "qty" | "minQty">): boolean => s.minQty > 0 && s.qty <= s.minQty;

/** How much to order to get back to twice the minimum, counting what is already on order. */
export const suggestedQty = (s: Pick<Supply, "qty" | "minQty" | "onOrder">): number =>
  Math.max(0, roundQty(s.minQty * 2 - s.qty - s.onOrder));

export const roundQty = (n: number): number => Math.round(n * 100) / 100;

/** The order status that comes next, or null when it has been received. */
export const nextStatus = (s: OrderStatus): OrderStatus | null => ORDER_FLOW[ORDER_FLOW.indexOf(s) + 1] ?? null;

// ---- Summary (feeds the Alerts screen) ----

export interface OpsSummary {
  overdueTasks: { id: number; title: string; dueDate: string; assigneeName: string | null }[];
  missedRuns: MissedRun[];
  openIssues: { id: number; title: string; area: IssueArea; status: IssueStatus }[];
  lowSupplies: { id: number; name: string; unit: string; qty: number; minQty: number }[];
}
