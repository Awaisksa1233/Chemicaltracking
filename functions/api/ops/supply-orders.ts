import { nextStatus, type OrderStatus, type SupplyOrder } from "../../../src/domain/ops";
import { canOps } from "../../../src/domain/permissions";
import type { D1Like, Env } from "../../_lib/db";
import { fail, ok, readJson, requireUser } from "../../_lib/http";
import { nowIso, posInt } from "../../_lib/ops";
import { moveStock, qty } from "./supplies";

type Ctx = { request: Request; env: Env; params: { id: string } };

async function list(db: D1Like, only?: number): Promise<SupplyOrder[]> {
  const cutoff = new Date(Date.now() - 30 * 86_400_000).toISOString();
  const sql = `SELECT o.id, o.supply_id, s.name, s.unit, o.qty, o.status, o.requested_by, u.name AS by_name, o.created_at, o.updated_at
    FROM supply_orders o JOIN supplies s ON s.id = o.supply_id LEFT JOIN users u ON u.id = o.requested_by`;
  const rows = only === undefined
    ? await db.prepare(`${sql} WHERE o.status != 'received' OR o.updated_at >= ? ORDER BY o.id DESC`).bind(cutoff).all<Row>()
    : await db.prepare(`${sql} WHERE o.id = ?`).bind(only).all<Row>();
  return rows.results.map((r) => ({
    id: r.id, supplyId: r.supply_id, supplyName: r.name, unit: r.unit, qty: r.qty, status: r.status,
    requestedById: r.requested_by, requestedByName: r.by_name, createdAt: r.created_at, updatedAt: r.updated_at,
  }));
}
interface Row { id: number; supply_id: number; name: string; unit: string; qty: number; status: OrderStatus; requested_by: number | null; by_name: string | null; created_at: string; updated_at: string }

export const onRequestGet = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  return "response" in auth ? auth.response : ok({ orders: await list(env.DB) });
};

/** POST { supplyId, qty } — anyone but crew can ask for more of something. */
export const onRequestPost = async ({ request, env }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env, (r) => canOps(r, "orderRequest"));
  if ("response" in auth) return auth.response;
  const b = await readJson(request);
  const supplyId = posInt(b?.supplyId);
  const amount = qty(b?.qty);
  if (!b || !supplyId || !amount) return fail("Choose an item and an amount above 0", 400);
  if (!(await env.DB.prepare("SELECT id FROM supplies WHERE id = ? AND active = 1").bind(supplyId).first())) return fail("No such item", 404);
  const now = nowIso();
  const res = await env.DB.prepare("INSERT INTO supply_orders (supply_id, qty, requested_by, created_at, updated_at) VALUES (?, ?, ?, ?, ?)")
    .bind(supplyId, amount, auth.user.id, now, now).run();
  return ok({ order: (await list(env.DB, res.meta.last_row_id))[0] });
};

/** PATCH { status } — managers move an order forward: requested → ordered → received (which adds the stock). */
export const onRequestPatch = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  if (!canOps(auth.user.role, "orderManage")) return fail("Not allowed", 403);
  const id = Number(params.id);
  const order = await env.DB.prepare("SELECT supply_id, qty, status FROM supply_orders WHERE id = ?")
    .bind(id).first<{ supply_id: number; qty: number; status: OrderStatus }>();
  if (!order) return fail("Not found", 404);
  const b = await readJson(request);
  if (!b || b.status !== nextStatus(order.status)) return fail("An order moves one step forward: requested, ordered, received", 400);
  // Only one request wins the move to "received", so stock is added once.
  const res = await env.DB.prepare("UPDATE supply_orders SET status = ?, updated_at = ? WHERE id = ? AND status = ?")
    .bind(b.status, nowIso(), id, order.status).run();
  if (res.meta.changes === 1 && b.status === "received") {
    await moveStock(env.DB, order.supply_id, order.qty, `Order #${id} received`, auth.user.id);
  }
  return ok({ order: (await list(env.DB, id))[0] });
};

/** DELETE — cancel an order that has not been ordered yet: its requester or a manager. */
export const onRequestDelete = async ({ request, env, params }: Ctx): Promise<Response> => {
  const auth = await requireUser(request, env);
  if ("response" in auth) return auth.response;
  const id = Number(params.id);
  const row = await env.DB.prepare("SELECT requested_by, status FROM supply_orders WHERE id = ?").bind(id).first<{ requested_by: number | null; status: OrderStatus }>();
  if (!row) return fail("Not found", 404);
  if (row.status !== "requested") return fail("Only a request that has not been ordered can be cancelled", 400);
  if (row.requested_by !== auth.user.id && !canOps(auth.user.role, "orderManage")) return fail("Not allowed", 403);
  await env.DB.prepare("DELETE FROM supply_orders WHERE id = ?").bind(id).run();
  return ok({ ok: true });
};
