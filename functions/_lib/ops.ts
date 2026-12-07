/** Helpers shared by the team-operations endpoints. */
import { isDate, type Attachment, type Comment, type EntityType } from "../../src/domain/ops";
import { canOps } from "../../src/domain/permissions";
import type { Role } from "../../src/types";
import type { D1Like, Env } from "./db";

export { SITE_TZONE, siteDate } from "../../src/domain/ops";

export const nowIso = () => new Date().toISOString();

export const ENTITY_TYPES: EntityType[] = ["task", "issue", "run_item", "inspection_item"];
export const ENTITY_TABLE: Record<EntityType, string> = { task: "tasks", issue: "issues", run_item: "run_items", inspection_item: "inspection_items" };

const PHOTO_URL = /^\/api\/photo\/([0-9a-f-]{36})$/;
/** The R2 key for a photo path, or null if it is not one of ours. */
export const photoKeyFromUrl = (url: unknown): string | null => {
  const m = typeof url === "string" ? PHOTO_URL.exec(url) : null;
  return m ? `photos/${m[1]}` : null;
};

/** Trimmed text of 1..max characters (or 0..max when `optional`), else null. */
export function text(value: unknown, max: number, optional = false): string | null {
  if (value === undefined || value === null) return optional ? "" : null;
  if (typeof value !== "string") return null;
  const v = value.trim();
  if (v.length > max || (!optional && !v)) return null;
  return v;
}

export const optDate = (v: unknown): string | null | undefined =>
  v === null || v === "" ? null : v === undefined ? undefined : isDate(v) ? v : undefined;

export const posInt = (v: unknown): number | null =>
  typeof v === "number" && Number.isInteger(v) && v > 0 ? v : null;

interface AttachmentRow {
  id: number; entity_id: number; photo_key: string; caption: string; uploaded_by: number | null; created_at: string; by_name: string | null;
}

/** Photos for one kind of record, grouped by record id. Pass `ids` to fetch only those records. */
export async function photosFor(db: D1Like, type: EntityType, ids?: number[]): Promise<Map<number, Attachment[]>> {
  const map = new Map<number, Attachment[]>();
  if (ids && !ids.length) return map;
  const filter = ids ? ` AND a.entity_id IN (${ids.map(() => "?").join(",")})` : "";
  const rows = await db.prepare(
    `SELECT a.id, a.entity_id, a.photo_key, a.caption, a.uploaded_by, a.created_at, u.name AS by_name
     FROM attachments a LEFT JOIN users u ON u.id = a.uploaded_by WHERE a.entity_type = ?${filter} ORDER BY a.id`,
  ).bind(type, ...(ids ?? [])).all<AttachmentRow>();
  for (const r of rows.results) {
    const list = map.get(r.entity_id) ?? [];
    list.push(toAttachment(r));
    map.set(r.entity_id, list);
  }
  return map;
}

export const toAttachment = (r: AttachmentRow): Attachment => ({
  id: r.id, url: `/api/photo/${r.photo_key.replace("photos/", "")}`, caption: r.caption,
  by: r.by_name ?? "", byId: r.uploaded_by, at: r.created_at,
});

export async function commentCounts(db: D1Like, type: EntityType): Promise<Map<number, number>> {
  const rows = await db.prepare("SELECT entity_id, COUNT(*) AS n FROM comments WHERE entity_type = ? GROUP BY entity_id")
    .bind(type).all<{ entity_id: number; n: number }>();
  return new Map(rows.results.map((r) => [r.entity_id, r.n]));
}

export async function commentsFor(db: D1Like, type: EntityType, id: number): Promise<Comment[]> {
  const rows = await db.prepare(
    `SELECT c.id, c.body, c.user_id, c.created_at, u.name AS by_name
     FROM comments c LEFT JOIN users u ON u.id = c.user_id WHERE c.entity_type = ? AND c.entity_id = ? ORDER BY c.id`,
  ).bind(type, id).all<{ id: number; body: string; user_id: number | null; created_at: string; by_name: string | null }>();
  return rows.results.map((r) => ({ id: r.id, body: r.body, by: r.by_name ?? "", byId: r.user_id, at: r.created_at }));
}

/**
 * Whether this person may change an inspection item (its rating, note or photos): only while the
 * inspection is a draft, and only the person who started it or a manager.
 */
export async function inspectionItemOpen(db: D1Like, itemId: number, user: { id: number; role: Role }): Promise<boolean> {
  const row = await db.prepare(
    "SELECT n.started_by, n.submitted_at FROM inspection_items i JOIN inspections n ON n.id = i.inspection_id WHERE i.id = ?",
  ).bind(itemId).first<{ started_by: number | null; submitted_at: string | null }>();
  return !!row && !row.submitted_at && canOps(user.role, "inspect") && (row.started_by === user.id || canOps(user.role, "anyEdit"));
}

/** Removes a record's photos (and the files in R2) and comments. Call before deleting the record. */
export async function removeAttached(env: Env, type: EntityType, id: number): Promise<void> {
  const rows = await env.DB.prepare("SELECT photo_key FROM attachments WHERE entity_type = ? AND entity_id = ?")
    .bind(type, id).all<{ photo_key: string }>();
  await Promise.all(rows.results.map((r) => env.PHOTOS.delete(r.photo_key).catch(() => undefined)));
  await env.DB.prepare("DELETE FROM attachments WHERE entity_type = ? AND entity_id = ?").bind(type, id).run();
  await env.DB.prepare("DELETE FROM comments WHERE entity_type = ? AND entity_id = ?").bind(type, id).run();
}

export const exists = async (db: D1Like, type: EntityType, id: number): Promise<boolean> =>
  !!(await db.prepare(`SELECT id FROM ${ENTITY_TABLE[type]} WHERE id = ?`).bind(id).first());
