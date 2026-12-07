import { AlertTriangle, Beaker, CheckCircle2, ClipboardCheck, ClipboardList, ListTodo, Package, Wrench, type LucideIcon } from "lucide-react";
import { useEffect, useState } from "react";
import { Pill } from "../components/ui";
import { useOps } from "../data/ops";
import { isOverdue, type Task } from "../domain/ops";
import { tankMetrics } from "../domain/calc";
import { go, type Screen } from "../router";
import { useStore } from "../store";

const MODULES: { id: Screen; key: "tasks" | "checklists" | "inspections" | "issues" | "supplies" | "chem"; Icon: LucideIcon }[] = [
  { id: "tasks", key: "tasks", Icon: ListTodo },
  { id: "checklists", key: "checklists", Icon: ClipboardCheck },
  { id: "inspections", key: "inspections", Icon: ClipboardList },
  { id: "issues", key: "issues", Icon: Wrench },
  { id: "supplies", key: "supplies", Icon: Package },
  { id: "tanks", key: "chem", Icon: Beaker },
];

/** The landing page: a greeting, what needs attention, and a door to each part of the app. */
export function Home() {
  const { data, s, user, role, synced } = useStore();
  const hour = new Date().getHours();
  const hello = hour < 12 ? s.hub.morning : hour < 18 ? s.hub.afternoon : s.hub.evening;
  const first = user ? user.name.split(/\s+/)[0] : s.roles[role];

  const today = data.carDays.find((d) => d.date === data.today);
  const openAlerts = data.alerts.filter((a) => a.status === "open").length;
  const lowTanks = data.tanks.filter((t) => tankMetrics(data, t).status !== "ok").length;
  const missing = (["opening", "closing"] as const).reduce(
    (n, shift) => n + (data.tanks.every((t) => data.readings.some((r) => r.tankId === t.id && r.date === data.today && r.shift === shift)) ? 0 : 1),
    0,
  );

  const [taskCount, setTaskCount] = useState({ mine: 0, late: 0 });

  const items: { text: string; n?: number; tone: "crit" | "warn"; to: Screen; param?: string }[] = [];
  if (taskCount.late > 0) items.push({ text: `${s.hub.myTasks} · ${s.hub.overdue}`, n: taskCount.late, tone: "crit", to: "tasks" });
  else if (taskCount.mine > 0) items.push({ text: s.hub.myTasks, n: taskCount.mine, tone: "warn", to: "tasks" });
  if (openAlerts > 0) items.push({ text: s.hub.openAlerts, n: openAlerts, tone: "crit", to: "alerts" });
  if (lowTanks > 0) items.push({ text: s.hub.lowTanks, n: lowTanks, tone: "warn", to: "tanks" });
  if (missing > 0) items.push({ text: s.hub.missing, n: missing, tone: "warn", to: "readings" });
  if (today && !today.confirmed) items.push({ text: s.hub.unconfirmed, tone: "warn", to: "cars" });

  return (
    <div className="space-y-6">
      {synced && <TaskCounter onCount={setTaskCount} />}
      <header>
        <h1 className="text-2xl font-black sm:text-3xl">{hello}, {first}</h1>
        <p className="text-base text-muted">{s.siteName}</p>
      </header>

      <section aria-labelledby="attn" className="card p-5">
        <h2 id="attn" className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">{s.hub.attention}</h2>
        {items.length === 0 ? (
          <p className="flex items-center gap-2 font-bold text-ok"><CheckCircle2 className="h-5 w-5" aria-hidden="true" />{s.hub.allClear}</p>
        ) : (
          <ul className="space-y-2">
            {items.map((i) => (
              <li key={i.text}>
                <button type="button" onClick={() => go(i.to)} className="flex w-full items-center justify-between gap-3 rounded-xl bg-page p-3 text-start font-bold transition hover:shadow-md">
                  <span className="flex items-center gap-2"><AlertTriangle className={`h-5 w-5 ${i.tone === "crit" ? "text-crit" : "text-amber-500"}`} />{i.text}</span>
                  {i.n !== undefined && <Pill tone={i.tone}><span className="num">{i.n}</span></Pill>}
                </button>
              </li>
            ))}
          </ul>
        )}
      </section>

      <section aria-labelledby="mods">
        <h2 id="mods" className="mb-3 text-sm font-bold uppercase tracking-wider text-muted">{s.hub.modules}</h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          {MODULES.map(({ id, key, Icon }) => (
            <button key={key} type="button" onClick={() => go(id)} className="card flex items-center gap-4 p-5 text-start transition hover:shadow-md">
              <span className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-crimson text-white"><Icon className="h-6 w-6" aria-hidden="true" /></span>
              <span>
                <span className="block text-lg font-extrabold">{key === "chem" ? s.chem : s.nav[key]}</span>
                <span className="block text-sm text-muted">{s.hub.desc[key]}</span>
              </span>
            </button>
          ))}
        </div>
      </section>
    </div>
  );
}

/** Renders nothing; reports how many open tasks are yours and how many are overdue (needs the server). */
function TaskCounter({ onCount }: { onCount: (c: { mine: number; late: number }) => void }) {
  const { user } = useStore();
  const { data } = useOps<{ today: string; tasks: Task[] }>("/api/ops/tasks");
  useEffect(() => {
    if (!data) return;
    const mine = data.tasks.filter((t) => t.status !== "done" && t.assigneeId === user?.id);
    onCount({ mine: mine.length, late: mine.filter((t) => isOverdue(t, data.today)).length });
  }, [data, user?.id, onCount]);
  return null;
}
