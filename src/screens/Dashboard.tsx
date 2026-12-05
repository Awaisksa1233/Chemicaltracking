import { Info } from "lucide-react";
import { useState } from "react";
import { PageHeader, Segmented, SeverityBadge, StatusBadge } from "../components/ui";
import { PROGRAMS } from "../data/mock";
import { addDays, formatMl, sumCars, tankMetrics } from "../domain/calc";
import { go } from "../router";
import { alertText, useStore } from "../store";

const PERIODS = { today: 1, d7: 7, d30: 30 } as const;
type Period = keyof typeof PERIODS;

export function Dashboard() {
  const { data, s, name } = useStore();
  const [period, setPeriod] = useState<Period>("today");
  const [showFormula, setShowFormula] = useState(false);

  const sorted = data.tanks
    .map((tank) => ({ tank, m: tankMetrics(data, tank) }))
    .sort((a, b) => (a.m.daysLeft ?? Infinity) - (b.m.daysLeft ?? Infinity));
  const rank = { high: 0, medium: 1, low: 2 };
  const open = data.alerts.filter((a) => a.status === "open").sort((a, b) => rank[a.severity] - rank[b.severity]);
  const chemOf = (tankId: string) => data.chemicals.find((c) => c.id === data.tanks.find((t) => t.id === tankId)!.chemId)!;

  const from = addDays(data.today, 1 - PERIODS[period]);
  const periodCars = sumCars(data.carDays.filter((d) => d.date >= from && d.date <= data.today));

  return (
    <div className="space-y-5">
      <PageHeader as="h2" title={s.dashboard.title} subtitle={s.dashboard.subtitle}>
        <button type="button" aria-expanded={showFormula} onClick={() => setShowFormula(!showFormula)} className="btn btn-outline">
          <Info className="h-4 w-4" aria-hidden="true" />
          {s.dashboard.formulaToggle}
        </button>
      </PageHeader>

      {showFormula && <div className="rounded-xl bg-infobg p-4 text-sm font-medium text-info">{s.dashboard.formula}</div>}

      <div className="grid gap-5 lg:grid-cols-3">
        <section className="card min-w-0 overflow-x-auto p-5 lg:col-span-2">
          <h2 className="mb-3 text-lg font-extrabold">{s.dashboard.urgency}</h2>
          <table className="stack w-full border-collapse lg:min-w-[500px]">
            <thead>
              <tr>
                {[s.dashboard.tank, s.dashboard.level, s.dashboard.daysLeft, s.dashboard.reorderBy, s.dashboard.status].map((h) => (
                  <th key={h} className="th">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {sorted.map(({ tank, m }) => (
                <tr key={tank.id} className="border-t border-line hover:bg-page">
                  <td data-label={s.dashboard.tank} className="td font-bold">
                    <button type="button" onClick={() => go("detail", tank.id)} aria-label={`${s.dashboard.tank}: ${name(m.chem)}`} className="text-start underline-offset-2 hover:underline">{name(m.chem)}</button>
                  </td>
                  <td data-label={s.dashboard.level} className="td num font-bold">{m.pct}% ({tank.currentLitres} L)</td>
                  <td data-label={s.dashboard.daysLeft} className="td num font-black">{m.daysLeft ?? "—"}</td>
                  <td data-label={s.dashboard.reorderBy} className={`td num font-bold ${m.reorderOffset !== null && m.reorderOffset <= 0 ? "text-crit" : ""}`}>
                    {m.reorderBy ?? "—"}
                  </td>
                  <td data-label={s.dashboard.status} className="td"><StatusBadge status={m.status} /></td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        <section className="card flex flex-col justify-between gap-3 p-5">
          <div>
            <div className="mb-3 flex items-center justify-between">
              <h2 className="text-lg font-extrabold">{s.dashboard.openAlerts}</h2>
              <span className="num rounded-full bg-crimson px-2.5 py-0.5 text-xs font-black text-white">{open.length}</span>
            </div>
            {!open.length && <p className="text-sm text-muted">{s.dashboard.noAlerts}</p>}
            <div className="space-y-2.5">
              {open.slice(0, 4).map((alert) => (
                <div key={alert.id} className="rounded-xl border border-line bg-page p-3">
                  <div className="mb-1 flex items-center justify-between gap-2">
                    <SeverityBadge severity={alert.severity} />
                    <span className="num text-xs text-muted">{alert.date}</span>
                  </div>
                  <div className="text-sm font-bold">{name(chemOf(alert.tankId))}</div>
                  <div className="text-xs text-muted">{alertText(alert, s)}</div>
                </div>
              ))}
            </div>
          </div>
          <button type="button" onClick={() => go("alerts")} className="btn w-full bg-ink text-white">{s.dashboard.allAlerts}</button>
        </section>
      </div>

      <section className="card overflow-x-auto p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-lg font-extrabold">{s.dashboard.breakdown}</h2>
          <Segmented
            value={period}
            onChange={setPeriod}
            options={(Object.keys(PERIODS) as Period[]).map((p) => ({ value: p, label: s.dashboard[p] }))}
          />
        </div>
        <table className="stack w-full border-collapse lg:min-w-[750px]">
          <thead>
            <tr>
              <th className="th">{s.dashboard.program}</th>
              <th className="th">{s.dashboard.cars}</th>
              {data.chemicals.map((c) => <th key={c.id} className="th">{name(c)} (mL)</th>)}
            </tr>
          </thead>
          <tbody>
            {PROGRAMS.map((p) => (
              <tr key={p.id} className="border-t border-line">
                <td data-label={s.dashboard.program} className="td font-bold">{name(p)}</td>
                <td data-label={s.dashboard.cars} className="td num font-black">{periodCars[p.id].toLocaleString("en-US")}</td>
                {data.chemicals.map((c) => (
                  <td data-label={`${name(c)} (mL)`} key={c.id} className="td num">{c.programs[p.id] ? formatMl(periodCars[p.id] * c.dose) : "—"}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </section>
    </div>
  );
}
