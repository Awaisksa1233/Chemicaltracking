import { ArrowLeft, Check, ChevronRight, Minus, Play, Trash2, Wrench, X, type LucideIcon } from "lucide-react";
import { useState } from "react";
import { useConfirm } from "../components/Dialog";
import { Loading, OpsGate } from "../components/OpsGate";
import { PhotoStrip } from "../components/PhotoStrip";
import { PageHeader, Pill } from "../components/ui";
import { send, useOps } from "../data/ops";
import {
  INSPECTION_RESULTS, inspectionScore, siteTime,
  type Inspection, type InspectionItem, type InspectionResult, type InspectionSummary,
} from "../domain/ops";
import { canOps } from "../domain/permissions";
import { go } from "../router";
import { useStore } from "../store";

export function Inspections({ id }: { id?: string }) {
  return <OpsGate>{id ? <Detail key={id} id={id} /> : <List />}</OpsGate>;
}

function Score({ inspection: n }: { inspection: InspectionSummary }) {
  const { s } = useStore();
  const t = s.ops.inspections;
  if (!n.submittedAt) {
    return <Pill tone="info">{t.draft} <span className="num">{n.rated}/{n.total}</span></Pill>;
  }
  const score = inspectionScore(n.passed, n.failed);
  return (
    <>
      {score !== null && <Pill tone={n.failed ? "warn" : "ok"}><span className="num">{score}%</span></Pill>}
      {n.failed > 0 && <Pill tone="crit">{t.failedCount.replace("{n}", String(n.failed))}</Pill>}
    </>
  );
}

function List() {
  const { s, role, toast } = useStore();
  const t = s.ops.inspections;
  const { data, error, reload } = useOps<{ inspections: InspectionSummary[]; templates: { id: number; name: string }[] }>("/api/ops/inspections");
  const [picked, setPicked] = useState<number>();
  const [busy, setBusy] = useState(false);
  if (!data) return <Loading error={error} retry={() => void reload()} />;
  const templateId = data.templates.find((x) => x.id === picked)?.id ?? data.templates[0]?.id;

  const start = async () => {
    setBusy(true);
    const r = await send<{ inspection: Inspection }>("/api/ops/inspections", "POST", { templateId });
    setBusy(false);
    if (!r.ok) return toast(r.error || s.ops.failed);
    go("inspections", String(r.body.inspection.id));
  };

  return (
    <div className="space-y-5">
      <PageHeader title={t.title} subtitle={t.subtitle} />
      {canOps(role, "inspect") && (data.templates.length ? (
        <form className="card flex flex-wrap items-end gap-3 p-4 sm:p-5" onSubmit={(e) => { e.preventDefault(); void start(); }}>
          <div className="w-full min-w-0 sm:w-auto sm:flex-1">
            <label className="label" htmlFor="in-template">{t.choose}</label>
            <select id="in-template" value={templateId} onChange={(e) => setPicked(Number(e.target.value))} className="field">
              {data.templates.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}
            </select>
          </div>
          <button type="submit" disabled={busy} className="btn btn-primary w-full sm:w-auto">
            <Play className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />{t.start}
          </button>
        </form>
      ) : <div className="card p-6 text-center text-muted">{t.noTemplates}</div>)}
      <div className="space-y-3">
        {!data.inspections.length && <div className="card p-6 text-center text-muted">{t.none}</div>}
        {data.inspections.map((n) => (
          <button key={n.id} type="button" onClick={() => go("inspections", String(n.id))}
            className="card flex w-full items-center justify-between gap-3 p-4 text-start transition hover:shadow-md sm:p-5">
            <span className="min-w-0">
              <span className="block text-lg font-extrabold">{n.name}</span>
              <span className="mt-1 flex flex-wrap items-center gap-2">
                <Score inspection={n} />
                <span className="num text-xs text-muted">{siteTime(n.submittedAt ?? n.startedAt)}</span>
                {n.startedByName && <span className="text-xs font-bold text-muted">{n.startedByName}</span>}
              </span>
            </span>
            <ChevronRight className="h-5 w-5 shrink-0 text-muted rtl:-scale-x-100" aria-hidden="true" />
          </button>
        ))}
      </div>
    </div>
  );
}

