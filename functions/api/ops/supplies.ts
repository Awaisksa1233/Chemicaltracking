import { isLow, roundQty, type Supply, type SupplyMove } from "../../../src/domain/ops";
import { canOps } from "../../../src/domain/permissions";
import type { D1Like, Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { nowIso, text } from "../../_lib/ops";

type Ctx = { request: Request; env: Env; params: { id: string } };

export const qty = (v: unknown, allowNegative = false): number | null =>
  typeof v === "number" && Number.isFinite(v) && Math.abs(v) <= 1_000_000 && (allowNegative || v >= 0) ? roundQty(v) : null;

export async function listSupplies(db: D1Like, only?: number): Promise<Supply[]> {
  const rows = await db.prepare(
    `SELECT s.id, s.name, s.unit, s.qty, s.min_qty, s.active,
       COALESCE((SELECT SUM(o.qty) FROM supply_orders o WHERE o.supply_id = s.id AND o.status != 'received'), 0) AS on_order
     FROM supplies s ${only === undefined ? "" : "WHERE s.id = ?"} ORDER BY s.name`,
  ).bind(...(only === undefined ? [] : [only])).all<{ id: number; name: string; unit: string; qty: number; min_qty: number; active: number; on_order: number }>();
  return rows.results.map((r) => ({ id: r.id, name: r.name, unit: r.unit, qty: r.qty, minQty: r.min_qty, active: !!r.active, onOrder: r.on_order }));
}

/** Changes stock by `delta` (never below zero) and records why. Returns false if it would go negative. */
export async function moveStock(db: D1Like, supplyId: number, delta: number, reason: string, userId: number | null): Promise<boolean> {
  const res = await db.prepare("UPDATE supplies SET qty = ROUND(qty + ?, 2) WHERE id = ? AND qty + ? >= 0").bind(delta, supplyId, delta).run();
  if (res.meta.changes !== 1) return false;
  await db.prepare("INSERT INTO supply_moves (supply_id, delta, reason, user_id, created_at) VALUES (?, ?, ?, ?, ?)")
    .bind(supplyId, delta, reason, userId, nowIso()).run();
  return true;
}

async function recentMoves(db: D1Like): Promise<SupplyMove[]> {
  const rows = await db.prepare(
    `SELECT m.id, s.name, s.unit, m.delta, m.reason, u.name AS by_name, m.created_at
     FROM supply_moves m JOIN supplies s ON s.id = m.supply_id LEFT JOIN users u ON u.id = m.user_id ORDER BY m.id DESC LIMIT 30`,
  ).bind().all<{ id: number; name: string; unit: string; delta: number; reason: string; by_name: string | null; created_at: string }>();
  return rows.results.map((r) => ({ id: r.id, supplyName: r.name, unit: r.unit, delta: r.delta, reason: r.reason, byName: r.by_name, at: r.created_at }));
}

export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const supplies = await listSupplies(env.DB);
  return ok({ supplies, moves: await recentMoves(env.DB), low: supplies.filter((s) => s.active && isLow(s)).length });
};

/** POST { name, unit?, qty?, minQty? } — add an item to the catalog (managers). */
export const onRequestPost = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  if (!canOps(auth.user.role, "supplyEdit")) return fail("Not allowed", 403);
  const b = await readJson(request);
  const name = text(b?.name, 80);
  const unit = text(b?.unit ?? "pcs", 20);
  const start = qty(b?.qty ?? 0);
  const min = qty(b?.minQty ?? 0);
  if (!b || !name || !unit || start === null || min === null) return fail("Give the item a name; quantities must be 0 or more", 400);
  const res = await env.DB.prepare("INSERT INTO supplies (name, unit, min_qty, created_at) VALUES (?, ?, ?, ?)").bind(name, unit, min, nowIso()).run();
  if (start > 0) await moveStock(env.DB, res.meta.last_row_id, start, "Opening stock", auth.user.id);
  return ok({ supply: (await listSupplies(env.DB, res.meta.last_row_id))[0] });
};

/**
 * PATCH { adjust?, reason? } — anyone adds (+) or uses (−) stock.
 * PATCH { name?, unit?, minQty?, active? } — managers edit the item.
 */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  if (!(await env.DB.prepare("SELECT id FROM supplies WHERE id = ?").bind(id).first())) return fail("Not found", 404);
  const b = await readJson(request);
  if (!b) return fail("Body must be JSON", 400);

  const editing = ["name", "unit", "minQty", "active"].some((k) => b[k] !== undefined);
  if (editing) {
    if (!canOps(auth.user.role, "supplyEdit")) return fail("Not allowed", 403);
    const sets: string[] = [];
    const vals: unknown[] = [];
    if (b.name !== undefined) { const v = text(b.name, 80); if (!v) return fail("Name is required", 400); sets.push("name = ?"); vals.push(v); }
    if (b.unit !== undefined) { const v = text(b.unit, 20); if (!v) return fail("Unit is required", 400); sets.push("unit = ?"); vals.push(v); }
    if (b.minQty !== undefined) { const v = qty(b.minQty); if (v === null) return fail("Minimum must be 0 or more", 400); sets.push("min_qty = ?"); vals.push(v); }
    if (b.active !== undefined) { if (typeof b.active !== "boolean") return fail("active must be true or false", 400); sets.push("active = ?"); vals.push(b.active ? 1 : 0); }
    await env.DB.prepare(`UPDATE supplies SET ${sets.join(", ")} WHERE id = ?`).bind(...vals, id).run();
  }
  if (b.adjust !== undefined) {
    const delta = qty(b.adjust, true);
    const reason = text(b.reason, 200, true);
    if (delta === null || delta === 0 || reason === null) return fail("Enter an amount to add or use", 400);
    if (!(await moveStock(env.DB, id, delta, reason, auth.user.id))) return fail("Not enough in stock", 400);
  }
  return ok({ supply: (await listSupplies(env.DB, id))[0] });
};
