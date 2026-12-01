import { Check, CheckCircle2, ChevronLeft, ChevronRight, Clock, Droplet, Sunrise, Sunset } from "lucide-react";
import { Pill, StatusBadge } from "../components/ui";
import { PROGRAMS } from "../data/mock";
import { tankMetrics, totalCars } from "../domain/calc";
import { go } from "../router";
import { useStore } from "../store";
import type { Shift } from "../types";

export const BAR_COLOR = { ok: "bg-ok", low: "bg-amber-500", critical: "bg-crit" };

export function Home() {
  const { data, s, lang, name } = useStore();
  const today = data.carDays.find((d) => d.date === data.today)!;
  const Chevron = lang === "ar" ? ChevronLeft : ChevronRight;

  const done = (shift: Shift) =>
    data.tanks.every((t) =>
      data.readings.some((r) => r.tankId === t.id && r.date === data.today && r.shift === shift),
    );

  const shiftButton = (shift: Shift) => {
    const isDone = done(shift);
    const Icon = isDone ? CheckCircle2 : shift === "opening" ? Sunrise : Sunset;
    const label = shift === "opening"
      ? isDone ? s.home.openingDone : s.home.logOpening
      : isDone ? s.home.closingDone : s.home.logClosing;
    const style = isDone
      ? "border-2 border-ok bg-okbg text-ok"
      : shift === "opening" ? "bg-crimson text-white" : "bg-ink text-white";
    return (
      <button type="button" onClick={() => go("readings", shift)} className={`btn rounded-2xl py-4 text-lg font-extrabold ${style}`}>
        <Icon className="h-6 w-6" />
        {label}
      </button>
    );
  };

  return (
    <div className="space-y-5 text-lg">
      <div className="grid gap-3 sm:grid-cols-3">
        {shiftButton("opening")}
        {shiftButton("closing")}
        <button type="button" onClick={() => go("refill")} className="btn rounded-2xl border-2 border-crimson bg-surface py-4 text-lg font-extrabold text-crimson">
          <Droplet className="h-6 w-6" />
          {s.home.logRefill}
        </button>
      </div>

      <section className="card p-5">
        <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
          <div>
            <h2 className="text-sm font-bold uppercase tracking-wider text-muted">{s.home.carTitle}</h2>
            <div className="mt-0.5 text-3xl font-black">
              <span className="num">{totalCars(today.cars)}</span>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Pill tone={today.confirmed ? "ok" : "warn"}>
              {today.confirmed ? <Check className="h-3.5 w-3.5" /> : <Clock className="h-3.5 w-3.5" />}
              {today.confirmed ? s.home.confirmed : s.home.pending}
            </Pill>
            <button type="button" onClick={() => go("cars")} className="btn btn-primary">{s.home.confirmEdit}</button>
          </div>
        </div>
        <div className="grid grid-cols-3 gap-2.5 border-t border-line pt-3">
          {PROGRAMS.map((p) => (
            <div key={p.id} className="rounded-xl bg-page p-3">
              <div className="truncate text-xs font-bold text-muted">{name(p)}</div>
              <div className="num mt-0.5 text-xl font-black">{today.cars[p.id]}</div>
            </div>
          ))}
        </div>
      </section>

      <section>
        <h1 className="text-2xl font-black">{s.home.title}</h1>
        <p className="mb-3 text-base text-muted">{s.home.subtitle}</p>
        <div className="space-y-3">
          {data.tanks.map((tank) => {
            const m = tankMetrics(data, tank);
            return (
              <button key={tank.id} type="button" onClick={() => go("detail", tank.id)} className="card flex w-full flex-col gap-3 p-4 text-start transition hover:shadow-md sm:p-5">
                <div className="flex w-full flex-wrap items-center justify-between gap-3">
                  <div className="flex items-center gap-3">
                    <div className={`h-10 w-3 shrink-0 rounded-full ${BAR_COLOR[m.status]}`} />
                    <div>
                      <div className="text-xl font-extrabold">{name(m.chem)}</div>
                      <div className="text-sm font-medium text-muted">
                        {s.stage[m.chem.stage]}
                      </div>
                    </div>
                  </div>
                  <div className="flex items-center gap-3">
                    <StatusBadge status={m.status} />
                    <Chevron className="h-5 w-5 text-muted" />
                  </div>
                </div>
                <div className="h-3.5 w-full overflow-hidden rounded-full bg-page">
                  <div className={`h-full rounded-full ${BAR_COLOR[m.status]}`} style={{ width: `${Math.min(100, m.pct)}%` }} />
                </div>
                <div className="flex w-full items-center justify-between text-base font-bold">
                  <span className="num">{m.pct}%</span>
                  <span>
                    <span className="num">{tank.currentLitres} L</span>{" "}
                    <span className="text-sm font-normal text-muted">
                      {s.home.of} <span className="num">{tank.capacity} L</span>
                    </span>
                  </span>
                </div>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
