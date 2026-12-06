import type { Chemical, Data, ProgramCounts, ProgramId, Shift, Tank } from "../types";
import { syncAlerts } from "./alerts";
import { carsSince, counterCars, expectedLitres, isCounter, MAX_TANK_L, openCycle, round,
  splitCars, sumCars, totalCars, treatedCars } from "./calc";

export type Action =
  | { type: "saveReadings"; shift: Shift; values: Record<string, number> }
  | { type: "refill"; tankId: string; litres: number; cars: ProgramCounts | number; by: string; photo?: string; counter?: ProgramCounts }
  | { type: "setCounterStart"; tankId: string; counter: ProgramCounts }
  | { type: "saveCarDay"; cars: ProgramCounts; note: string; photo?: string }
  | { type: "updateChemical"; id: string; patch: Partial<Pick<Chemical, "leadTime" | "safetyDays" | "dose">> }
  | { type: "toggleProgram"; chemId: string; programId: ProgramId }
  | { type: "updateTank"; id: string; patch: Partial<Pick<Tank, "capacity">> }
  | { type: "ackAlert"; id: string }
  | { type: "resolveAlert"; id: string; note: string }
  | { type: "replace"; data: Data };

function apply(data: Data, action: Action): Data {
  switch (action.type) {
    case "saveReadings": {
      const ids = Object.keys(action.values);
      const fresh = ids.map((tankId) => {
        return { tankId, date: data.today, shift: action.shift, litres: action.values[tankId] };
      });
      const kept = data.readings.filter(
        (r) => !(r.date === data.today && r.shift === action.shift && ids.includes(r.tankId)),
      );
      return {
        ...data,
        readings: [...kept, ...fresh],
        tanks: data.tanks.map((t) => {
          const r = fresh.find((x) => x.tankId === t.id);
          return r ? { ...t, currentLitres: r.litres } : t;
        }),
      };
    }
    case "refill": {
      const tank = data.tanks.find((t) => t.id === action.tankId)!;
      const added = round(Math.min(action.litres, tank.capacity - tank.currentLitres));
      if (!(added > 0)) return data;
      const chem = data.chemicals.find((c) => c.id === tank.chemId)!;
      const open = openCycle(data, tank.id);
      // With a PLC reading at both ends of the cycle, its cars are the difference and the typed counts are ignored.
      if (action.counter !== undefined && !isCounter(action.counter)) return data;
      const fromPlc = open?.counterStart && action.counter ? counterCars(open.counterStart, action.counter) : undefined;
      if (fromPlc === null) return data;
      const cycles = data.cycles.map((c) => {
        if (c !== open) return c;
        // A single total is only asked for when every program uses the chemical.
        const totalOnly = !fromPlc && typeof action.cars === "number";
        const recorded = carsSince(data, c.start);
        const cars = fromPlc ? treatedCars(fromPlc, chem)
          : typeof action.cars === "number"
          ? splitCars(action.cars, totalCars(recorded) ? recorded : sumCars(data.carDays))
          : treatedCars(action.cars, chem);
        return {
          ...c, end: data.today, closingL: tank.currentLitres, cars, totalOnly, expectedL: round(expectedLitres(cars, chem), 2),
          ...(action.counter ? { counterEnd: action.counter } : {}),
        };
      });
      cycles.push({
        id: `cy-${tank.id}-${data.cycles.length + 1}`,
        tankId: tank.id,
        start: data.today,
        openingL: tank.currentLitres,
        refillL: added,
        refilledBy: action.by,
        photo: action.photo,
        ...(action.counter ? { counterStart: action.counter } : {}),
      });
      const level = round(tank.currentLitres + added);
      return {
        ...data,
        cycles,
        tanks: data.tanks.map((t) =>
          t.id === tank.id ? { ...t, currentLitres: level } : t,
        ),
      };
    }
    case "saveCarDay":
      return {
        ...data,
        carDays: data.carDays.map((d) =>
          d.date === data.today ? { ...d, cars: action.cars, note: action.note, photo: action.photo, confirmed: true } : d,
        ),
      };
    case "updateChemical":
      return { ...data, chemicals: data.chemicals.map((c) => (c.id === action.id ? { ...c, ...action.patch } : c)) };
    case "toggleProgram":
      return {
        ...data,
        chemicals: data.chemicals.map((c) =>
          c.id === action.chemId
            ? { ...c, programs: { ...c.programs, [action.programId]: !c.programs[action.programId] } }
            : c,
        ),
      };
    case "updateTank":
      return { ...data, tanks: data.tanks.map((t) => (t.id === action.id ? { ...t, capacity: Math.min(MAX_TANK_L, action.patch.capacity ?? t.capacity) } : t)) };
    case "setCounterStart": {
      // Sets (or corrects) the PLC reading at the refill that started the tank's current cycle.
      if (!isCounter(action.counter)) return data;
      const open = openCycle(data, action.tankId);
      if (!open) return data;
      return { ...data, cycles: data.cycles.map((c) => (c === open ? { ...c, counterStart: action.counter } : c)) };
    }
    case "ackAlert":
      return {
        ...data,
        alerts: data.alerts.map((a) => (a.id === action.id && a.status === "open" ? { ...a, status: "acknowledged" } : a)),
      };
    case "resolveAlert":
      return {
        ...data,
        alerts: data.alerts.map((a) =>
          a.id === action.id ? { ...a, status: "resolved", note: action.note, auto: false } : a,
        ),
      };
    case "replace":
      return action.data;
  }
}

export const reducer = (data: Data, action: Action): Data => syncAlerts(apply(data, action));

/** Moves `today` forward to `date` (never back) and adds that day's empty, unconfirmed car count. */
export function rollDay(data: Data, date: string): Data {
  if (!(date > data.today)) return data;
  const carDays = data.carDays.some((d) => d.date === date)
    ? data.carDays
    : [...data.carDays, { date, cars: { p1: 0, p2: 0, p3: 0 }, confirmed: false, note: "" }];
  return syncAlerts({ ...data, today: date, carDays });
}
