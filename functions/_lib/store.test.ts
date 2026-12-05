import { describe, expect, it } from "vitest";
import { applyAction, isAction, readSnapshot } from "./store";
import { testEnv } from "./testdb";

describe("server actions", () => {
  it("seeds the demo data on first read", async () => {
    const db = testEnv().DB;
    const snap = await readSnapshot(db);
    expect(snap.version).toBe(1);
    expect(snap.data.tanks).toHaveLength(6);
  });

  it("applies an action with the shared reducer and bumps the version", async () => {
    const db = testEnv().DB;
    const snap = await applyAction(db, { type: "updateTank", id: "t1", patch: { capacity: 20 } });
    expect(snap.version).toBe(2);
    expect(snap.data.tanks.find((t) => t.id === "t1")!.capacity).toBe(20);
    expect((await readSnapshot(db)).data.tanks[0].capacity).toBe(20);
  });

  it("retries when another save lands in between", async () => {
    const db = testEnv().DB;
    await readSnapshot(db);
    // Wrap the database so one other save lands just before ours.
    let raced = false;
    const racing: typeof db = {
      prepare: (sql) => {
        const st = db.prepare(sql);
        if (!sql.startsWith("UPDATE site_data")) return st;
        return { bind: (...v) => { const b = st.bind(...v); return { ...b, run: async () => {
          if (!raced) { raced = true; await db.prepare("UPDATE site_data SET version = 2 WHERE id = 1").bind().run(); }
          return b.run();
        } }; } };
      },
    };
    const snap = await applyAction(racing, { type: "addPumpLog", pump: "P1", seconds: 10, litres: 1 });
    expect(snap.version).toBe(3);
  });

  it("ignores data sent with a replace and resets to the demo data", async () => {
    const db = testEnv().DB;
    await applyAction(db, { type: "updateTank", id: "t1", patch: { capacity: 20 } });
    const evil = { type: "replace", data: { today: "x" } } as never;
    const snap = await applyAction(db, evil);
    expect(snap.data.tanks[0].capacity).toBe(25);
  });

  it("recognises only known actions", () => {
    expect(isAction({ type: "refill" })).toBe(true);
    expect(isAction({ type: "dropTable" })).toBe(false);
    expect(isAction(null)).toBe(false);
  });
});
