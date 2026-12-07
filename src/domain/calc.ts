import type { CarDay, Chemical, Cycle, Data, ProgramCounts, Tank } from "../types";

export const PROGRAM_IDS = ["p1", "p2", "p3"] as const;

/** No tank on site holds more than this. */
export const MAX_TANK_L = 25;

export const round = (n: number, dp = 1) => Math.round(n * 10 ** dp) / 10 ** dp;

/**
 * Calibration of the 25 L jerrycan, height measured from the floor to the liquid surface.
 * The base tapers (8 cm per 5 L up to 16 cm); above it the wall is straight (15.5 cm per 10 L).
 */
export function cmToLitres(cm: number): number {
  if (!(cm > 0)) return 0;
  return round(cm <= 16 ? cm * (5 / 8) : 10 + (cm - 16) * (10 / 15.5), 2);
}

export function litresToCm(litres: number): number {
  if (!(litres > 0)) return 0;
  return round(litres <= 10 ? litres * (8 / 5) : 16 + (litres - 10) * (15.5 / 10), 2);
}

export function addDays(date: string, days: number): string {
  const d = new Date(date + "T12:00:00Z");
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

export const daysBetween = (from: string, to: string) =>
  Math.round((Date.parse(to + "T12:00:00Z") - Date.parse(from + "T12:00:00Z")) / 86_400_000);

/** Consumption is stored in litres and reported in millilitres. */
export const formatMl = (litres: number, dp = 0) =>
  (litres * 1000).toLocaleString("en-US", { minimumFractionDigits: dp, maximumFractionDigits: dp });

export const totalCars = (c: ProgramCounts) => c.p1 + c.p2 + c.p3;

export function sumCars(days: CarDay[]): ProgramCounts {
  return days.reduce<ProgramCounts>(
    (acc, d) => ({ p1: acc.p1 + d.cars.p1, p2: acc.p2 + d.cars.p2, p3: acc.p3 + d.cars.p3 }),
    { p1: 0, p2: 0, p3: 0 },
  );
}

export function expectedLitres(cars: ProgramCounts, chem: Chemical): number {
  return PROGRAM_IDS.reduce((sum, p) => sum + (chem.programs[p] ? cars[p] * chem.dose : 0), 0);
}

/** Cars that count towards a cycle from `start`; today only counts once confirmed. */
export function carsSince(data: Data, start: string): ProgramCounts {
  return sumCars(data.carDays.filter((d) => d.date >= start && (d.date < data.today || d.confirmed)));
}

/** Only the cars whose program uses the chemical; the rest count as zero. */
export function treatedCars(cars: ProgramCounts, chem: Chemical): ProgramCounts {
  return {
    p1: chem.programs.p1 ? cars.p1 : 0,
    p2: chem.programs.p2 ? cars.p2 : 0,
    p3: chem.programs.p3 ? cars.p3 : 0,
  };
}

/** Estimate a per-program split of `total` in the proportion of `mix`. The parts add up to `total`. */
export function splitCars(total: number, mix: ProgramCounts): ProgramCounts {
  const sum = totalCars(mix);
  const share = (p: keyof ProgramCounts) => (sum > 0 ? mix[p] / sum : 1 / 3);
  const p1 = Math.round(total * share("p1"));
  const p2 = Math.min(total - p1, Math.round(total * share("p2")));
  return { p1, p2, p3: total - p1 - p2 };
}

export type KBand = "good" | "warn" | "bad";

export function kBand(k: number): KBand {
  const v = round(k, 2);
  if (v >= 0.9 && v <= 1.1) return "good";
  if (v >= 0.85 && v <= 1.15) return "warn";
  return "bad";
}

/** Below this expected volume a k value is noise (e.g. two refills on one day). */
const MIN_EXPECTED_L = 0.5;

/**
 * Used = litres added at the refill that ended the cycle. Cycles closed before that was recorded
 * keep Opening + Refills − Closing. Meaningful for closed cycles only.
 */
export function cycleStats(cycle: Cycle) {
  const cars = cycle.cars ?? { p1: 0, p2: 0, p3: 0 };
  const usedL = cycle.usedL ?? round(cycle.openingL + cycle.refillL - (cycle.closingL ?? 0));
  const total = totalCars(cars);
  const expectedL = cycle.expectedL ?? 0;
  return {
    cars,
    total,
    usedL,
    expectedL,
    k: expectedL >= MIN_EXPECTED_L ? usedL / expectedL : null,
    lPerCar: total > 0 ? usedL / total : null,
    days: cycle.end ? daysBetween(cycle.start, cycle.end) : 0,
  };
}

export const closedCycles = (data: Data, tankId: string) =>
  data.cycles.filter((c) => c.tankId === tankId && c.end).sort((a, b) => a.start.localeCompare(b.start));

export const openCycle = (data: Data, tankId: string) => data.cycles.find((c) => c.tankId === tankId && !c.end);

/** Weighted k of the last three cycles, newest weighted highest. */
export function weightedK(cycles: Cycle[]): number {
  const ks = cycles
    .map((c) => cycleStats(c).k)
    .filter((k): k is number => k !== null)
    .slice(-3);
  if (!ks.length) return 1;
  const weights = [0.2, 0.3, 0.5].slice(3 - ks.length);
  return ks.reduce((s, k, i) => s + k * weights[i], 0) / weights.reduce((s, w) => s + w, 0);
}

/** Average cars per day for the same weekday, falling back to the overall average. */
function forecastCars(data: Data, date: string): number {
  const weekday = (s: string) => new Date(s + "T12:00:00Z").getUTCDay();
  const past = data.carDays.filter((d) => d.date < data.today);
  const same = past.filter((d) => weekday(d.date) === weekday(date));
  const pool = same.length ? same : past;
  return pool.length ? totalCars(sumCars(pool)) / pool.length : 0;
}

export type TankStatus = "ok" | "low" | "critical";

export function tankMetrics(data: Data, tank: Tank) {
  const chem = data.chemicals.find((c) => c.id === tank.chemId)!;
  const pct = tank.capacity > 0 ? Math.round((tank.currentLitres / tank.capacity) * 100) : 0;
  const k = weightedK(closedCycles(data, tank.id));

  // Burn rate = weighted k × expected litres per car at the last 7 days' program mix.
  const mix = sumCars(data.carDays.filter((d) => d.date >= addDays(data.today, -7) && d.date < data.today));
  const mixTotal = totalCars(mix);
  const burnPerCar = mixTotal > 0 ? (expectedLitres(mix, chem) / mixTotal) * k : 0;

  const carsLeft = burnPerCar > 0 ? Math.floor(tank.currentLitres / burnPerCar) : null;
  let daysLeft: number | null = null;
  if (carsLeft !== null) {
    let remaining = carsLeft;
    let days = 0;
    while (days < 365) {
      const cars = forecastCars(data, addDays(data.today, days));
      if (cars <= 0) {
        days = 365;
        break;
      }
      if (remaining < cars) {
        days += remaining / cars;
        break;
      }
      remaining -= cars;
      days++;
    }
    daysLeft = round(Math.min(days, 365));
  }

  const reorderOffset = daysLeft === null ? null : Math.floor(daysLeft) - chem.leadTime - chem.safetyDays;
  const reorderBy = reorderOffset === null ? null : addDays(data.today, reorderOffset);

  const status: TankStatus =
    pct < 15 || (daysLeft !== null && daysLeft < chem.leadTime) ? "critical" : pct < 30 ? "low" : "ok";

  return { chem, pct, k, burnPerCar, carsLeft, daysLeft, reorderOffset, reorderBy, status };
}

/** Date of the newest reading or refill, for tanks that have no `updatedAt` time. */
export function lastLevelDate(data: Data, tankId: string): string | null {
  const dates = [
    ...data.readings.filter((r) => r.tankId === tankId).map((r) => r.date),
    ...data.cycles.filter((c) => c.tankId === tankId).map((c) => c.start),
  ].sort();
  return dates[dates.length - 1] ?? null;
}

/** Day-by-day level since the open cycle started, from its refill and saved readings. */
export function levelHistory(data: Data, tank: Tank) {
  const cycle = openCycle(data, tank.id);
  const from = cycle?.start ?? addDays(data.today, -7);
  const byDate = new Map<string, { litres: number; refill: number }>();
  if (cycle) byDate.set(cycle.start, { litres: cycle.openingL + cycle.refillL, refill: cycle.refillL });
  data.readings
    .filter((r) => r.tankId === tank.id && r.date > from)
    .sort((a, b) => a.date.localeCompare(b.date) || (a.shift === "opening" ? -1 : 1))
    .forEach((r) => byDate.set(r.date, { litres: r.litres, refill: 0 }));
  byDate.set(data.today, { litres: tank.currentLitres, refill: byDate.get(data.today)?.refill ?? 0 });
  return [...byDate.entries()].sort((a, b) => a[0].localeCompare(b[0])).map(([date, v]) => ({ date, ...v }));
}
