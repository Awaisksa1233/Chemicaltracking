import { Check, ChevronDown, ChevronUp, Image as ImageIcon, MessageSquare, Plus, RotateCcw, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { CommentThread } from "../components/CommentThread";
import { Loading, OpsGate } from "../components/OpsGate";
import { PhotoStrip } from "../components/PhotoStrip";
import { PageHeader, Pill, Segmented } from "../components/ui";
import { send, usePeople, useOps, type Person } from "../data/ops";
import { compareTasks, isOverdue, PRIORITIES, TASK_STATUSES, type Priority, type Task, type TaskStatus } from "../domain/ops";
import { useConfirm } from "../components/Dialog";
import { useStore } from "../store";
import { canOps } from "../domain/permissions";
import { useRoute } from "../router";

const FILTERS = ["mine", "all", "overdue", "done"] as const;
type Filter = (typeof FILTERS)[number];

export function Tasks() {
  return <OpsGate><TasksInner /></OpsGate>;
}

function TasksInner() {
  const { s, user, role, toast } = useStore();
  const { data, error, reload } = useOps<{ today: string; tasks: Task[] }>("/api/ops/tasks");
  const people = usePeople();
  const route = useRoute();
  const [filter, setFilter] = useState<Filter>(FILTERS.find((f) => f === route.param) ?? "mine");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number>();

  const shown = useMemo(() => {
    if (!data) return [];
    const mine = (t: Task) => t.assigneeId === user?.id;
    const keep: Record<Filter, (t: Task) => boolean> = {
      mine: (t) => t.status !== "done" && mine(t),
      all: (t) => t.status !== "done",
      overdue: (t) => isOverdue(t, data.today),
      done: (t) => t.status === "done",
    };
    return data.tasks.filter(keep[filter]).sort((a, b) => compareTasks(a, b, data.today));
  }, [data, filter, user?.id]);

  if (!data) return <Loading error={error} retry={() => void reload()} />;

  const patch = async (t: Task, body: Record<string, unknown>) => {
    const r = await send(`/api/ops/tasks/${t.id}`, "PATCH", body);
    if (!r.ok) toast(r.error || s.ops.failed);
    await reload();
  };

  return (
    <div className="space-y-5">
      <PageHeader title={s.ops.tasks.title} subtitle={s.ops.tasks.subtitle}>
        <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} className="btn btn-primary">
          <Plus className="h-4 w-4" aria-hidden="true" />{s.ops.tasks.new}
        </button>
      </PageHeader>
      {adding && (
        <NewTask people={people} onDone={() => { setAdding(false); void reload(); }} />
      )}
      <Segmented value={filter} onChange={setFilter} options={[
        { value: "mine", label: s.ops.tasks.mine }, { value: "all", label: s.ops.tasks.all },
        { value: "overdue", label: s.ops.tasks.overdue }, { value: "done", label: s.ops.tasks.done },
      ]} />
      <div className="space-y-3">
        {!shown.length && <div className="card p-6 text-center text-muted">{s.ops.tasks.none}</div>}
        {shown.map((t) => (
          <TaskCard key={t.id} task={t} today={data.today} people={people} expanded={open === t.id}
            onToggle={() => setOpen(open === t.id ? undefined : t.id)} onPatch={(b) => patch(t, b)} onReload={reload}
            canDelete={canOps(role, "taskDelete")} />
        ))}
      </div>
    </div>
  );
}

