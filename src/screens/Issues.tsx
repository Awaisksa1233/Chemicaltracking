import { ChevronDown, ChevronUp, Image as ImageIcon, ListPlus, MessageSquare, Plus, Trash2 } from "lucide-react";
import { useMemo, useState } from "react";
import { CommentThread } from "../components/CommentThread";
import { Loading, OpsGate } from "../components/OpsGate";
import { PhotoStrip } from "../components/PhotoStrip";
import { PageHeader, Pill, Segmented } from "../components/ui";
import { send, useOps, usePeople, type Person } from "../data/ops";
import {
  compareIssues, ISSUE_AREAS, ISSUE_SEVERITIES, siteTime, type Issue, type IssueArea, type IssueSeverity, type IssueStatus,
} from "../domain/ops";
import { go } from "../router";
import { useConfirm } from "../components/Dialog";
import { useStore } from "../store";
import { canOps } from "../domain/permissions";

type Filter = "open" | "mine" | "resolved" | "all";

export function Issues() {
  return <OpsGate><Inner /></OpsGate>;
}

function Inner() {
  const { s, user } = useStore();
  const { data, error, reload } = useOps<{ issues: Issue[] }>("/api/ops/issues");
  const people = usePeople();
  const [filter, setFilter] = useState<Filter>("open");
  const [adding, setAdding] = useState(false);
  const [open, setOpen] = useState<number>();

  const shown = useMemo(() => {
    const keep: Record<Filter, (i: Issue) => boolean> = {
      open: (i) => i.status !== "resolved",
      mine: (i) => i.status !== "resolved" && (i.assignedToId === user?.id || i.reportedById === user?.id),
      resolved: (i) => i.status === "resolved",
      all: () => true,
    };
    return (data?.issues ?? []).filter(keep[filter]).sort(compareIssues);
  }, [data, filter, user?.id]);

  if (!data) return <Loading error={error} retry={() => void reload()} />;

  return (
    <div className="space-y-5">
      <PageHeader title={s.ops.issues.title} subtitle={s.ops.issues.subtitle}>
        <button type="button" aria-expanded={adding} onClick={() => setAdding(!adding)} className="btn btn-primary">
          <Plus className="h-4 w-4" aria-hidden="true" />{s.ops.issues.report}
        </button>
      </PageHeader>
      {adding && <Report onDone={(id) => { setAdding(false); setOpen(id); void reload(); }} />}
      <Segmented value={filter} onChange={setFilter} options={[
        { value: "open", label: s.ops.issues.open }, { value: "mine", label: s.ops.issues.mine },
        { value: "resolved", label: s.ops.issues.resolved }, { value: "all", label: s.ops.issues.all },
      ]} />
      <div className="space-y-3">
        {!shown.length && <div className="card p-6 text-center text-muted">{s.ops.issues.none}</div>}
        {shown.map((i) => (
          <IssueCard key={i.id} issue={i} people={people} expanded={open === i.id}
            onToggle={() => setOpen(open === i.id ? undefined : i.id)} onReload={reload} />
        ))}
      </div>
    </div>
  );
}

