/**
 * Mock data for one site. History is generated (deterministically) from daily car
 * counts, doses and k factors, so cycles, readings and levels agree with each other.
 */
import { syncAlerts } from "../domain/alerts";
import { addDays, expectedLitres, round, sumCars } from "../domain/calc";
import type { CarDay, Chemical, Cycle, Data, Program, Reading, StageId, Tank } from "../types";

export const TODAY = "2026-12-01";

export const PROGRAMS: Program[] = [
  { id: "p1", nameEn: "Fresh", nameAr: "فريش", color: "#3B82F6" },
  { id: "p2", nameEn: "Shiny", nameAr: "شايني", color: "#F59E0B" },
  { id: "p3", nameEn: "Nano", nameAr: "نانو", color: "#C91E2F" },
];

const chem = (
  id: string, nameEn: string, nameAr: string, stage: StageId,
  leadTime: number, safetyDays: number, dose: number, programs: [boolean, boolean, boolean],
): Chemical => ({
  id, nameEn, nameAr, stage, leadTime, safetyDays, dose,
  programs: { p1: programs[0], p2: programs[1], p3: programs[2] },
});

// Program assignments are the site's own. Stages, doses and lead times are still placeholders.
const CHEMICALS: Chemical[] = [
  chem("c1", "Red Fox", "ريد فوكس", "pre-soak", 5, 3, 0.008, [true, true, true]),
  chem("c2", "Active Foam", "أكتيف فوم", "foam", 4, 3, 0.01, [false, true, true]),
  chem("c3", "Car Shampoo", "شامبو السيارات", "wash", 4, 2, 0.006, [true, true, true]),
  chem("c4", "Microwax", "مايكرو واكس", "wax", 7, 4, 0.007, [false, true, true]),
  chem("c5", "Drywax", "دراي واكس", "drying", 6, 3, 0.009, [true, false, false]),
  chem("c6", "Doublebond", "دبل بوند", "protection", 5, 2, 0.005, [true, true, true]),
];

interface Seed {
  id: string;
  chemId: string;
  capacity: number;
  current: number;
  /** Days since the last refill. */
  openDays: number;
  /** [length in days, k] of the closed cycles, oldest first. */
  closed: [number, number][];
}

const SEEDS: Seed[] = [
  { id: "t1", chemId: "c1", capacity: 25, current: 3.2, openDays: 8, closed: [[8, 1.08], [8, 1.06], [8, 1.11]] },
  { id: "t2", chemId: "c2", capacity: 25, current: 17.8, openDays: 3, closed: [[11, 1.04], [10, 1.02], [7, 1.01]] },
  { id: "t3", chemId: "c3", capacity: 25, current: 18.8, openDays: 3, closed: [[11, 1.01], [10, 0.99], [9, 1.0]] },
  { id: "t4", chemId: "c4", capacity: 25, current: 5.5, openDays: 12, closed: [[14, 1.07], [12, 1.12], [8, 1.19]] },
  { id: "t5", chemId: "c5", capacity: 25, current: 15.2, openDays: 7, closed: [[12, 1.0], [10, 0.98], [6, 1.02]] },
  { id: "t6", chemId: "c6", capacity: 25, current: 5, openDays: 10, closed: [[12, 1.05], [11, 0.97], [9, 1.01]] },
];

// Sunday..Saturday traffic multiplier (the weekend is Friday/Saturday).
const WEEKDAY = [0.95, 0.93, 1.0, 1.02, 1.18, 1.3, 1.12];

function carHistory(): CarDay[] {
  const days: CarDay[] = [];
  for (let i = 60; i >= 1; i--) {
    const date = addDays(TODAY, -i);
    const f = WEEKDAY[new Date(date + "T12:00:00Z").getUTCDay()] * (1 + (((i * 37) % 11) - 5) / 100);
    const cars = { p1: Math.round(110 * f), p2: Math.round(82 * f), p3: Math.round(47 * f) };
    days.push({ date, cars, confirmed: true, note: "" });
  }
  days.push({ date: TODAY, cars: { p1: 112, p2: 84, p3: 48 }, confirmed: false, note: "" });
  return days;
}

export function createMockData(): Data {
  const carDays = carHistory();
  const between = (from: string, to: string) => carDays.filter((d) => d.date >= from && d.date < to);

  const tanks: Tank[] = [];
  const cycles: Cycle[] = [];
  const readings: Reading[] = [];

  for (const s of SEEDS) {
    const c = CHEMICALS.find((x) => x.id === s.chemId)!;
    tanks.push({
      id: s.id, chemId: s.chemId, capacity: s.capacity, currentLitres: s.current,
    });

    // Open cycle: walk back from today's level to the level right after the refill.
    const openStart = addDays(TODAY, -s.openDays);
    let level = s.current;
    const levels: { date: string; opening: number; closing: number }[] = [];
    for (let date = addDays(TODAY, -1); date >= openStart; date = addDays(date, -1)) {
      const closing = level;
      level = Math.min(s.capacity, level + expectedLitres(sumCars(between(date, addDays(date, 1))), c) * 1.04);
      levels.push({ date, opening: level, closing });
    }
    // Usage of each closed cycle, oldest first. It is what the next refill put back.
    let from = openStart;
    const history = [...s.closed].reverse().map(([days, k]) => {
      const end = from;
      from = addDays(end, -days);
      const cars = sumCars(between(from, end));
      const expectedL = round(expectedLitres(cars, c), 2);
      return { start: from, end, cars, expectedL, usedL: round(expectedL * k) };
    }).reverse();

    const lastUsed = history[history.length - 1].usedL;
    const before = round(level - lastUsed);
    cycles.push({
      id: `cy-${s.id}-open`, tankId: s.id, start: openStart,
      openingL: before, refillL: lastUsed, refilledBy: "Khalid",
    });

    // The last two weeks of opening/closing readings.
    for (const { date, opening, closing } of levels) {
      if (date < addDays(TODAY, -14)) continue;
      for (const [shift, l] of [["opening", opening], ["closing", closing]] as const) {
        const litres = round(l);
        readings.push({ tankId: s.id, date, shift, litres });
      }
    }

    const low = round(s.capacity * 0.1);
    history.forEach((cycle, i) => {
      cycles.push({
        id: `cy-${s.id}-${i + 1}`, tankId: s.id, ...cycle, openingL: low,
        refillL: history[i - 1]?.usedL ?? cycle.usedL,
        closingL: i === history.length - 1 ? before : low, refilledBy: "Khalid",
      });
    });
  }

  return syncAlerts({
    today: TODAY,
    chemicals: CHEMICALS,
    tanks,
    cycles,
    readings,
    carDays,
    alerts: [
      {
        id: "missed:t5:2026-11-29:closing", type: "missed", tankId: "t5", severity: "medium",
        shift: "closing", status: "resolved", date: "2026-11-29", note: "Logged late by morning shift lead",
      },
    ],
  });
}
