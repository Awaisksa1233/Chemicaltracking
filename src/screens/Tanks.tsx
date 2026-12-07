import { Bell, Check, CheckCircle2, Clock, Droplet, ListTodo, Settings, Sunrise, Sunset } from "lucide-react";
import { Pill, StatusBadge } from "../components/ui";
import { PROGRAMS } from "../data/mock";
import { useOps } from "../data/ops";
import { isOverdue, siteTime, type Task } from "../domain/ops";
import { lastLevelDate, tankMetrics, totalCars } from "../domain/calc";
import { canDo, isFull } from "../domain/permissions";
import { go } from "../router";
import { useStore } from "../store";
import type { Shift } from "../types";

export const BAR_COLOR = { ok: "bg-ok", low: "bg-amber-500", critical: "bg-crit" };

export function Tanks() {
  const { data, s, name, synced, role } = useStore();
  const openAlerts = data.alerts.filter((a) => a.status === "open").length;
  const today = data.carDays.find((d) => d.date === data.today)!;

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
        <Icon className="h-6 w-6" aria-hidden="true" />
        {label}
      </button>
    );
  };

  return (
    <div className="space-y-5 text-lg">
      <div className="flex flex-wrap justify-end gap-2">
        <button type="button" onClick={() => go("alerts")} className="btn btn-outline">
          <Bell className="h-4 w-4" aria-hidden="true" />
          {s.nav.alerts} <span className="num">({openAlerts})</span>
        </button>
        {isFull(role) && (
          <button type="button" onClick={() => go("setup")} className="btn btn-outline">
            <Settings className="h-4 w-4" aria-hidden="true" />
            {s.nav.setup}
          </button>
        )}
      </div>

      <div className="grid gap-3 sm:grid-cols-3">
        {shiftButton("opening")}
        {shiftButton("closing")}
        {canDo(role, "refill") && (
          <button type="button" onClick={() => go("refill")} className="btn rounded-2xl border-2 border-crimson bg-surface py-4 text-lg font-extrabold text-crimson">
            <Droplet className="h-6 w-6" aria-hidden="true" />
            {s.home.logRefill}
          </button>
        )}
      </div>

      {synced && <MyTasks />}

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
              {today.confirmed ? <Check className="h-3.5 w-3.5" aria-hidden="true" /> : <Clock className="h-3.5 w-3.5" aria-hidden="true" />}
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
        <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
          {data.tanks.map((tank) => {
            const m = tankMetrics(data, tank);
            const updated = tank.updatedAt ? siteTime(tank.updatedAt) : lastLevelDate(data, tank.id);
            return (
              <button key={tank.id} type="button" onClick={() => go("detail", tank.id)} className="card flex w-full flex-col items-center justify-start gap-2 p-3 text-center transition hover:shadow-md sm:p-5">
                <div>
                  <div className="text-lg font-extrabold leading-tight sm:text-xl">{name(m.chem)}</div>
                  <div className="text-sm font-medium text-muted">{s.stage[m.chem.stage]}</div>
                </div>
                <StatusBadge status={m.status} />
                <TankGauge pct={m.pct} color={BAR_COLOR[m.status]} />
                <div className="num text-2xl font-black">{m.pct}%</div>
                <div className="text-base font-bold">
                  <span className="num">{tank.currentLitres} L</span>{" "}
                  <span className="text-sm font-normal text-muted">
                    {s.home.of} <span className="num">{tank.capacity} L</span>
                  </span>
                </div>
                {updated && (
                  <div className="mt-auto w-full border-t border-line pt-2 text-xs text-muted">
                    {s.home.updated}: <span className="num whitespace-nowrap">{updated}</span>
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}

/** A drum filled to `pct`, with quarter marks. Decorative: the numbers beside it say the same. */
function TankGauge({ pct, color }: { pct: number; color: string }) {
  return (
    <div className="flex flex-col items-center" aria-hidden="true">
      <div className="h-2.5 w-10 rounded-t-md border-2 border-b-0 border-muted bg-surface" />
      <div className="relative h-36 w-24 overflow-hidden rounded-2xl border-2 border-muted bg-page sm:h-40 sm:w-28">
        <div className={`absolute inset-x-0 bottom-0 ${color}`} style={{ height: `${Math.max(0, Math.min(100, pct))}%` }}>
          <div className="h-1.5 w-full bg-white/30" />
        </div>
        {[25, 50, 75].map((mark) => (
          <div key={mark} className="absolute end-0 w-4 border-t-2 border-muted" style={{ bottom: `${mark}%` }} />
        ))}
      </div>
    </div>
  );
}

/** Open tasks assigned to the signed-in person, with how many are overdue. */
function MyTasks() {
  const { s, user } = useStore();
  const { data } = useOps<{ today: string; tasks: Task[] }>("/api/ops/tasks");
  if (!data) return null;
  const mine = data.tasks.filter((t) => t.status !== "done" && t.assigneeId === user?.id);
  const late = mine.filter((t) => isOverdue(t, data.today)).length;
  return (
    <button type="button" onClick={() => go("tasks")} className="card flex w-full flex-wrap items-center justify-between gap-3 p-5 text-start transition hover:shadow-md">
      <div className="flex items-center gap-3">
        <ListTodo className="h-6 w-6 text-crimson" aria-hidden="true" />
        <div>
          <h2 className="text-sm font-bold uppercase tracking-wider text-muted">{s.ops.tasks.title}</h2>
          <div className="text-2xl font-black"><span className="num">{mine.length}</span> <span className="text-base font-bold text-muted">{s.ops.tasks.mine}</span></div>
        </div>
      </div>
      {late > 0 && <Pill tone="crit">{s.ops.tasks.overdueTag}: <span className="num">{late}</span></Pill>}
    </button>
  );
}
