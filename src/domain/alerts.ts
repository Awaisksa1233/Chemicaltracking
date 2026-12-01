import type { Alert, Data, Severity, Shift } from "../types";
import {
  addDays, closedCycles, cycleStats, expectedLitres, kBand, openCycle, round, sumCars, tankMetrics,
} from "./calc";

type Condition = Pick<Alert, "id" | "type" | "tankId" | "severity" | "value" | "shift" | "date">;

/** Every alert condition that is true for the data right now. Ids are stable per occurrence. */
export function currentConditions(data: Data): Condition[] {
  const out: Condition[] = [];
  for (const tank of data.tanks) {
    const m = tankMetrics(data, tank);
    const cycle = openCycle(data, tank.id);
    const key = cycle?.id ?? "none";
    const add = (type: Alert["type"], severity: Severity, extra: Partial<Condition> = {}, suffix = key) =>
      out.push({ id: `${type}:${tank.id}:${suffix}`, type, tankId: tank.id, severity, date: data.today, ...extra });

    if (m.pct < 15) add("critical", "high");
    else if (m.pct < 30) add("low", "low");

    if (m.reorderOffset !== null && m.reorderOffset <= 0) add("reorder", "high");

    const last = closedCycles(data, tank.id).at(-1);
    const k = last ? cycleStats(last).k : null;
    if (last && k !== null && kBand(k) === "bad") add("kDrift", "medium", { value: round(k, 2) }, last.id);

    if (cycle) {
      const used = cycle.openingL + cycle.refillL - tank.currentLitres;
      // Include today's unconfirmed cars: today's readings already reflect washing them.
      const expected = expectedLitres(sumCars(data.carDays.filter((d) => d.date >= cycle.start)), m.chem);
      if (expected >= 2 && used > expected * 1.2) {
        add("loss", "medium", { value: Math.round((used / expected - 1) * 100) });
      }
    }

    const yesterday = addDays(data.today, -1);
    for (const shift of ["opening", "closing"] as Shift[]) {
      const found = data.readings.some((r) => r.tankId === tank.id && r.date === yesterday && r.shift === shift);
      if (!found) add("missed", "medium", { shift, date: yesterday }, `${yesterday}:${shift}`);
    }
  }
  return out;
}

/**
 * Merge live conditions into the stored alert log: new ones open, cleared ones
 * auto-resolve, and anything a person acknowledged or resolved keeps that state.
 */
export function syncAlerts(data: Data): Data {
  const live = new Map(currentConditions(data).map((c) => [c.id, c]));
  const alerts: Alert[] = data.alerts.map((alert) => {
    const cond = live.get(alert.id);
    live.delete(alert.id);
    if (cond) {
      const reopened = alert.status === "resolved" && alert.auto;
      return {
        ...alert,
        value: cond.value,
        ...(reopened ? { status: "open" as const, auto: false, note: "" } : {}),
      };
    }
    return alert.status === "resolved" ? alert : { ...alert, status: "resolved", auto: true };
  });
  const fresh: Alert[] = [...live.values()].map((c) => ({ ...c, status: "open", note: "" }));
  return { ...data, alerts: [...fresh, ...alerts] };
}
