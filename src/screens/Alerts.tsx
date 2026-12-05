import { useState } from "react";
import { PageHeader, Pill, Segmented, SeverityBadge } from "../components/ui";
import { useOps } from "../data/ops";
import type { OpsSummary } from "../domain/ops";
import { go, type Screen } from "../router";
import { alertText, useStore } from "../store";
import type { Alert, AlertStatus } from "../types";
import { canDo } from "../domain/permissions";

type Filter = "all" | AlertStatus;

export function Alerts() {
  const { data, s, synced } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const order = { open: 0, acknowledged: 1, resolved: 2 };
  const shown = data.alerts
    .filter((a) => filter === "all" || a.status === filter)
    .sort((a, b) => order[a.status] - order[b.status] || b.date.localeCompare(a.date));

  return (
    <div className="space-y-5">
      {synced && <TeamAttention />}
      <PageHeader title={s.alerts.title} subtitle={s.alerts.subtitle}>
        <Segmented
          value={filter}
          onChange={setFilter}
          options={[
            { value: "all", label: s.alerts.all },
            { value: "open", label: s.alertStatus.open },
            { value: "acknowledged", label: s.alertStatus.acknowledged },
            { value: "resolved", label: s.alertStatus.resolved },
          ]}
        />
      </PageHeader>
      <div className="space-y-3">
        {!shown.length && <div className="card p-6 text-center text-muted">{s.alerts.none}</div>}
        {shown.map((alert) => <AlertRow key={alert.id} alert={alert} />)}
      </div>
    </div>
  );
}

function AlertRow({ alert }: { alert: Alert }) {
  const { data, dispatch, s, name, toast, role } = useStore();
  const [resolving, setResolving] = useState(false);
  const [note, setNote] = useState("");
  const tank = data.tanks.find((t) => t.id === alert.tankId)!;
  const chem = data.chemicals.find((c) => c.id === tank.chemId)!;
  const shownNote = alert.auto ? s.alerts.autoNote : alert.note;

  const resolve = () => {
    dispatch({ type: "resolveAlert", id: alert.id, note: note.trim() });
    toast(s.alertStatus.resolved);
  };

  return (
    <div className="card flex flex-col gap-3 p-4 sm:p-5">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="space-y-1">
          <div className="flex flex-wrap items-center gap-2">
            <SeverityBadge severity={alert.severity} />
            <span className="rounded-full border border-line px-2.5 py-0.5 text-xs font-bold">{s.alertStatus[alert.status]}</span>
            <span className="num text-xs text-muted">{alert.date}</span>
          </div>
          <div className="text-lg font-extrabold">{name(chem)} — {alertText(alert, s)}</div>
          {shownNote && <div className="text-sm text-muted">{s.alerts.note}: {shownNote}</div>}
        </div>
        {alert.status !== "resolved" && (
          <div className="flex flex-wrap items-center gap-2">
            {alert.status === "open" && canDo(role, "ackAlert") && (
              <button type="button" onClick={() => dispatch({ type: "ackAlert", id: alert.id })} className="btn btn-outline">
                {s.alerts.ack}
              </button>
            )}
            {canDo(role, "resolveAlert") && (
              <button type="button" aria-expanded={resolving} onClick={() => setResolving(!resolving)} className="btn btn-primary">
                {s.alerts.resolve}
              </button>
            )}
          </div>
        )}
      </div>
      {resolving && alert.status !== "resolved" && (
        <form className="flex flex-wrap items-center gap-2 border-t border-line pt-3" onSubmit={(e) => { e.preventDefault(); resolve(); }}>
          <input autoFocus aria-label={s.alerts.note} value={note} onChange={(e) => setNote(e.target.value)} placeholder={s.alerts.notePh} className="field min-w-0 flex-1 text-sm font-normal" />
          <button type="submit" className="btn bg-green-700 text-white">{s.alerts.save}</button>
        </form>
      )}
    </div>
  );
}

/** Read-only list of what needs attention in the team-operations modules, each row opening its screen. */
function TeamAttention() {
  const { s } = useStore();
  const { data } = useOps<{ summary: OpsSummary }>("/api/ops/summary");
  if (!data) return null;
  const t = s.ops.attention;
  const sum = data.summary;
  const rows: { key: string; screen: Screen; tone: "crit" | "warn"; text: string }[] = [
    ...sum.overdueTasks.map((x) => ({ key: `t${x.id}`, screen: "tasks" as const, tone: "crit" as const, text: t.overdue.replace("{t}", x.title) })),
    ...sum.openIssues.map((x) => ({ key: `i${x.id}`, screen: "issues" as const, tone: "crit" as const, text: t.issue.replace("{t}", x.title) })),
    ...sum.missedRuns.map((x) => ({ key: `r${x.id}`, screen: "checklists" as const, tone: "warn" as const, text: t.missed.replace("{t}", x.name).replace("{d}", x.date) })),
    ...sum.lowSupplies.map((x) => ({ key: `s${x.id}`, screen: "supplies" as const, tone: "warn" as const, text: t.lowStock.replace("{t}", `${x.name} (${x.qty}/${x.minQty} ${x.unit})`) })),
  ];
  if (!rows.length) return null;
  return (
    <section className="card space-y-2 p-4 sm:p-5">
      <h2 className="text-sm font-bold uppercase tracking-wider text-muted">{t.title}</h2>
      {rows.map((r) => (
        <button key={r.key} type="button" onClick={() => go(r.screen)} className="flex w-full items-center gap-3 rounded-xl bg-page p-3 text-start">
          <Pill tone={r.tone}>{s.nav[r.screen]}</Pill>
          <span className="min-w-0 flex-1 line-clamp-2 text-sm font-bold">{r.text}</span>
        </button>
      ))}
    </section>
  );
}