/** Report first, then the photos: the photo needs the issue to exist. After sending, the card opens so photos can be added. */
function Report({ onDone }: { onDone: (id: number) => void }) {
  const { s, toast } = useStore();
  const [form, setForm] = useState({ title: "", description: "", area: "other" as IssueArea, severity: "medium" as IssueSeverity });
  const [busy, setBusy] = useState(false);
  const set = (k: keyof typeof form) => (e: { target: { value: string } }) => setForm({ ...form, [k]: e.target.value });

  const submit = async () => {
    setBusy(true);
    const r = await send<{ issue: Issue }>("/api/ops/issues", "POST", form);
    setBusy(false);
    if (!r.ok) return toast(r.error || s.ops.failed);
    toast(s.ops.issues.reported);
    onDone(r.body.issue.id);
  };

  return (
    <form className="card grid gap-3 p-4 sm:grid-cols-2 sm:p-5" onSubmit={(e) => { e.preventDefault(); if (form.title.trim()) void submit(); }}>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="is-title">{s.ops.issues.titleLabel}</label>
        <input id="is-title" autoFocus maxLength={120} value={form.title} onChange={set("title")} className="field" />
      </div>
      <div className="sm:col-span-2">
        <label className="label" htmlFor="is-desc">{s.ops.issues.description}</label>
        <textarea id="is-desc" rows={2} maxLength={2000} value={form.description} onChange={set("description")} className="field font-normal" />
      </div>
      <div>
        <label className="label" htmlFor="is-area">{s.ops.issues.area}</label>
        <select id="is-area" value={form.area} onChange={set("area")} className="field">
          {ISSUE_AREAS.map((a) => <option key={a} value={a}>{s.ops.issues.area_[a]}</option>)}
        </select>
      </div>
      <div>
        <label className="label" htmlFor="is-sev">{s.ops.issues.severity}</label>
        <select id="is-sev" value={form.severity} onChange={set("severity")} className="field">
          {ISSUE_SEVERITIES.map((v) => <option key={v} value={v}>{s.ops.issues.sev[v]}</option>)}
        </select>
      </div>
      <button type="submit" disabled={busy || !form.title.trim()} className="btn btn-primary sm:col-span-2">{s.ops.issues.submit}</button>
    </form>
  );
}

const TONE = { high: "crit", medium: "warn", low: "info" } as const;

