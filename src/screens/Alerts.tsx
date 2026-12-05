import { useState } from "react";
import { PageHeader, Segmented, SeverityBadge } from "../components/ui";
import { alertText, useStore } from "../store";
import type { Alert, AlertStatus } from "../types";

type Filter = "all" | AlertStatus;

export function Alerts() {
  const { data, s } = useStore();
  const [filter, setFilter] = useState<Filter>("all");
  const order = { open: 0, acknowledged: 1, resolved: 2 };
  const shown = data.alerts
    .filter((a) => filter === "all" || a.status === filter)
    .sort((a, b) => order[a.status] - order[b.status] || b.date.localeCompare(a.date));

  return (
    <div className="space-y-5">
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
            {alert.status === "open" && (
              <button type="button" onClick={() => dispatch({ type: "ackAlert", id: alert.id })} className="btn btn-outline">
                {s.alerts.ack}
              </button>
            )}
            {role === "manager" && (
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
