import { Camera, Check, ChevronDown, ChevronUp, Circle } from "lucide-react";
import { useState } from "react";
import { Loading, OpsGate } from "../components/OpsGate";
import { PhotoStrip } from "../components/PhotoStrip";
import { PageHeader, Pill } from "../components/ui";
import { send, useOps } from "../data/ops";
import { canTick, runProgress, siteTime, type MissedRun, type Run } from "../domain/ops";
import { useStore } from "../store";

export function Checklists() {
  return <OpsGate><Inner /></OpsGate>;
}

function Inner() {
  const { s } = useStore();
  const { data, error, reload } = useOps<{ today: string; runs: Run[]; missed: MissedRun[] }>("/api/ops/checklists");
  const [open, setOpen] = useState<number>();
  if (!data) return <Loading error={error} retry={() => void reload()} />;

  return (
    <div className="space-y-5">
      <PageHeader title={s.ops.checklists.title} subtitle={s.ops.checklists.subtitle} />
      {!data.runs.length && <div className="card p-6 text-center text-muted">{s.ops.checklists.none}</div>}
      {data.runs.map((run) => (
        <RunCard key={run.id} run={run} expanded={open === run.id || (open === undefined && run.id === firstOpen(data.runs))}
          onToggle={(on) => setOpen(on ? run.id : -1)} onReload={reload} />
      ))}
      {data.missed.length > 0 && (
        <section className="card space-y-2 border-warn p-4">
          <h2 className="text-sm font-bold uppercase tracking-wider text-warn">{s.ops.checklists.missedTitle}</h2>
          {data.missed.map((m) => (
            <div key={m.id} className="flex flex-wrap items-center justify-between gap-2 text-sm">
              <span className="font-bold">{m.name} <span className="num font-normal text-muted">{m.date}</span></span>
              <Pill tone="warn"><span className="num">{m.done}/{m.total}</span></Pill>
            </div>
          ))}
        </section>
      )}
    </div>
  );
}

const firstOpen = (runs: Run[]) => runs.find((r) => !r.completedAt)?.id;

function RunCard({ run, expanded, onToggle, onReload }: { run: Run; expanded: boolean; onToggle: (open: boolean) => void; onReload: () => Promise<void> }) {
  const { s, toast } = useStore();
  const { done, total } = runProgress(run);
  const Chevron = expanded ? ChevronUp : ChevronDown;

  const tick = async (id: number, on: boolean) => {
    const item = run.items.find((i) => i.id === id)!;
    if (on && !canTick(item)) return toast(s.ops.checklists.needPhoto);
    const r = await send(`/api/ops/checklist-items/${id}`, "PATCH", { done: on });
    if (!r.ok) toast(r.error || s.ops.failed);
    await onReload();
  };

  return (
    <section className={`card p-4 sm:p-5 ${run.completedAt ? "border-ok" : ""}`}>
      <button type="button" aria-expanded={expanded} onClick={() => onToggle(!expanded)} className="flex w-full items-center justify-between gap-3 text-start">
        <div className="min-w-0">
          <div className="text-lg font-extrabold">{run.name}</div>
          <div className="text-sm text-muted">
            {s.ops.checklists.shift[run.shift]} · <span className="num">{s.ops.checklists.progress.replace("{d}", String(done)).replace("{t}", String(total))}</span>
            {run.completedAt && run.completedByName && ` · ${s.ops.checklists.completed.replace("{n}", run.completedByName)}`}
          </div>
        </div>
        <div className="flex items-center gap-2">
          {run.completedAt && <Pill tone="ok"><Check className="h-3.5 w-3.5" aria-hidden="true" />{s.ops.tasks.status.done}</Pill>}
          <Chevron className="h-5 w-5 text-muted" aria-hidden="true" />
        </div>
      </button>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-page">
        <div className="h-full rounded-full bg-ok" style={{ width: `${total ? (done / total) * 100 : 0}%` }} />
      </div>
      {expanded && (
        <ul className="mt-4 space-y-3">
          {run.items.map((item) => (
            <li key={item.id} className="rounded-xl bg-page p-3">
              <div className="flex items-start gap-3">
                <button type="button" role="checkbox" aria-checked={item.done} aria-label={item.text} onClick={() => void tick(item.id, !item.done)}
                  className={`btn shrink-0 px-0 ${item.done ? "btn-primary" : "btn-outline"}`}>
                  {item.done ? <Check className="h-5 w-5" aria-hidden="true" /> : <Circle className="h-5 w-5" aria-hidden="true" />}
                </button>
                <div className="min-w-0 flex-1">
                  <div className={`font-bold ${item.done ? "text-muted line-through" : ""}`}>{item.text}</div>
                  <div className="mt-0.5 flex flex-wrap items-center gap-2 text-xs text-muted">
                    {item.requiresPhoto && <span className="inline-flex items-center gap-1"><Camera className="h-3.5 w-3.5" aria-hidden="true" />{s.ops.checklists.photoRequired}</span>}
                    {item.done && item.doneByName && <span>{item.doneByName} · <span className="num">{item.doneAt && siteTime(item.doneAt, "time")}</span></span>}
                  </div>
                </div>
              </div>
              {item.requiresPhoto && (
                <div className="mt-3 ps-14">
                  <PhotoStrip photos={item.photos} entityType="run_item" entityId={item.id} onChange={() => void onReload()} />
                </div>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}