function NewTask({ people, onDone }: { people: Person[]; onDone: () => void }) {
  const { s, role, user, toast } = useStore();
  const [form, setForm] = useState({ title: "", notes: "", priority: "normal" as Priority, dueDate: "", assigneeId: canOps(role, "taskAssignOthers") ? "" : String(user?.id ?? "") });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = async () => {
    setBusy(true);
    const r = await send("/api/ops/tasks", "POST", {
      title: form.title, notes: form.notes, priority: form.priority,
      dueDate: form.dueDate || null, assigneeId: form.assigneeId ? Number(form.assigneeId) : null,
    });
    setBusy(false);
    if (!r.ok) return toast(r.error || s.ops.failed);
    toast(s.ops.tasks.created);
    onDone();
  };

  return (
    <form className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-5" onSubmit={(e) => { e.preventDefault(); if (form.title.trim()) void submit(); }}>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="nt-title">{s.ops.tasks.titleLabel}</label>
        <input id="nt-title" autoFocus maxLength={120} value={form.title} onChange={set("title")} className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="nt-notes">{s.ops.tasks.notes}</label>
        <textarea id="nt-notes" rows={2} maxLength={2000} value={form.notes} onChange={set("notes")} className="field font-normal" />
      </div>
      <div>
        <label className="label" htmlFor="nt-prio">{s.ops.tasks.priority}</label>
        <select id="nt-prio" value={form.priority} onChange={set("priority")} className="field">
          {PRIORITIES.map((p) => <option key={p} value={p}>{s.ops.tasks.prio[p]}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="nt-due">{s.ops.tasks.due}</label>
        <input id="nt-due" type="date" value={form.dueDate} onChange={set("dueDate")} className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="nt-who">{s.ops.tasks.assignee}</label>
        <select id="nt-who" value={form.assigneeId} onChange={set("assigneeId")} className="field">
          <option value="">{s.ops.unassigned}</option>
          {people.filter((p) => canOps(role, "taskAssignOthers") || p.id === user?.id).map((p) => <option key={p.id} value={p.id}>{p.id === user?.id ? `${p.name} (${s.ops.me})` : p.name}</option>)}
        </select>
      </div>
      <button type="submit" disabled={busy || !form.title.trim()} className="btn btn-primary sm:col-span-2">{s.ops.tasks.create}</button>
    </form>
  );
}

function TaskCard({ task: t, today, people, expanded, onToggle, onPatch, onReload, canDelete }: {
  task: Task; today: string; people: Person[]; expanded: boolean; onToggle: () => void;
  onPatch: (body: Record<string, unknown>) => Promise<void>; onReload: () => Promise<void>; canDelete: boolean;
}) {
  const { s, user, role, toast } = useStore();
  const { confirm } = useConfirm();
  const late = isOverdue(t, today);
  const done = t.status === "done";
  const tone = { high: "crit", normal: "info", low: "ok" } as const;
  const Chevron = expanded ? ChevronUp : ChevronDown;

  const remove = async () => {
    if (!(await confirm(s.ops.tasks.deleteConfirm))) return;
    const r = await send(`/api/ops/tasks/${t.id}`, "DELETE");
    if (!r.ok) return toast(r.error || s.ops.failed);
    toast(s.ops.tasks.deleted);
    await onReload();
  };

  return (
    <div className={`card p-4 sm:p-5 ${late ? "border-crit" : ""}`}>
      <div className="flex items-start gap-3">
        <button type="button" aria-label={done ? s.ops.tasks.reopen : s.ops.tasks.markDone}
          onClick={() => void onPatch({ status: done ? "open" : "done" })}
          className={`btn shrink-0 px-0 ${done ? "btn-primary" : "btn-outline"}`}>
          {done ? <RotateCcw className="h-5 w-5" aria-hidden="true" /> : <Check className="h-5 w-5" aria-hidden="true" />}
        </button>
        <button type="button" aria-expanded={expanded} onClick={onToggle} className="flex min-w-0 flex-1 items-start gap-3 text-start">
          <span className="min-w-0 flex-1">
          <span className={`block text-lg font-extrabold ${done ? "text-muted line-through" : ""}`}>{t.title}</span>
          <span className="mt-1 flex flex-wrap items-center gap-2">
            <Pill tone={tone[t.priority]}>{s.ops.tasks.prio[t.priority]}</Pill>
            {t.status === "doing" && <Pill tone="warn">{s.ops.tasks.status.doing}</Pill>}
            {late && <Pill tone="crit">{s.ops.tasks.overdueTag}</Pill>}
            {t.dueDate && <span className="num text-xs text-muted">{s.ops.tasks.dueOn.replace("{d}", t.dueDate)}</span>}
            <span className="text-xs font-bold text-muted">{t.assigneeName ?? s.ops.unassigned}</span>
            {t.photos.length > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted"><ImageIcon className="h-3.5 w-3.5" aria-hidden="true" /><span className="num">{t.photos.length}</span></span>}
            {t.commentCount > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted"><MessageSquare className="h-3.5 w-3.5" aria-hidden="true" /><span className="num">{t.commentCount}</span></span>}
          </span>
          </span>
          <Chevron className="mt-1 h-5 w-5 shrink-0 text-muted" aria-hidden="true" />
        </button>
      </div>
      {expanded && (
        <div className="mt-4 space-y-4 border-t border-line pt-4">
          {t.notes && <p className="whitespace-pre-wrap break-words text-sm">{t.notes}</p>}
          <div className="text-xs text-muted">
            {t.createdByName && s.ops.tasks.from.replace("{n}", t.createdByName)}
            {done && t.doneByName && ` · ${s.ops.tasks.doneBy.replace("{n}", t.doneByName)}`}
          </div>
          <Segmented<TaskStatus> value={t.status} onChange={(status) => void onPatch({ status })}
            options={TASK_STATUSES.map((v) => ({ value: v, label: s.ops.tasks.status[v] }))} />
          <div>
            <label className="label" htmlFor={`who-${t.id}`}>{s.ops.tasks.assignee}</label>
            <select id={`who-${t.id}`} value={t.assigneeId ?? ""} className="field sm:max-w-xs"
              onChange={(e) => void onPatch({ assigneeId: e.target.value ? Number(e.target.value) : null })}>
              <option value="">{s.ops.unassigned}</option>
              {people.filter((p) => canOps(role, "taskAssignOthers") || p.id === user?.id || p.id === t.assigneeId)
                .map((p) => <option key={p.id} value={p.id} disabled={!canOps(role, "taskAssignOthers") && p.id !== user?.id}>{p.id === user?.id ? `${p.name} (${s.ops.me})` : p.name}</option>)}
            </select>
          </div>
          <PhotoStrip photos={t.photos} entityType="task" entityId={t.id} onChange={() => void onReload()} />
          <CommentThread entityType="task" entityId={t.id} onChange={() => void onReload()} />
          {canDelete && (
            <button type="button" onClick={() => void remove()} className="btn btn-outline text-crit">
              <Trash2 className="h-4 w-4" aria-hidden="true" />{s.ops.delete}
            </button>
          )}
        </div>
      )}
    </div>
  );
}
