import { describe, expect, it } from "vitest";
import { createMockData } from "../data/mock";
import { carsSince, closedCycles, cycleStats, kBand, openCycle, tankMetrics } from "./calc";
import { reducer, rollDay } from "./reducer";
import { canDo } from "./permissions";

describe("mock data", () => {
  const data = createMockData();
  it("is internally consistent", () => {
    for (const t of data.tanks) {
      const open = openCycle(data, t.id)!;
      // Strictly below: reaching capacity would mean the mock history was clamped.
      expect(open.openingL + open.refillL).toBeLessThan(t.capacity);
      for (const c of closedCycles(data, t.id)) expect(cycleStats(c).usedL).toBeGreaterThan(0);
    }
  });
  it("keeps every closed cycle near its seeded k", () => {
    for (const t of data.tanks) {
      for (const c of closedCycles(data, t.id)) {
        const k = cycleStats(c).k!;
        expect(k).toBeGreaterThan(0.95);
        expect(k).toBeLessThan(1.22);
      }
    }
  });
  it("raises the expected alerts and no accidental ones", () => {
    const open = data.alerts.filter((a) => a.status === "open").map((a) => `${a.type}:${a.tankId}`);
    expect(open).toContain("critical:t1");
    expect(open).toContain("reorder:t1");
    expect(open).toContain("kDrift:t4");
    expect(open.filter((a) => a.startsWith("loss") || a.startsWith("missed"))).toEqual([]);
  });
});

describe("actions", () => {
  it("refill closes the cycle, opens a new one and clears the stock alert", () => {
    const before = createMockData();
    const cars = carsSince(before, openCycle(before, "t1")!.start);
    const after = reducer(before, { type: "refill", tankId: "t1", litres: 20, cars, by: "Test" });
    expect(closedCycles(after, "t1")).toHaveLength(closedCycles(before, "t1").length + 1);
    expect(after.tanks[0].currentLitres).toBe(23.2);
    expect(openCycle(after, "t1")).toMatchObject({ openingL: 3.2, refillL: 20 });
    expect(kBand(cycleStats(closedCycles(after, "t1").at(-1)!).k!)).toBe("good");
    expect(after.alerts.find((a) => a.type === "critical" && a.tankId === "t1")).toMatchObject({
      status: "resolved",
      auto: true,
    });
  });
  it("refill counts only the programs that use the chemical", () => {
    // Microwax (t4) is not used by the first program.
    const cars = { p1: 500, p2: 400, p3: 200 };
    const after = reducer(createMockData(), { type: "refill", tankId: "t4", litres: 100, cars, by: "Test" });
    const stats = cycleStats(closedCycles(after, "t4").at(-1)!);
    expect(stats.cars).toEqual({ p1: 0, p2: 400, p3: 200 });
    expect(stats.expectedL).toBe(4.2);
  });
  it("refill accepts a single total for a chemical used by every program", () => {
    const after = reducer(createMockData(), { type: "refill", tankId: "t1", litres: 100, cars: 1000, by: "Test" });
    const cycle = closedCycles(after, "t1").at(-1)!;
    expect(cycle.totalOnly).toBe(true);
    expect(cycleStats(cycle).total).toBe(1000);
    expect(cycleStats(cycle).expectedL).toBe(8);
  });
  it("refill never exceeds capacity", () => {
    const after = reducer(createMockData(), { type: "refill", tankId: "t1", litres: 9999, cars: { p1: 0, p2: 0, p3: 0 }, by: "Test" });
    expect(after.tanks[0].currentLitres).toBe(25);
  });
  it("never lets a tank be set above 25 L", () => {
    const after = reducer(createMockData(), { type: "updateTank", id: "t1", patch: { capacity: 400 } });
    expect(after.tanks[0].capacity).toBe(25);
  });
  it("keeps the photo with the refill and the car count", () => {
    let data = reducer(createMockData(), { type: "refill", tankId: "t1", litres: 5, cars: 100, by: "Test", photo: "a" });
    data = reducer(data, { type: "saveCarDay", cars: { p1: 1, p2: 1, p3: 1 }, note: "", photo: "b" });
    expect(openCycle(data, "t1")!.photo).toBe("a");
    expect(data.carDays.at(-1)!.photo).toBe("b");
  });
  it("saves only the entered readings", () => {
    const after = reducer(createMockData(), { type: "saveReadings", shift: "opening", values: { t1: 2 } });
    expect(after.readings.filter((r) => r.date === after.today)).toHaveLength(1);
    expect(after.tanks[0].currentLitres).toBe(2);
  });
  it("keeps a manual resolution while the condition persists", () => {
    const data = createMockData();
    const id = data.alerts.find((a) => a.type === "critical")!.id;
    const resolved = reducer(data, { type: "resolveAlert", id, note: "ordered" });
    const again = reducer(resolved, { type: "saveReadings", shift: "opening", values: {} });
    expect(again.alerts.find((a) => a.id === id)).toMatchObject({ status: "resolved", note: "ordered" });
  });
  it("forecasts the near-empty tank as urgent", () => {
    const data = createMockData();
    const m = tankMetrics(data, data.tanks[0]);
    expect(m.status).toBe("critical");
    expect(m.daysLeft!).toBeLessThan(3);
  });
  it("never shows a tank as OK once its reorder date has come", () => {
    const data = createMockData();
    // A long lead time pulls the reorder date into the past while the level stays healthy.
    const full = { ...data.tanks[1], currentLitres: data.tanks[1].capacity * 0.8 };
    const chemicals = data.chemicals.map((c) => (c.id === full.chemId ? { ...c, leadTime: 1, safetyDays: 400 } : c));
    const m = tankMetrics({ ...data, chemicals }, full);
    expect(m.pct).toBeGreaterThanOrEqual(30);
    expect(m.reorderOffset!).toBeLessThanOrEqual(0);
    expect(m.status).toBe("low");
  });
});