function Detail({ id }: { id: string }) {
  const { s, user, role, toast } = useStore();
  const t = s.ops.inspections;
  const { confirm } = useConfirm();
  const { data, error, reload } = useOps<{ inspection: Inspection }>(`/api/ops/inspections/${id}`);
  const [busy, setBusy] = useState(false);

  const back = (
    <button type="button" onClick={() => go("inspections")} className="btn btn-outline">
      <ArrowLeft className="h-4 w-4 rtl:-scale-x-100" aria-hidden="true" />{t.back}
    </button>
  );
  if (!data) return <div className="space-y-5">{back}<Loading error={error} retry={() => void reload()} /></div>;

  const n = data.inspection;
  const manager = canOps(role, "anyEdit");
  const mine = n.startedById === user?.id && canOps(role, "inspect");
  const editable = !n.submittedAt && (mine || manager);
  const left = n.total - n.rated;

  const submit = async () => {
    if (!(await confirm(t.submitConfirm))) return;
    setBusy(true);
    const r = await send(`/api/ops/inspections/${n.id}`, "PATCH", { submitted: true });
    setBusy(false);
    if (!r.ok) toast(r.error || s.ops.failed); else toast(t.submitted);
    await reload();
  };
  const remove = async () => {
    if (!(await confirm(t.deleteConfirm))) return;
    const r = await send(`/api/ops/inspections/${n.id}`, "DELETE");
    if (!r.ok) return toast(r.error || s.ops.failed);
    toast(t.deleted);
    go("inspections");
  };

  return (
    <div className="space-y-5">
      {back}
      <PageHeader title={n.name} subtitle={[n.startedByName, siteTime(n.submittedAt ?? n.startedAt)].filter(Boolean).join(" · ")}>
        <div className="flex flex-wrap gap-2"><Score inspection={n} /></div>
      </PageHeader>
      <ol className="space-y-3">
        {n.items.map((item) => <Item key={item.id} item={item} editable={editable} onReload={reload} />)}
      </ol>
      {editable && (
        <div className="space-y-2">
          <button type="button" disabled={busy || left > 0} onClick={() => void submit()} className="btn btn-primary btn-big">{t.submit}</button>
          {left > 0 && <p className="text-center text-sm text-muted">{t.left.replace("{n}", String(left))}</p>}
        </div>
      )}
      {(manager || (mine && !n.submittedAt)) && (
        <button type="button" onClick={() => void remove()} className="btn btn-outline text-crit">
          <Trash2 className="h-4 w-4" aria-hidden="true" />{s.ops.delete}
        </button>
      )}
    </div>
  );
}

const CHOICE: Record<InspectionResult, { Icon: LucideIcon; on: string }> = {
  pass: { Icon: Check, on: "bg-green-700 text-white" },
  fail: { Icon: X, on: "bg-red-700 text-white" },
  na: { Icon: Minus, on: "bg-gray-600 text-white" },
};

function Item({ item, editable, onReload }: { item: InspectionItem; editable: boolean; onReload: () => Promise<void> }) {
  const { s, toast } = useStore();
  const t = s.ops.inspections;
  const [note, setNote] = useState(item.note);
  const [busy, setBusy] = useState(false);

  const call = async (method: "PATCH" | "POST", body?: unknown) => {
    setBusy(true);
    const r = await send(`/api/ops/inspection-items/${item.id}`, method, body);
    if (!r.ok) toast(r.error || s.ops.failed);
    await onReload();
    setBusy(false);
    return r.ok;
  };

  return (
    <li className="card space-y-3 p-4">
      <div className="font-bold">{item.text}</div>
      {editable ? (
        <div role="group" aria-label={item.text} className="grid grid-cols-3 gap-2">
          {INSPECTION_RESULTS.map((v) => {
            const { Icon, on } = CHOICE[v];
            return (
              <button key={v} type="button" aria-pressed={item.result === v} disabled={busy} onClick={() => void call("PATCH", { result: v })}
                className={`btn px-2 ${item.result === v ? on : "btn-outline"}`}>
                <Icon className="h-4 w-4" aria-hidden="true" />{t.result[v]}
              </button>
            );
          })}
        </div>
      ) : item.result && (
        <Pill tone={item.result === "pass" ? "ok" : item.result === "fail" ? "crit" : "info"}>{t.result[item.result]}</Pill>
      )}
      {editable ? (
        <input value={note} maxLength={300} onChange={(e) => setNote(e.target.value)} placeholder={t.notePh} aria-label={`${t.notePh}: ${item.text}`}
          onBlur={() => note.trim() !== item.note && void call("PATCH", { note })} className="field text-sm font-normal" />
      ) : item.note && <p className="whitespace-pre-wrap break-words text-sm">{item.note}</p>}
      {(editable || item.photos.length > 0) && (
        <PhotoStrip photos={item.photos} entityType="inspection_item" entityId={item.id} readOnly={!editable} onChange={() => void onReload()} />
      )}
      {item.result === "fail" && (item.issueId ? (
        <button type="button" onClick={() => go("issues")} className="btn btn-outline">
          <Wrench className="h-4 w-4" aria-hidden="true" />{t.reported}
        </button>
      ) : (
        <button type="button" disabled={busy} onClick={() => void call("POST").then((done) => done && toast(s.ops.issues.reported))} className="btn btn-outline">
          <Wrench className="h-4 w-4" aria-hidden="true" />{s.ops.issues.report}
        </button>
      ))}
    </li>
  );
}