function IssueCard({ issue: i, people, expanded, onToggle, onReload }: {
  issue: Issue; people: Person[]; expanded: boolean; onToggle: () => void; onReload: () => Promise<void>;
}) {
  const { s, user, role, toast } = useStore();
  const { confirm } = useConfirm();
  const [note, setNote] = useState("");
  const [making, setMaking] = useState(false);
  const Chevron = expanded ? ChevronUp : ChevronDown;
  const manager = canOps(role, "issueResolve");

  const patch = async (body: Record<string, unknown>) => {
    const r = await send(`/api/ops/issues/${i.id}`, "PATCH", body);
    if (!r.ok) toast(r.error || s.ops.failed);
    await onReload();
  };
  const move = (status: IssueStatus) => patch(status === "resolved" ? { status, resolutionNote: note } : { status });
  const remove = async () => {
    if (!(await confirm(s.ops.issues.deleteConfirm))) return;
    const r = await send(`/api/ops/issues/${i.id}`, "DELETE");
    if (!r.ok) return toast(r.error || s.ops.failed);
    toast(s.ops.issues.deleted);
    await onReload();
  };
  const makeTask = async () => {
    if (making) return;
    setMaking(true);
    const prio = { high: "high", medium: "normal", low: "low" } as const;
    // The task goes to whoever has the issue; people who cannot assign others get it themselves.
    const assigneeId = i.assignedToId !== null && (i.assignedToId === user?.id || canOps(role, "taskAssignOthers")) ? i.assignedToId : user?.id ?? null;
    const r = await send("/api/ops/tasks", "POST", { title: s.ops.issues.fix.replace("{t}", i.title), notes: i.description, priority: prio[i.severity], sourceIssueId: i.id, assigneeId });
    setMaking(false);
    if (!r.ok) return toast(r.error || s.ops.failed);
    toast(s.ops.issues.taskMade);
    // Open the view where the new task shows: "Mine" if it is yours, otherwise "All".
    go("tasks", assigneeId === user?.id ? "mine" : "all");
  };

  return (
    <div className="card p-4 sm:p-5">
      <button type="button" aria-expanded={expanded} onClick={onToggle} className="flex w-full items-start justify-between gap-3 text-start">
        <div className="min-w-0">
          <div className={`text-lg font-extrabold ${i.status === "resolved" ? "text-muted line-through" : ""}`}>{i.title}</div>
          <div className="mt-1 flex flex-wrap items-center gap-2">
            <Pill tone={TONE[i.severity]}>{s.ops.issues.sev[i.severity]}</Pill>
            <Pill tone={i.status === "resolved" ? "ok" : i.status === "in_progress" ? "warn" : "info"}>{s.ops.issues.status[i.status]}</Pill>
            <span className="text-xs font-bold text-muted">{s.ops.issues.area_[i.area]}</span>
            <span className="num text-xs text-muted">{siteTime(i.createdAt, "date")}</span>
            {i.assignedToName && <span className="text-xs font-bold text-muted">→ {i.assignedToName}</span>}
            {i.photos.length > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted"><ImageIcon className="h-3.5 w-3.5" aria-hidden="true" /><span className="num">{i.photos.length}</span></span>}
            {i.commentCount > 0 && <span className="inline-flex items-center gap-1 text-xs text-muted"><MessageSquare className="h-3.5 w-3.5" aria-hidden="true" /><span className="num">{i.commentCount}</span></span>}
          </div>
        </div>
        <Chevron className="mt-1 h-5 w-5 shrink-0 text-muted" />
      </button>
      {expanded && (
        <div className="mt-4 space-y-4 border-t border-line pt-4">
          {i.description && <p className="whitespace-pre-wrap break-words text-sm">{i.description}</p>}
          {i.reportedByName && <div className="text-xs text-muted">{s.ops.issues.reportedBy.replace("{n}", i.reportedByName)}</div>}
          {i.status === "resolved" && i.resolutionNote && <div className="rounded-xl bg-okbg p-3 text-sm font-bold text-ok">{i.resolutionNote}</div>}

          <div className="flex flex-wrap items-end gap-3">
            {i.assignedToId !== user?.id && i.status !== "resolved" && (
              <button type="button" onClick={() => void patch({ assignedTo: user?.id, ...(i.status === "open" ? { status: "in_progress" } : {}) })} className="btn btn-outline">{s.ops.issues.takeOn}</button>
            )}
            {manager && (
              <div>
                <label className="label" htmlFor={`as-${i.id}`}>{s.ops.issues.assignedTo}</label>
                <select id={`as-${i.id}`} value={i.assignedToId ?? ""} className="field" onChange={(e) => void patch({ assignedTo: e.target.value ? Number(e.target.value) : null })}>
                  <option value="">{s.ops.unassigned}</option>
                  {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
                </select>
              </div>
            )}
            <button type="button" disabled={making} onClick={() => void makeTask()} className="btn btn-outline"><ListPlus className="h-4 w-4" aria-hidden="true" />{s.ops.issues.makeTask}</button>
          </div>

          {i.status !== "resolved" && i.status === "open" && i.assignedToId === user?.id && (
            <button type="button" onClick={() => void move("in_progress")} className="btn btn-outline">{s.ops.issues.status.in_progress}</button>
          )}
          {manager && i.status !== "resolved" && (
            <form className="flex flex-wrap gap-2" onSubmit={(e) => { e.preventDefault(); void move("resolved"); }}>
              <input value={note} maxLength={1000} onChange={(e) => setNote(e.target.value)} placeholder={s.ops.issues.resolutionNote} aria-label={s.ops.issues.resolutionNote} className="field min-w-0 flex-1 text-sm font-normal" />
              <button type="submit" className="btn bg-green-700 text-white">{s.ops.issues.resolve}</button>
            </form>
          )}
          {manager && i.status === "resolved" && <button type="button" onClick={() => void move("open")} className="btn btn-outline">{s.ops.issues.reopen}</button>}

          <PhotoStrip photos={i.photos} entityType="issue" entityId={i.id} onChange={() => void onReload()} />
          <CommentThread entityType="issue" entityId={i.id} onChange={() => void onReload()} />
          {manager && (
            <button type="button" onClick={() => void remove()} className="btn btn-outline text-crit"><Trash2 className="h-4 w-4" aria-hidden="true" />{s.ops.delete}</button>
          )}
        </div>
      )}
    </div>
  );
}