describe("PLC counters", () => {
  const start = { p1: 10_000, p2: 5_000, p3: 2_000 };
  const withStart = () => reducer(createMockData(), { type: "setCounterStart", tankId: "t4", counter: start });

  it("a manager sets the starting reading on the tank's current cycle", () => {
    expect(openCycle(withStart(), "t4")!.counterStart).toEqual(start);
  });
  it("refill uses the difference between the two readings, only for programs that use the chemical", () => {
    // Microwax (t4) is not used by the first program; the typed cars are ignored when both readings exist.
    const after = reducer(withStart(), {
      type: "refill", tankId: "t4", litres: 10, cars: { p1: 1, p2: 1, p3: 1 }, by: "Test", counter: { p1: 10_600, p2: 5_400, p3: 2_200 },
    });
    const closed = closedCycles(after, "t4").at(-1)!;
    expect(closed.cars).toEqual({ p1: 0, p2: 400, p3: 200 });
    expect(closed).toMatchObject({ counterStart: start, counterEnd: { p1: 10_600, p2: 5_400, p3: 2_200 }, totalOnly: false });
    expect(cycleStats(closed).expectedL).toBe(4.2);
    // The new reading starts the next cycle.
    expect(openCycle(after, "t4")!.counterStart).toEqual({ p1: 10_600, p2: 5_400, p3: 2_200 });
  });
  it("refuses a reading lower than the last one", () => {
    const before = withStart();
    const after = reducer(before, { type: "refill", tankId: "t4", litres: 10, cars: { p1: 0, p2: 0, p3: 0 }, by: "Test", counter: { p1: 10_600, p2: 4_999, p3: 2_200 } });
    expect(after).toEqual(before);
  });
  it("refuses readings that are not whole, non-negative numbers", () => {
    const before = withStart();
    for (const counter of [{ p1: 1.5, p2: 6_000, p3: 3_000 }, { p1: -1, p2: 6_000, p3: 3_000 }, { p1: 11_000, p2: 6_000 }]) {
      expect(reducer(before, { type: "refill", tankId: "t4", litres: 10, cars: { p1: 0, p2: 0, p3: 0 }, by: "T", counter: counter as never })).toEqual(before);
      expect(openCycle(reducer(before, { type: "setCounterStart", tankId: "t4", counter: counter as never }), "t4")!.counterStart).toEqual(start);
    }
  });
  it("without a starting reading, uses the typed cars and saves the reading for next time", () => {
    const counter = { p1: 1_000, p2: 900, p3: 800 };
    const after = reducer(createMockData(), { type: "refill", tankId: "t4", litres: 10, cars: { p1: 50, p2: 40, p3: 30 }, by: "T", counter });
    expect(closedCycles(after, "t4").at(-1)!.cars).toEqual({ p1: 0, p2: 40, p3: 30 });
    expect(openCycle(after, "t4")!.counterStart).toEqual(counter);
  });
  it("only full-access roles may set the starting reading", () => {
    expect(canDo("operations_manager", "setCounterStart")).toBe(true);
    expect(canDo("supervisor", "setCounterStart")).toBe(false);
    expect(canDo("team_leader", "refill")).toBe(true);
  });
});

describe("rollDay", () => {
  it("moves today forward and adds an empty, unconfirmed car count for it", () => {
    const data = createMockData();
    const next = rollDay(data, "2026-12-05");
    expect(next.today).toBe("2026-12-05");
    expect(next.carDays.find((d) => d.date === "2026-12-05")).toMatchObject({ cars: { p1: 0, p2: 0, p3: 0 }, confirmed: false });
    expect(rollDay(next, "2026-12-05")).toBe(next);
    expect(rollDay(next, data.today)).toBe(next);
  });
});
