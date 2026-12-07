import { describe, expect, it } from "vitest";
import { createMockData } from "../data/mock";
import { carsSince, closedCycles, cmToLitres, cycleStats, kBand, litresToCm, openCycle, tankMetrics } from "./calc";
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
    const after = reducer(before, { type: "refill", tankId: "t1", litres: 17, cars, by: "Test" });
    expect(closedCycles(after, "t1")).toHaveLength(closedCycles(before, "t1").length + 1);
    expect(after.tanks[0].currentLitres).toBe(20.2);
    expect(openCycle(after, "t1")).toMatchObject({ openingL: 3.2, refillL: 17 });
    expect(kBand(cycleStats(closedCycles(after, "t1").at(-1)!).k!)).toBe("good");
    expect(after.alerts.find((a) => a.type === "critical" && a.tankId === "t1")).toMatchObject({
      status: "resolved",
      auto: true,
    });
  });
  it("takes usage from the refill, whatever the readings said", () => {
    const refill = { type: "refill", tankId: "t1", litres: 12, cars: 100, by: "Test" } as const;
    const read = reducer(createMockData(), { type: "saveReadings", shift: "closing", values: { t1: 20 } });
    for (const data of [createMockData(), read]) {
      expect(cycleStats(closedCycles(reducer(data, refill), "t1").at(-1)!).usedL).toBe(12);
    }
  });
  it("leaves the usage of cycles recorded before this rule as it was", () => {
    const cycle = { id: "old", tankId: "t1", start: "2026-11-01", end: "2026-11-09", openingL: 2.5, refillL: 20, closingL: 4, refilledBy: "Test" };
    expect(cycleStats(cycle).usedL).toBe(18.5);
  });
  it("keeps a refill larger than the estimated room and corrects the estimate", () => {
    const after = reducer(createMockData(), { type: "refill", tankId: "t2", litres: 20, cars: { p1: 0, p2: 100, p3: 50 }, by: "Test" });
    expect(openCycle(after, "t2")).toMatchObject({ openingL: 5, refillL: 20 });
    expect(after.tanks[1].currentLitres).toBe(25);
  });
  it("stores the measured height with a reading taken in cm", () => {
    const after = reducer(createMockData(), { type: "saveReadings", shift: "opening", values: { t1: 5, t2: 7 }, cm: { t1: 8 } });
    const today = after.readings.filter((r) => r.date === after.today);
    expect(today[0]).toMatchObject({ litres: 5, cm: 8 });
    expect(today[1]).not.toHaveProperty("cm");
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

describe("jerrycan height", () => {
  it("converts cm to litres as the calibration guide does", () => {
    const table = [[0, 0], [2, 1.25], [8, 5], [16, 10], [18, 11.29], [22, 13.87], [23.75, 15], [26, 16.45], [31.5, 20], [34, 21.61], [38, 24.19], [39.25, 25]];
    for (const [cm, litres] of table) expect(cmToLitres(cm)).toBe(litres);
    expect(cmToLitres(-3)).toBe(0);
    for (const litres of [0, 3.2, 10, 17.8, 25]) expect(cmToLitres(litresToCm(litres))).toBeCloseTo(litres, 1);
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
