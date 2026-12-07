import { describe, expect, it } from "vitest";
import { createMockData } from "../data/mock";
import { carsSince, closedCycles, cycleStats, kBand, openCycle, tankMetrics } from "./calc";
import { reducer, rollDay } from "./reducer";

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
  it("auto-saving a car count does not confirm the day", () => {
    const draft = reducer(createMockData(), { type: "saveCarDay", cars: { p1: 5, p2: 0, p3: 0 }, note: "", confirm: false });
    const day = (d: typeof draft) => d.carDays.find((x) => x.date === d.today)!;
    expect(day(draft).cars.p1).toBe(5);
    expect(day(draft).confirmed).toBe(false);
    expect(day(reducer(draft, { type: "saveCarDay", cars: day(draft).cars, note: "" })).confirmed).toBe(true);
  });
  it("stamps the update time only on the tanks whose level was saved", () => {
    const after = reducer(createMockData(), { type: "saveReadings", shift: "opening", values: { t1: 3 } });
    expect(Date.parse(after.tanks[0].updatedAt!)).not.toBeNaN();
    expect(after.tanks[1].updatedAt).toBeUndefined();
  });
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
