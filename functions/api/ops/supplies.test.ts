import { describe, expect, it } from "vitest";
import { team } from "../../_lib/testkit";
import * as orders from "./supply-orders";
import * as supplies from "./supplies";

async function stocked() {
  const t = await team();
  const made = await t.call(supplies.onRequestPost, "POST", "/api/ops/supplies", t.manager, { name: "Microfibre towels", unit: "pcs", qty: 20, minQty: 10 });
  return { t, id: made.body.supply.id as number };
}

describe("supplies", () => {
  it("only managers add or edit catalog items", async () => {
    const t = await team();
    expect((await t.call(supplies.onRequestPost, "POST", "/api/ops/supplies", t.khalid.cookie, { name: "x" })).status).toBe(403);
    const { t: t2, id } = await stocked();
    expect((await t2.call(supplies.onRequestPatch, "PATCH", `/api/ops/supplies/${id}`, t2.khalid.cookie, { minQty: 1 })).status).toBe(403);
    expect((await t2.call(supplies.onRequestPatch, "PATCH", `/api/ops/supplies/${id}`, t2.manager, { minQty: 5 })).body.supply.minQty).toBe(5);
  });

  it("anyone adjusts stock; every change is a move; stock never goes below zero", async () => {
    const { t, id } = await stocked();
    const use = await t.call(supplies.onRequestPatch, "PATCH", `/api/ops/supplies/${id}`, t.khalid.cookie, { adjust: -8, reason: "Used today" });
    expect(use.body.supply.qty).toBe(12);
    expect((await t.call(supplies.onRequestPatch, "PATCH", `/api/ops/supplies/${id}`, t.khalid.cookie, { adjust: -13 })).status).toBe(400);
    expect((await t.call(supplies.onRequestPatch, "PATCH", `/api/ops/supplies/${id}`, t.khalid.cookie, { adjust: 0 })).status).toBe(400);
    const list = await t.call(supplies.onRequestGet, "GET", "/api/ops/supplies", t.sara.cookie);
    expect(list.body.moves.map((m: { delta: number }) => m.delta)).toEqual([-8, 20]);
    expect(list.body.moves[0]).toMatchObject({ byName: "khalid", reason: "Used today" });
  });

  it("counts items at or under the minimum as low", async () => {
    const { t, id } = await stocked();
    expect((await t.call(supplies.onRequestGet, "GET", "/api/ops/supplies", t.sara.cookie)).body.low).toBe(0);
    await t.call(supplies.onRequestPatch, "PATCH", `/api/ops/supplies/${id}`, t.sara.cookie, { adjust: -10 });
    expect((await t.call(supplies.onRequestGet, "GET", "/api/ops/supplies", t.sara.cookie)).body.low).toBe(1);
  });

  it("an order goes requested → ordered → received and adds the stock exactly once", async () => {
    const { t, id } = await stocked();
    const order = (await t.call(orders.onRequestPost, "POST", "/api/ops/supply-orders", t.khalid.cookie, { supplyId: id, qty: 30 })).body.order;
    expect(order).toMatchObject({ status: "requested", requestedByName: "khalid" });
    const move = (status: string, cookie = t.manager) => t.call(orders.onRequestPatch, "PATCH", `/api/ops/supply-orders/${order.id}`, cookie, { status });
    expect((await move("ordered", t.khalid.cookie)).status).toBe(403);
    expect((await move("received")).status).toBe(400);
    expect((await move("ordered")).body.order.status).toBe("ordered");
    expect((await t.call(supplies.onRequestGet, "GET", "/api/ops/supplies", t.sara.cookie)).body.supplies[0]).toMatchObject({ qty: 20, onOrder: 30 });
    expect((await move("received")).body.order.status).toBe("received");
    expect((await move("received")).status).toBe(400);
    expect((await t.call(supplies.onRequestGet, "GET", "/api/ops/supplies", t.sara.cookie)).body.supplies[0]).toMatchObject({ qty: 50, onOrder: 0 });
  });

  it("only an unordered request can be cancelled, by its requester or a manager", async () => {
    const { t, id } = await stocked();
    const make = async () => (await t.call(orders.onRequestPost, "POST", "/api/ops/supply-orders", t.khalid.cookie, { supplyId: id, qty: 5 })).body.order.id;
    const a = await make();
    expect((await t.call(orders.onRequestDelete, "DELETE", `/api/ops/supply-orders/${a}`, t.sara.cookie)).status).toBe(403);
    expect((await t.call(orders.onRequestDelete, "DELETE", `/api/ops/supply-orders/${a}`, t.khalid.cookie)).status).toBe(200);
    const b = await make();
    await t.call(orders.onRequestPatch, "PATCH", `/api/ops/supply-orders/${b}`, t.manager, { status: "ordered" });
    expect((await t.call(orders.onRequestDelete, "DELETE", `/api/ops/supply-orders/${b}`, t.manager)).status).toBe(400);
    expect((await t.call(orders.onRequestPost, "POST", "/api/ops/supply-orders", t.khalid.cookie, { supplyId: id, qty: 0 })).status).toBe(400);
  });
});
