import { describe, expect, it } from "vitest";
import { applyAction, isAction, readSnapshot, type D1Like } from "./store";

/** Just enough of D1 for the three statements store.ts uses. */
function fakeDb(): D1Like & { row: { version: number; json: string } | null; beforeUpdate?: () => void } {
  const db = {
    row: null as { version: number; json: string } | null,
    beforeUpdate: undefined as (() => void) | undefined,
    prepare(sql: string) {
      return {
        bind: (...v: unknown[]) => ({
          first: async <T>() => (db.row as T | null),
          run: async () => {
            if (sql.startsWith("INSERT")) {
              if (!db.row) db.row = { version: 1, json: v[0] as string };
              return { meta: { changes: db.row ? 1 : 0 } };
            }
            db.beforeUpdate?.();
            db.beforeUpdate = undefined;
            if (db.row!.version !== v[3]) return { meta: { changes: 0 } };
            db.row = { version: v[0] as number, json: v[1] as string };
            return { meta: { changes: 1 } };
          },
        }),
      };
    },
  };
  return db;
}

describe("server actions", () => {
  it("seeds the demo data on first read", async () => {
    const db = fakeDb();
    const snap = await readSnapshot(db);
    expect(snap.version).toBe(1);
    expect(snap.data.tanks).toHaveLength(6);
  });

  it("applies an action with the shared reducer and bumps the version", async () => {
    const db = fakeDb();
    const snap = await applyAction(db, { type: "updateTank", id: "t1", patch: { capacity: 20 } });
    expect(snap.version).toBe(2);
    expect(snap.data.tanks.find((t) => t.id === "t1")!.capacity).toBe(20);
    expect(JSON.parse(db.row!.json).tanks[0].capacity).toBe(20);
  });

  it("retries when another save lands in between", async () => {
    const db = fakeDb();
    await readSnapshot(db);
    db.beforeUpdate = () => { db.row = { ...db.row!, version: 2 }; };
    const snap = await applyAction(db, { type: "addPumpLog", pump: "P1", seconds: 10, litres: 1 });
    expect(snap.version).toBe(3);
  });

  it("ignores data sent with a replace and resets to the demo data", async () => {
    const db = fakeDb();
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
