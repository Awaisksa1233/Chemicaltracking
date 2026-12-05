import { ArrowLeft, ArrowRight } from "lucide-react";
import { LineChart } from "../components/LineChart";
import { KBadge, Stat, StatusBadge } from "../components/ui";
import { PROGRAMS } from "../data/mock";
import { closedCycles, cycleStats, formatMl, levelHistory, PROGRAM_IDS, tankMetrics, totalCars, treatedCars } from "../domain/calc";
import { go } from "../router";
import { useStore } from "../store";

export function Detail({ tankId }: { tankId?: string }) {
  const { data, s, lang, name } = useStore();
  const tank = data.tanks.find((t) => t.id === tankId) ?? data.tanks[0];
  const m = tankMetrics(data, tank);
  const history = levelHistory(data, tank);
  const cycles = closedCycles(data, tank.id).reverse();
  const photos = data.cycles
    .filter((c) => c.tankId === tank.id && c.photo)
    .sort((a, b) => b.start.localeCompare(a.start));
  const Back = lang === "ar" ? ArrowRight : ArrowLeft;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-3">
          <button type="button" onClick={() => go("tanks")} className="btn btn-outline">
            <Back className="h-4 w-4" aria-hidden="true" />
            {s.detail.back}
          </button>
          <div>
            <h1 className="text-2xl font-black">{name(m.chem)}</h1>
            <div className="text-sm text-muted">{s.stage[m.chem.stage]} • <span className="num">{tank.capacity} L</span></div>
          </div>
        </div>
        <div className="flex w-full items-center gap-2 sm:w-auto">
          <StatusBadge status={m.status} />
          <select aria-label={s.detail.tank} value={tank.id} onChange={(e) => go("detail", e.target.value)} className="field w-auto flex-1 text-sm">
            {data.tanks.map((t) => (
              <option key={t.id} value={t.id}>{name(data.chemicals.find((c) => c.id === t.chemId)!)}</option>
            ))}
          </select>
        </div>
      </div>

      <div className="card grid grid-cols-2 gap-3 p-3 lg:grid-cols-5">
        <Stat label={s.detail.level}>{tank.currentLitres} L <span className="text-sm text-muted">({m.pct}%)</span></Stat>
        <Stat label={s.detail.carsLeft}>{m.carsLeft?.toLocaleString("en-US") ?? "—"}</Stat>
        <Stat label={s.detail.daysLeft}>{m.daysLeft ?? "—"}</Stat>
        <Stat label={s.detail.reorderBy}>
          <span className={`text-xl ${m.reorderOffset !== null && m.reorderOffset <= 0 ? "text-crit" : ""}`}>
            {m.reorderBy ?? "—"}
          </span>
        </Stat>
        <Stat label={s.detail.burn} className="col-span-2 lg:col-span-1">
          <span className="text-xl">{formatMl(m.burnPerCar, 1)}</span> <span className="text-sm text-muted">{s.detail.perCar}</span>
        </Stat>
      </div>

      <section className="card p-5">
        <div className="mb-3 flex items-center justify-between gap-2">
          <h2 className="text-lg font-extrabold">{s.detail.chart}</h2>
          <span className="rounded-full bg-critbg px-2.5 py-1 text-xs font-bold text-crit">¦ {s.detail.refillMark}</span>
        </div>
        <LineChart
          label={`${s.detail.chart} (L)`}
          labels={history.map((h) => h.date.slice(5))}
          values={history.map((h) => h.litres)}
          marks={history.flatMap((h, i) => (h.refill > 0 ? [i] : []))}
          max={tank.capacity}
        />
      </section>

      {photos.length > 0 && (
        <section className="card p-5">
          <h2 className="mb-3 text-lg font-extrabold">{s.photo.refills}</h2>
          <div className="flex flex-wrap gap-3">
            {photos.map((c) => (
              <figure key={c.id}>
                <img src={c.photo} alt={`${s.photo.alt} ${c.start}`} className="max-h-48 rounded-xl border border-line" />
                <figcaption className="mt-1 text-xs font-bold text-muted">
                  <span className="num">{c.start}</span> • {c.refilledBy}
                </figcaption>
              </figure>
            ))}
          </div>
        </section>
      )}

      <section className="card overflow-x-auto p-5">
        <h2 className="mb-3 text-lg font-extrabold">{s.detail.history}</h2>
        {!cycles.length ? (
          <p className="text-muted">{s.detail.noCycles}</p>
        ) : (
          <table className="stack w-full border-collapse lg:min-w-[600px]">
            <thead>
              <tr>
                {[s.detail.range, s.detail.mix, s.detail.used, s.detail.lPerCar, s.detail.k, s.detail.days].map((h) => (
                  <th key={h} className="th">{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {cycles.map((cycle) => {
                const st = cycleStats(cycle);
                const treated = treatedCars(st.cars, m.chem);
                const treatedTotal = totalCars(treated);
                return (
                  <tr key={cycle.id} className="border-t border-line">
                    <td data-label={s.detail.range} className="td num font-bold">{cycle.start} → {cycle.end}</td>
                    <td data-label={s.detail.mix} className="td">
                      <div>
                      {cycle.totalOnly ? (
                        <div className="num font-bold">{treatedTotal}</div>
                      ) : (
                        <>
                          <div className="mb-1 flex h-2.5 w-36 overflow-hidden rounded-full bg-page">
                            {PROGRAMS.map((p) => (
                              <div key={p.id} title={name(p)} style={{ flexGrow: treated[p.id], backgroundColor: p.color }} />
                            ))}
                          </div>
                          <div className="num text-xs text-muted">{PROGRAM_IDS.map((p) => (m.chem.programs[p] ? treated[p] : "—")).join(" / ")}</div>
                        </>
                      )}
                      </div>
                    </td>
                    <td data-label={s.detail.used} className="td num font-bold">{formatMl(st.usedL)} mL</td>
                    <td data-label={s.detail.lPerCar} className="td num font-bold">{treatedTotal ? formatMl(st.usedL / treatedTotal, 1) : "—"}</td>
                    <td data-label={s.detail.k} className="td"><KBadge k={st.k} /></td>
                    <td data-label={s.detail.days} className="td num font-bold">{st.days}</td>
                  </tr>
                );
              })}
            </tbody>
          </table>
        )}
      </section>
    </div>
  );
}
